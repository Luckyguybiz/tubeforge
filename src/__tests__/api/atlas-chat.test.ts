// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockAuth,
  mockRateLimit,
  mockUsageFindUnique,
  mockUsageUpsert,
  mockConvFindUnique,
  mockConvUpdate,
  mockConvCreate,
  mockConvUpsert,
  mockMsgCreate,
  mockMsgFindMany,
  mockGetAnthropicClient,
  mockExecuteAtlasTool,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockRateLimit: vi.fn(),
  mockUsageFindUnique: vi.fn(),
  mockUsageUpsert: vi.fn(),
  mockConvFindUnique: vi.fn(),
  mockConvUpdate: vi.fn(),
  mockConvCreate: vi.fn(),
  mockConvUpsert: vi.fn(),
  mockMsgCreate: vi.fn(),
  mockMsgFindMany: vi.fn(),
  mockGetAnthropicClient: vi.fn(),
  mockExecuteAtlasTool: vi.fn(),
}));

vi.mock("@/lib/env", () => ({
  env: {
    AUTH_SECRET: "test-auth-secret",
    CRON_SECRET: "test-cron-secret",
    AUTH_GOOGLE_ID: "test-google-id",
    AUTH_GOOGLE_SECRET: "test-google-secret",
    DATABASE_URL: "postgresql://localhost:5432/test",
    STRIPE_SECRET_KEY: "sk_test_mock",
    STRIPE_WEBHOOK_SECRET: "whsec_test_mock",
    STRIPE_PRICE_PRO: "price_pro",
    STRIPE_PRICE_STUDIO: "price_studio",
    STRIPE_PRICE_PRO_ANNUAL: "",
    STRIPE_PRICE_STUDIO_ANNUAL: "",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    OPENAI_API_KEY: "",
    ANTHROPIC_API_KEY: "",
    RUNWAY_API_KEY: "",
    YOUTUBE_API_KEY: "",
    YT_DLP_API_URL: "",
    COBALT_API_URL: "",
    COBALT_API_KEY: "",
    SMTP_URL: "",
    EMAIL_FROM: "",
    RESEND_API_KEY: "",
    VPN_ENCRYPTION_KEY: "",
    VPN_SERVER_PUBLIC_KEY: "",
    VPN_SERVER_ENDPOINT: "57.128.254.111:51820",
    ELEVENLABS_API_KEY: "",
    KLING_ACCESS_KEY: "",
    KLING_SECRET_KEY: "",
    FAL_KEY: "",
    REPLICATE_API_TOKEN: "",
    GOOGLE_AI_API_KEY: "",
    NEXT_PUBLIC_SENTRY_DSN: "",
  },
}));
vi.mock("@/server/auth", () => ({ auth: mockAuth }));
vi.mock("@/server/atlas/executor", () => ({ executeAtlasTool: mockExecuteAtlasTool }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mockRateLimit }));
vi.mock("@/server/atlas/anthropic-client", () => ({
  ATLAS_MODEL: "claude-sonnet-4-5-20250929",
  AtlasConfigError: class AtlasConfigError extends Error {},
  getAnthropicClient: mockGetAnthropicClient,
  getLimitsForPlan: () => ({ messagesPerHour: 20, tokensPerDay: 200_000 }),
}));
vi.mock("@/server/db", () => ({
  db: {
    atlasUsageDaily: { findUnique: mockUsageFindUnique, upsert: mockUsageUpsert },
    atlasConversation: {
      findUnique: mockConvFindUnique,
      update: mockConvUpdate,
      create: mockConvCreate,
      upsert: mockConvUpsert,
    },
    atlasMessage: { create: mockMsgCreate, findMany: mockMsgFindMany },
  },
}));

import { APIUserAbortError } from "@anthropic-ai/sdk/error";
import { MessageStream } from "@anthropic-ai/sdk/lib/MessageStream";
import { POST } from "@/app/api/atlas/chat/route";
import { buildAnthropicHistory } from "@/server/atlas/history";
import { createSSEStream, type AtlasStreamEvent } from "@/server/atlas/sse";

function makeFakeAnthropicStream(opts: {
  text?: string;
  content?: Array<Record<string, unknown>>;
  stopReason?: string;
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number };
  error?: Error;
}) {
  const handlers: Record<string, Array<(...args: unknown[]) => void>> = {};
  const stream = {
    on(event: string, cb: (...args: unknown[]) => void) {
      handlers[event] = handlers[event] ?? [];
      handlers[event].push(cb);
      return stream;
    },
    abort: vi.fn(),
    done: vi.fn().mockResolvedValue(undefined),
    finalMessage: vi.fn().mockImplementation(async () => {
      if (opts.error) throw opts.error;
      return {
        content: opts.content ?? (opts.text ? [{ type: "text", text: opts.text }] : []),
        stop_reason: opts.stopReason ?? "end_turn",
        usage: opts.usage ?? { input_tokens: 100, output_tokens: 20 },
      };
    }),
  };
  queueMicrotask(() => {
    if (opts.text) {
      for (const cb of handlers.text ?? []) cb(opts.text);
    }
    if (opts.error) {
      for (const cb of handlers.error ?? []) cb(opts.error);
    } else {
      for (const cb of handlers.end ?? []) cb();
    }
  });
  return stream;
}

describe("POST /api/atlas/chat ownership, auth & history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue({ success: true, reset: Date.now() + 3600_000 });
    mockUsageFindUnique.mockResolvedValue({ inputTokens: 0 });
    mockUsageUpsert.mockResolvedValue({});
    mockGetAnthropicClient.mockReturnValue({});
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);
    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "c1", message: "hello" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 for whitespace-only message", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_1", plan: "PRO" } });
    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "c1", message: "    " }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 403 without mutating updatedAt when conversation belongs to another user", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_attacker", plan: "PRO" } });
    mockConvFindUnique.mockResolvedValue({ id: "conv_victim", userId: "user_victim" });

    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "conv_victim", message: "steal" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("FORBIDDEN");

    expect(mockConvFindUnique).toHaveBeenCalledWith({
      where: { id: "conv_victim" },
      select: { id: true, userId: true },
    });
    expect(mockConvUpdate).not.toHaveBeenCalled();
    expect(mockConvUpsert).not.toHaveBeenCalled();
    expect(mockConvCreate).not.toHaveBeenCalled();
    expect(mockMsgCreate).not.toHaveBeenCalled();
  });

  it("handles P2002 race on conversation creation and returns 403 if raced by another user", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_attacker", plan: "PRO" } });
    mockConvFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "conv_race", userId: "user_victim" });
    mockConvCreate.mockRejectedValueOnce(Object.assign(new Error("Unique"), { code: "P2002" }));

    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "conv_race", message: "hello" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("strips orphaned tool_use blocks and leading assistant rows before sending history to Anthropic", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_1", plan: "PRO" } });
    mockConvFindUnique.mockResolvedValue({ id: "conv_1", userId: "user_1" });
    mockConvUpdate.mockResolvedValue({ id: "conv_1", userId: "user_1" });
    mockMsgCreate.mockResolvedValue({ id: "u_new" });
    // Returned in DESC order (newest first) as Prisma findMany({ orderBy: { createdAt: 'desc' } })
    mockMsgFindMany.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "What about yesterday?" }] },
      {
        role: "assistant",
        content: [
          { type: "tool_use", id: "toolu_01", name: "get_health_score", input: {} },
          { type: "text", text: "Your health score is 85/100." },
        ],
      },
      { role: "user", content: [{ type: "text", text: "How am I doing?" }] },
      // Leading assistant message from a 20-message truncation boundary
      { role: "assistant", content: [{ type: "text", text: "Older assistant reply" }] },
    ]);

    const streamSpy = vi.fn().mockImplementation(() => makeFakeAnthropicStream({ text: "All good." }));
    mockGetAnthropicClient.mockReturnValue({ messages: { stream: streamSpy } });

    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "conv_1", message: "What about yesterday?" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    await res.text();

    expect(streamSpy).toHaveBeenCalledTimes(1);
    const sentMessages = streamSpy.mock.calls[0][0].messages;
    expect(sentMessages).toEqual([
      { role: "user", content: [{ type: "text", text: "How am I doing?" }] },
      { role: "assistant", content: [{ type: "text", text: "Your health score is 85/100." }] },
      { role: "user", content: [{ type: "text", text: "What about yesterday?" }] },
    ]);
  });

  it("buildAnthropicHistory merges consecutive user turns and drops tool-only assistant turns", () => {
    const messages = buildAnthropicHistory([
      { role: "assistant", content: [{ type: "text", text: "Leading assistant" }] },
      { role: "user", content: [{ type: "text", text: "First prompt" }] },
      { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "get_jobs", input: {} }] },
      { role: "user", content: [{ type: "text", text: "Retry prompt" }] },
      { role: "assistant", content: [{ type: "text", text: "Done." }] },
    ]);
    expect(messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "First prompt" },
          { type: "text", text: "Retry prompt" },
        ],
      },
      { role: "assistant", content: [{ type: "text", text: "Done." }] },
    ]);
  });

  it("createSSEStream handles early reader cancel without throwing Controller is already closed", async () => {
    let returned = false;
    async function* slowGen(): AsyncGenerator<AtlasStreamEvent, void, unknown> {
      try {
        yield { type: "text_delta", data: { delta: "chunk1" } };
        await new Promise((r) => setTimeout(r, 30));
        yield { type: "text_delta", data: { delta: "chunk2" } };
      } finally {
        returned = true;
      }
    }

    const sse = createSSEStream(slowGen());
    const reader = sse.getReader();
    const first = await reader.read();
    expect(first.done).toBe(false);
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 50));
    expect(returned).toBe(true);
  });

  it("aborts an in-flight real Anthropic MessageStream on request signal abort without unhandledRejection", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_1", plan: "PRO" } });
    mockConvFindUnique.mockResolvedValue({ id: "conv_abort", userId: "user_1" });
    mockConvUpdate.mockResolvedValue({ id: "conv_abort", userId: "user_1" });
    mockMsgCreate.mockResolvedValue({ id: "u_abort" });
    mockMsgFindMany.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "Stream forever" }] },
    ]);

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    const captured: { stream: MessageStream | null } = { stream: null };
    const streamSpy = vi.fn().mockImplementation((params: Record<string, unknown>, reqOpts?: { signal?: AbortSignal }) => {
      const fakeMessages = {
        create: (_p: unknown, opts?: { signal?: AbortSignal }) => ({
          withResponse: () =>
            new Promise((_resolve, reject) => {
              const onAbort = () => reject(new APIUserAbortError());
              if (opts?.signal?.aborted) onAbort();
              else opts?.signal?.addEventListener("abort", onAbort, { once: true });
            }),
        }),
      };
      captured.stream = MessageStream.createMessage(
        fakeMessages as never,
        params as never,
        reqOpts,
      );
      return captured.stream;
    });
    mockGetAnthropicClient.mockReturnValue({ messages: { stream: streamSpy } });

    try {
      const ac = new AbortController();
      const req = new Request("https://tubeforge.co/api/atlas/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: "conv_abort", message: "Stream forever" }),
        signal: ac.signal,
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      const first = await reader.read();
      expect(first.done).toBe(false);

      // Abort while the 25ms poll loop is waiting on the live MessageStream
      ac.abort();
      while (!(await reader.read()).done) {
        // drain until stream closes
      }
      await new Promise((r) => setTimeout(r, 60));

      expect(captured.stream?.aborted).toBe(true);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("aborts an in-flight real Anthropic MessageStream in finally when SSE reader cancels early", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_1", plan: "PRO" } });
    mockConvFindUnique.mockResolvedValue({ id: "conv_cancel", userId: "user_1" });
    mockConvUpdate.mockResolvedValue({ id: "conv_cancel", userId: "user_1" });
    mockMsgCreate.mockResolvedValue({ id: "u_cancel" });
    mockMsgFindMany.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "Cancel me" }] },
    ]);

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    const captured: { stream: MessageStream | null } = { stream: null };
    const streamSpy = vi.fn().mockImplementation((params: Record<string, unknown>, reqOpts?: { signal?: AbortSignal }) => {
      const fakeMessages = {
        create: (_p: unknown, opts?: { signal?: AbortSignal }) => ({
          withResponse: () =>
            new Promise((_resolve, reject) => {
              const onAbort = () => reject(new APIUserAbortError());
              if (opts?.signal?.aborted) onAbort();
              else opts?.signal?.addEventListener("abort", onAbort, { once: true });
            }),
        }),
      };
      captured.stream = MessageStream.createMessage(
        fakeMessages as never,
        params as never,
        reqOpts,
      );
      return captured.stream;
    });
    mockGetAnthropicClient.mockReturnValue({ messages: { stream: streamSpy } });

    try {
      const req = new Request("https://tubeforge.co/api/atlas/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: "conv_cancel", message: "Cancel me" }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      await reader.read(); // meta event
      // Give generator one tick to enter messages.stream()
      await new Promise((r) => setTimeout(r, 15));
      await reader.cancel();
      await new Promise((r) => setTimeout(r, 60));

      expect(captured.stream?.aborted).toBe(true);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("persists iteration 0 token usage via atlasUsageDaily.upsert when iteration 1 errors mid-turn", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_1", plan: "PRO" } });
    mockConvFindUnique.mockResolvedValue({ id: "conv_usage", userId: "user_1" });
    mockConvUpdate.mockResolvedValue({ id: "conv_usage", userId: "user_1" });
    mockMsgCreate.mockResolvedValue({ id: "u_usage" });
    mockMsgFindMany.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "Check my health score" }] },
    ]);
    mockExecuteAtlasTool.mockResolvedValueOnce({ score: 88 });

    const streamSpy = vi
      .fn()
      .mockImplementationOnce(() =>
        makeFakeAnthropicStream({
          stopReason: "tool_use",
          content: [{ type: "tool_use", id: "toolu_1", name: "get_health_score", input: {} }],
          usage: { input_tokens: 120, output_tokens: 30, cache_read_input_tokens: 15 },
        }),
      )
      .mockImplementationOnce(() =>
        makeFakeAnthropicStream({
          error: new Error("Anthropic 529 overloaded"),
        }),
      );
    mockGetAnthropicClient.mockReturnValue({ messages: { stream: streamSpy } });

    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "conv_usage", message: "Check my health score" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const sseText = await res.text();
    expect(sseText).toContain("STREAM_ERROR");

    expect(mockUsageUpsert).toHaveBeenCalledTimes(1);
    expect(mockUsageUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {
          inputTokens: { increment: 120 },
          outputTokens: { increment: 30 },
          cacheReads: { increment: 15 },
        },
        create: expect.objectContaining({
          userId: "user_1",
          inputTokens: 120,
          outputTokens: 30,
          cacheReads: 15,
        }),
      }),
    );
  });

  it("streams async text deltas reactively without 25ms busy-polling delay", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_1", plan: "PRO" } });
    mockConvFindUnique.mockResolvedValue({ id: "conv_reactive", userId: "user_1" });
    mockConvUpdate.mockResolvedValue({ id: "conv_reactive", userId: "user_1" });
    mockMsgCreate.mockResolvedValue({ id: "u_reactive" });
    mockMsgFindMany.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "Stream fast" }] },
    ]);

    const streamSpy = vi.fn().mockImplementation(() => {
      const handlers: Record<string, Array<(...args: unknown[]) => void>> = {};
      const stream = {
        on(event: string, cb: (...args: unknown[]) => void) {
          handlers[event] = handlers[event] ?? [];
          handlers[event].push(cb);
          return stream;
        },
        abort: vi.fn(),
        done: vi.fn().mockResolvedValue(undefined),
        finalMessage: vi.fn().mockResolvedValue({
          content: [{ type: "text", text: "0123456789" }],
          stop_reason: "end_turn",
          usage: { input_tokens: 10, output_tokens: 10 },
        }),
      };
      // Emit 10 deltas spaced 2ms apart — 25ms polling would take >=250ms,
      // reactive wakeup completes in ~20-60ms.
      void (async () => {
        for (let i = 0; i < 10; i++) {
          await new Promise((r) => setTimeout(r, 2));
          for (const cb of handlers.text ?? []) cb(String(i));
        }
        for (const cb of handlers.end ?? []) cb();
      })();
      return stream;
    });
    mockGetAnthropicClient.mockReturnValue({ messages: { stream: streamSpy } });

    const t0 = Date.now();
    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "conv_reactive", message: "Stream fast" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const sseText = await res.text();
    const elapsed = Date.now() - t0;

    expect(sseText).toContain('"delta":"0"');
    expect(sseText).toContain('"delta":"9"');
    expect(elapsed).toBeLessThan(180);
  });

  it("executes multiple tool_use blocks concurrently while preserving tool_result order", async () => {
    mockAuth.mockResolvedValue({ user: { id: "user_1", plan: "PRO" } });
    mockConvFindUnique.mockResolvedValue({ id: "conv_parallel", userId: "user_1" });
    mockConvUpdate.mockResolvedValue({ id: "conv_parallel", userId: "user_1" });
    mockMsgCreate.mockResolvedValue({ id: "u_parallel" });
    mockMsgFindMany.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "Check jobs and health" }] },
    ]);

    let activeCount = 0;
    let maxConcurrent = 0;
    mockExecuteAtlasTool.mockImplementation(async (name: string) => {
      activeCount++;
      maxConcurrent = Math.max(maxConcurrent, activeCount);
      await new Promise((r) => setTimeout(r, name === "get_jobs" ? 35 : 10));
      activeCount--;
      return { tool: name };
    });

    const streamSpy = vi
      .fn()
      .mockImplementationOnce(() =>
        makeFakeAnthropicStream({
          stopReason: "tool_use",
          content: [
            { type: "tool_use", id: "tu_1", name: "get_jobs", input: {} },
            { type: "tool_use", id: "tu_2", name: "get_health_score", input: {} },
          ],
          usage: { input_tokens: 50, output_tokens: 20 },
        }),
      )
      .mockImplementationOnce(() =>
        makeFakeAnthropicStream({
          text: "Both checked.",
          usage: { input_tokens: 80, output_tokens: 10 },
        }),
      );
    mockGetAnthropicClient.mockReturnValue({ messages: { stream: streamSpy } });

    const req = new Request("https://tubeforge.co/api/atlas/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: "conv_parallel", message: "Check jobs and health" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    await res.text();

    expect(maxConcurrent).toBe(2);
    const secondCallMessages = streamSpy.mock.calls[1][0].messages;
    const toolResultMsg = secondCallMessages[secondCallMessages.length - 1];
    expect(toolResultMsg.content.map((b: { tool_use_id: string }) => b.tool_use_id)).toEqual([
      "tu_1",
      "tu_2",
    ]);
  });
});

