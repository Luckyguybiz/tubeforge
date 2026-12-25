// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import {
  parseSseChunk,
  streamAtlasChat,
  AtlasStreamError,
} from "@/lib/atlas/sse-client";
import {
  createConversationId,
  extractTextFromContentBlocks,
  type AtlasSseEvent,
} from "@/lib/atlas/types";

describe("atlas sse-client", () => {
  it("parses complete SSE frames and preserves trailing incomplete frame", () => {
    const chunk = [
      "event: meta",
      'data: {"conversationId":"c1","userMessageId":"u1","assistantMessageId":"a1"}',
      "",
      "event: text_delta",
      'data: {"delta":"Hello "}',
      "",
      "event: text_delta",
      'data: {"delta":"wor',
    ].join("\n");

    const { events, rest } = parseSseChunk(chunk);
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({
      type: "meta",
      data: { conversationId: "c1", userMessageId: "u1", assistantMessageId: "a1" },
    });
    expect(events[1]).toEqual({ type: "text_delta", data: { delta: "Hello " } });
    expect(rest).toContain("text_delta");
  });

  it("handles CRLF line endings and skips malformed JSON without crashing", () => {
    const chunk =
      "event: text_delta\r\ndata: {bad-json}\r\n\r\n" +
      "event: done\r\ndata: {\"stopReason\":\"end_turn\",\"totalUsage\":{\"input\":10,\"output\":5,\"cache_read\":0,\"cache_write\":0}}\r\n\r\n";
    const { events, rest } = parseSseChunk(chunk);
    expect(rest).toBe("");
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("done");
  });

  it("streams all SSE events from fetch ReadableStream", async () => {
    const encoder = new TextEncoder();
    const frames = [
      "event: meta\ndata: {\"conversationId\":\"c1\",\"userMessageId\":\"u1\",\"assistantMessageId\":\"a1\"}\n\n",
      "event: tool_use_start\ndata: {\"id\":\"t1\",\"name\":\"get_health_score\",\"args\":{}}\n\n",
      "event: tool_use_end\ndata: {\"id\":\"t1\",\"ok\":true,\"durationMs\":42}\n\n",
      "event: text_delta\ndata: {\"delta\":\"Score is 88.\"}\n\n",
      "event: done\ndata: {\"stopReason\":\"end_turn\",\"totalUsage\":{\"input\":120,\"output\":30,\"cache_read\":50,\"cache_write\":0}}\n\n",
    ];

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const f of frames) {
          controller.enqueue(encoder.encode(f));
        }
        controller.close();
      },
    });

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );

    const received: AtlasSseEvent[] = [];
    await streamAtlasChat({
      conversationId: "c1",
      message: "How is my health?",
      context: { route: "/publish/autopilot" },
      onEvent: (evt) => received.push(evt),
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(received.map((e) => e.type)).toEqual([
      "meta",
      "tool_use_start",
      "tool_use_end",
      "text_delta",
      "done",
    ]);
  });

  it("maps HTTP error JSON responses into AtlasStreamError", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "UNAUTHORIZED", message: "Sign in to chat with Atlas." },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      streamAtlasChat({
        conversationId: "c1",
        message: "Hi",
        onEvent: () => {},
        fetchFn: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      name: "AtlasStreamError",
      status: 401,
      code: "UNAUTHORIZED",
      message: "Sign in to chat with Atlas.",
    });

    expect(new AtlasStreamError("test", { status: 429, code: "RATE_LIMITED" }).code).toBe(
      "RATE_LIMITED",
    );
  });

  it("extracts text and tool calls from stored Anthropic content blocks", () => {
    const extracted = extractTextFromContentBlocks([
      { type: "tool_use", id: "tu_1", name: "get_jobs", input: { limit: 5 } },
      { type: "text", text: "You have 5 queued jobs." },
    ]);
    expect(extracted.text).toBe("You have 5 queued jobs.");
    expect(extracted.toolCalls).toEqual([
      { id: "tu_1", name: "get_jobs", args: { limit: 5 }, status: "done" },
    ]);
    expect(createConversationId()).toMatch(/^atlas_/);
  });
});
