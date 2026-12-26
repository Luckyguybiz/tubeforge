// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TRPCError } from "@trpc/server";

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

vi.mock("@/server/auth", () => ({
  auth: vi.fn(),
}));

import { appRouter } from "@/server/routers/_app";
import { atlasRouter } from "@/server/routers/atlas";

function createMockDb() {
  return {
    atlasConversation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    atlasMessage: {
      findMany: vi.fn(),
    },
    atlasUsageDaily: {
      findUnique: vi.fn(),
    },
  };
}

function createCaller(db: ReturnType<typeof createMockDb>, userId: string | null = "user_1") {
  const session = userId
    ? {
        user: { id: userId, email: "creator@tubeforge.co", name: "Creator", plan: "PRO" },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      }
    : null;
  return appRouter.createCaller({
    db: db as never,
    session: session as never,
  });
}

describe("atlasRouter & appRouter registration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registers atlas router on appRouter", () => {
    expect(appRouter._def.procedures).toHaveProperty("atlas.listConversations");
    expect(appRouter._def.procedures).toHaveProperty("atlas.listMessages");
    expect(appRouter._def.procedures).toHaveProperty("atlas.archiveConversation");
    expect(appRouter._def.procedures).toHaveProperty("atlas.deleteConversation");
    expect(appRouter._def.procedures).toHaveProperty("atlas.todayUsage");
    expect(atlasRouter).toBeDefined();
  });

  it("rejects unauthenticated requests", async () => {
    const db = createMockDb();
    const caller = createCaller(db, null);
    await expect(caller.atlas.listConversations()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("lists conversations scoped to current user", async () => {
    const db = createMockDb();
    db.atlasConversation.findMany.mockResolvedValue([
      {
        id: "conv_1",
        title: "Queue check",
        archived: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        _count: { messages: 4 },
      },
    ]);
    const caller = createCaller(db, "user_1");
    const res = await caller.atlas.listConversations({ limit: 10, archived: false });
    expect(res.items).toHaveLength(1);
    expect(db.atlasConversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user_1", archived: false },
        take: 10,
      }),
    );
  });

  it("throws NOT_FOUND when listMessages targets another users conversation", async () => {
    const db = createMockDb();
    db.atlasConversation.findFirst.mockResolvedValue(null);
    const caller = createCaller(db, "user_1");
    await expect(
      caller.atlas.listMessages({ conversationId: "other_conv" }),
    ).rejects.toBeInstanceOf(TRPCError);
  });

  it("fetches most recent messages (desc) and returns them in ascending chronological order", async () => {
    const db = createMockDb();
    db.atlasConversation.findFirst.mockResolvedValue({
      id: "conv_1",
      title: "Long chat",
      createdAt: new Date("2026-12-01T00:00:00Z"),
    });
    // Mock Prisma returning newest-first
    db.atlasMessage.findMany.mockResolvedValue([
      { id: "m52", role: "assistant", content: [{ type: "text", text: "Latest reply" }], usage: null, createdAt: new Date("2026-12-01T01:02:00Z") },
      { id: "m51", role: "user", content: [{ type: "text", text: "Latest question" }], usage: null, createdAt: new Date("2026-12-01T01:01:00Z") },
    ]);
    const caller = createCaller(db, "user_1");
    const res = await caller.atlas.listMessages({ conversationId: "conv_1", limit: 2 });
    expect(db.atlasMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { createdAt: "desc" },
        take: 2,
      }),
    );
    expect(res.items.map((m) => m.id)).toEqual(["m51", "m52"]);
  });

  it("archives, deletes, and reads todayUsage", async () => {
    const db = createMockDb();
    db.atlasConversation.findFirst.mockResolvedValue({ id: "conv_1", userId: "user_1" });
    db.atlasConversation.update.mockResolvedValue({ id: "conv_1", archived: true });
    db.atlasConversation.delete.mockResolvedValue({ id: "conv_1" });
    db.atlasUsageDaily.findUnique.mockResolvedValue({
      inputTokens: 1200,
      outputTokens: 350,
      cacheReads: 800,
    });

    const caller = createCaller(db, "user_1");
    expect(await caller.atlas.archiveConversation({ conversationId: "conv_1" })).toEqual({
      archived: true,
    });
    expect(await caller.atlas.deleteConversation({ conversationId: "conv_1" })).toEqual({
      deleted: true,
    });
    expect(await caller.atlas.todayUsage()).toEqual({
      inputTokens: 1200,
      outputTokens: 350,
      cacheReads: 800,
    });
  });
});
