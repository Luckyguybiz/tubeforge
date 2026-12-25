// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/cron/cleanup/route";

const {
  mockProcessedDelete,
  mockAuditDelete,
  mockWebhookDelete,
  mockAtlasMessageDelete,
  mockAtlasConversationDelete,
} = vi.hoisted(() => ({
  mockProcessedDelete: vi.fn(),
  mockAuditDelete: vi.fn(),
  mockWebhookDelete: vi.fn(),
  mockAtlasMessageDelete: vi.fn(),
  mockAtlasConversationDelete: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    processedEvent: { deleteMany: mockProcessedDelete },
    auditLog: { deleteMany: mockAuditDelete },
    webhookDelivery: { deleteMany: mockWebhookDelete },
    atlasMessage: { deleteMany: mockAtlasMessageDelete },
    atlasConversation: { deleteMany: mockAtlasConversationDelete },
  },
}));

describe("POST /api/cron/cleanup", () => {
  const prevSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-cron-secret";
    mockProcessedDelete.mockResolvedValue({ count: 2 });
    mockAuditDelete.mockResolvedValue({ count: 3 });
    mockWebhookDelete.mockResolvedValue({ count: 4 });
    mockAtlasMessageDelete.mockResolvedValue({ count: 7 });
    mockAtlasConversationDelete.mockResolvedValue({ count: 2 });
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  });

  it("rejects unauthorized calls with 401", async () => {
    const req = new Request("https://tubeforge.co/api/cron/cleanup", {
      method: "POST",
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("purges stale records including AtlasMessage and empty AtlasConversation older than 30 days", async () => {
    const now = Date.now();
    const req = new Request("https://tubeforge.co/api/cron/cleanup", {
      method: "POST",
      headers: { Authorization: "Bearer test-cron-secret" },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.purged).toEqual({
      processedEvents: 2,
      auditLogs: 3,
      webhookDeliveries: 4,
      atlasMessages: 7,
      atlasConversations: 2,
    });

    expect(mockAtlasMessageDelete).toHaveBeenCalledTimes(1);
    const msgCutoff: Date = mockAtlasMessageDelete.mock.calls[0][0].where.createdAt.lt;
    const msgAgeDays = (now - msgCutoff.getTime()) / (24 * 60 * 60 * 1000);
    expect(msgAgeDays).toBeGreaterThan(29.9);
    expect(msgAgeDays).toBeLessThan(30.1);

    expect(mockAtlasConversationDelete).toHaveBeenCalledTimes(1);
    const convWhere = mockAtlasConversationDelete.mock.calls[0][0].where;
    expect(convWhere.messages).toEqual({ none: {} });
    const convAgeDays = (now - convWhere.updatedAt.lt.getTime()) / (24 * 60 * 60 * 1000);
    expect(convAgeDays).toBeGreaterThan(29.9);
    expect(convAgeDays).toBeLessThan(30.1);
  });
});
