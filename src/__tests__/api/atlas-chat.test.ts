// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockAuth,
  mockRateLimit,
  mockUsageFindUnique,
  mockConvFindUnique,
  mockConvUpdate,
  mockConvCreate,
  mockConvUpsert,
  mockMsgCreate,
  mockGetAnthropicClient,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockRateLimit: vi.fn(),
  mockUsageFindUnique: vi.fn(),
  mockConvFindUnique: vi.fn(),
  mockConvUpdate: vi.fn(),
  mockConvCreate: vi.fn(),
  mockConvUpsert: vi.fn(),
  mockMsgCreate: vi.fn(),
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
    atlasUsageDaily: { findUnique: mockUsageFindUnique },
    atlasConversation: {
      findUnique: mockConvFindUnique,
      update: mockConvUpdate,
      create: mockConvCreate,
      upsert: mockConvUpsert,
    },
    atlasMessage: { create: mockMsgCreate, findMany: vi.fn() },
  },
}));

import { POST } from "@/app/api/atlas/chat/route";

describe("POST /api/atlas/chat ownership & auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue({ success: true, reset: Date.now() + 3600_000 });
    mockUsageFindUnique.mockResolvedValue({ inputTokens: 0 });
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
});
