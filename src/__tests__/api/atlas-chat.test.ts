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

import { POST } from "@/app/api/atlas/chat/route";
import { buildAnthropicHistory } from "@/server/atlas/history";
import { createSSEStream, type AtlasStreamEvent } from "@/server/atlas/sse";

function makeFakeAnthropicStream(opts: {
  text?: string;
  usage?: { input_tokens: number; output_tokens: number };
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
    finalMessage: vi.fn().mockImplementation(async () => {
      if (opts.error) throw opts.error;
      return {
        content: opts.text ? [{ type: "text", text: opts.text }] : [],
        stop_reason: "end_turn",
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
});
