import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { AtlasSseEvent } from "@/lib/atlas/types";

const {
  mockStreamAtlasChat,
  mockInvalidateConversations,
  mockInvalidateUsage,
  mockInvalidateMessages,
  mockDeleteMutateAsync,
  mockMessagesQueryData,
} = vi.hoisted(() => ({
  mockStreamAtlasChat: vi.fn(),
  mockInvalidateConversations: vi.fn(),
  mockInvalidateUsage: vi.fn(),
  mockInvalidateMessages: vi.fn(),
  mockDeleteMutateAsync: vi.fn(),
  mockMessagesQueryData: {
    current: undefined as
      | {
          conversation: { id: string; title: string; createdAt: string };
          items: Array<{ id: string; role: string; content: unknown; usage: null; createdAt: string }>;
        }
      | undefined,
  },
}));

vi.mock("@/lib/atlas/sse-client", () => ({
  streamAtlasChat: (...args: unknown[]) => mockStreamAtlasChat(...args),
  AtlasStreamError: class AtlasStreamError extends Error {
    code = "STREAM_ERROR";
  },
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      atlas: {
        listConversations: { invalidate: mockInvalidateConversations },
        todayUsage: { invalidate: mockInvalidateUsage },
        listMessages: { invalidate: mockInvalidateMessages },
      },
    }),
    atlas: {
      listConversations: {
        useQuery: () => ({ data: { items: [] }, isLoading: false }),
      },
      todayUsage: {
        useQuery: () => ({ data: { inputTokens: 0, outputTokens: 0, cacheReads: 0 } }),
      },
      listMessages: {
        useQuery: (_input: unknown, opts?: { enabled?: boolean }) => ({
          data: opts?.enabled ? mockMessagesQueryData.current : undefined,
          isLoading: false,
        }),
      },
      deleteConversation: {
        useMutation: () => ({ mutateAsync: mockDeleteMutateAsync }),
      },
    },
  },
}));

import { useAtlasStream } from "@/components/atlas/useAtlasStream";

describe("useAtlasStream concurrency & hydration regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMessagesQueryData.current = undefined;
  });

  it("does NOT overwrite newly sent turn with stale listMessages cache after streaming ends", async () => {
    mockMessagesQueryData.current = {
      conversation: { id: "conv_existing", title: "Old chat", createdAt: "2026-12-01T00:00:00Z" },
      items: [
        { id: "u1", role: "user", content: [{ type: "text", text: "Old question" }], usage: null, createdAt: "2026-12-01T00:00:00Z" },
        { id: "a1", role: "assistant", content: [{ type: "text", text: "Old answer" }], usage: null, createdAt: "2026-12-01T00:00:01Z" },
      ],
    };

    mockStreamAtlasChat.mockImplementation(
      async (opts: { onEvent: (e: AtlasSseEvent) => void }) => {
        opts.onEvent({
          type: "meta",
          data: { conversationId: "conv_existing", userMessageId: "u2", assistantMessageId: "a2" },
        });
        opts.onEvent({ type: "text_delta", data: { delta: "New reply from Atlas!" } });
        opts.onEvent({
          type: "done",
          data: { stopReason: "end_turn", totalUsage: { input: 10, output: 5, cache_read: 0, cache_write: 0 } },
        });
      },
    );

    const { result } = renderHook(() => useAtlasStream({ enabled: true }));

    act(() => {
      result.current.selectConversation("conv_existing");
    });

    await waitFor(() => {
      expect(result.current.messages).toHaveLength(2);
    });

    await act(async () => {
      await result.current.sendMessage("Follow-up question");
    });

    // After streaming finishes (isStreaming flips true -> false), all 4 messages MUST remain intact!
    expect(result.current.isStreaming).toBe(false);
    expect(result.current.messages).toHaveLength(4);
    expect(result.current.messages[2].text).toBe("Follow-up question");
    expect(result.current.messages[3].text).toBe("New reply from Atlas!");
  });

  it("guards against synchronous double-submit before React re-renders", async () => {
    let resolveStream!: () => void;
    mockStreamAtlasChat.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveStream = resolve;
        }),
    );

    const { result } = renderHook(() => useAtlasStream({ enabled: true }));

    act(() => {
      void result.current.sendMessage("Check health");
      void result.current.sendMessage("Check health");
    });

    expect(mockStreamAtlasChat).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveStream();
    });
  });

  it("aborted previous stream finally block does not clobber a newer stream's isStreaming flag", async () => {
    let rejectFirst!: (err: Error) => void;
    let resolveSecond!: () => void;
    mockStreamAtlasChat
      .mockImplementationOnce(
        () =>
          new Promise<void>((_res, rej) => {
            rejectFirst = rej;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((res) => {
            resolveSecond = res;
          }),
      );

    const { result } = renderHook(() => useAtlasStream({ enabled: true }));

    act(() => {
      void result.current.sendMessage("First stream");
    });
    expect(result.current.isStreaming).toBe(true);

    // Switch to a new conversation and immediately launch stream 2 before stream 1 rejects
    act(() => {
      result.current.startNewConversation();
    });
    act(() => {
      void result.current.sendMessage("Second stream");
    });
    expect(result.current.isStreaming).toBe(true);

    // Now stream 1's AbortError settles — must NOT reset stream 2's isStreaming!
    await act(async () => {
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      rejectFirst(abortErr);
      await Promise.resolve();
    });

    expect(result.current.isStreaming).toBe(true);

    await act(async () => {
      resolveSecond();
    });
    expect(result.current.isStreaming).toBe(false);
  });

  it("handles deleteConversation failure cleanly without unhandled rejection", async () => {
    mockDeleteMutateAsync.mockRejectedValueOnce(new Error("Network error"));
    const { result } = renderHook(() => useAtlasStream({ enabled: true }));

    await act(async () => {
      await result.current.deleteConversation("conv_fail");
    });

    expect(result.current.error).toBe("Network error");
  });

  it("hydrates fresh server messages when switching conv A -> conv B -> conv A and refetch updates cached data", async () => {
    const dataAStale = {
      conversation: { id: "conv_A", title: "Conv A", createdAt: "2026-12-01T00:00:00Z" },
      items: [
        { id: "a_u1", role: "user", content: [{ type: "text", text: "First A" }], usage: null, createdAt: "2026-12-01T00:00:00Z" },
        { id: "a_a1", role: "assistant", content: [{ type: "text", text: "Reply A1" }], usage: null, createdAt: "2026-12-01T00:00:01Z" },
      ],
    };
    const dataB = {
      conversation: { id: "conv_B", title: "Conv B", createdAt: "2026-12-02T00:00:00Z" },
      items: [
        { id: "b_u1", role: "user", content: [{ type: "text", text: "Hello B" }], usage: null, createdAt: "2026-12-02T00:00:00Z" },
      ],
    };
    const dataAFresh = {
      conversation: { id: "conv_A", title: "Conv A", createdAt: "2026-12-01T00:00:00Z" },
      items: [
        ...dataAStale.items,
        { id: "a_u2", role: "user", content: [{ type: "text", text: "Second A" }], usage: null, createdAt: "2026-12-01T00:01:00Z" },
        { id: "a_a2", role: "assistant", content: [{ type: "text", text: "Reply A2" }], usage: null, createdAt: "2026-12-01T00:01:01Z" },
      ],
    };

    mockMessagesQueryData.current = dataAStale;
    const { result, rerender } = renderHook(() => useAtlasStream({ enabled: true }));

    act(() => {
      result.current.selectConversation("conv_A");
    });
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(2);
    });

    // Switch to conv B
    mockMessagesQueryData.current = dataB;
    act(() => {
      result.current.selectConversation("conv_B");
    });
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(1);
      expect(result.current.messages[0].text).toBe("Hello B");
    });

    // Switch back to conv A while TanStack Query first serves stale cached data
    mockMessagesQueryData.current = dataAStale;
    act(() => {
      result.current.selectConversation("conv_A");
    });
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(2);
    });

    // Now the background refetch resolves with a new data object reference containing 4 messages
    mockMessagesQueryData.current = dataAFresh;
    rerender();

    await waitFor(() => {
      expect(result.current.messages).toHaveLength(4);
      expect(result.current.messages[3].text).toBe("Reply A2");
    });
  });

  it("coalesces bursty text_delta events into minimal React re-renders without losing text", async () => {
    let flushRaf: FrameRequestCallback | null = null;
    const rafSpy = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((cb: FrameRequestCallback) => {
        flushRaf = cb;
        return 1;
      });
    const cafSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {
      flushRaf = null;
    });

    try {
      let emit!: (e: AtlasSseEvent) => void;
      let finishStream!: () => void;
      mockStreamAtlasChat.mockImplementation(
        (opts: { onEvent: (e: AtlasSseEvent) => void }) => {
          emit = opts.onEvent;
          return new Promise<void>((resolve) => {
            finishStream = resolve;
          });
        },
      );

      let renderCount = 0;
      const { result } = renderHook(() => {
        renderCount++;
        return useAtlasStream({ enabled: true });
      });

      act(() => {
        void result.current.sendMessage("Burst test");
      });
      const rendersBeforeBurst = renderCount;

      // Emit 25 tokens within a single animation frame
      act(() => {
        for (let i = 0; i < 25; i++) {
          emit({ type: "text_delta", data: { delta: `t${i} ` } });
        }
      });

      // Only 1 rAF scheduled; 0 extra React commits until frame fires
      expect(rafSpy).toHaveBeenCalledTimes(1);
      expect(renderCount - rendersBeforeBurst).toBe(0);

      // Frame fires -> exactly 1 React commit with all 25 concatenated tokens
      act(() => {
        flushRaf?.(16);
      });
      expect(renderCount - rendersBeforeBurst).toBe(1);
      expect(result.current.messages[1].text).toBe(
        Array.from({ length: 25 }, (_, i) => `t${i} `).join(""),
      );

      // Trailing tokens followed by done flush synchronously without waiting for another rAF
      await act(async () => {
        emit({ type: "text_delta", data: { delta: "FINAL" } });
        emit({
          type: "done",
          data: { stopReason: "end_turn", totalUsage: { input: 5, output: 5, cache_read: 0, cache_write: 0 } },
        });
        finishStream();
      });
      expect(result.current.messages[1].text.endsWith("FINAL")).toBe(true);
      expect(result.current.isStreaming).toBe(false);
    } finally {
      rafSpy.mockRestore();
      cafSpy.mockRestore();
    }
  });
});

