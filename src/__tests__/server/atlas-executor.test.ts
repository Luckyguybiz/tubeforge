// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockChannelFindMany,
  mockWebhookEndpointFindMany,
  mockQueryRaw,
  mockYoutubeGetChannels,
  mockUploadJobsList,
  mockUploadJobsByMonth,
  mockWebhookDeliveries,
} = vi.hoisted(() => ({
  mockChannelFindMany: vi.fn(),
  mockWebhookEndpointFindMany: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockYoutubeGetChannels: vi.fn(),
  mockUploadJobsList: vi.fn(),
  mockUploadJobsByMonth: vi.fn(),
  mockWebhookDeliveries: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    channel: { findMany: mockChannelFindMany },
    webhookEndpoint: { findMany: mockWebhookEndpointFindMany },
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock("@/server/routers/_app", () => ({
  appRouter: {
    createCaller: () => ({
      youtube: { getChannels: mockYoutubeGetChannels },
      uploadJobs: { list: mockUploadJobsList, byMonth: mockUploadJobsByMonth },
      webhook: { deliveries: mockWebhookDeliveries },
    }),
  },
}));

import { executeAtlasTool } from "@/server/atlas/executor";
import { ToolError } from "@/server/atlas/tool-error";
import { computeHealthScore, aggregateHeatmap } from "@/server/atlas/health-score";
import { ATLAS_SYSTEM_PROMPT } from "@/server/atlas/system-prompt";

const ctx = {
  userId: "user_123",
  session: { user: { id: "user_123" }, expires: "2099-01-01" } as never,
};

describe("executeAtlasTool III.E.4.h compliance & validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("queries user-scoped TubeForge Channel rows and never calls YouTube Data API or leaks metrics", async () => {
    const now = new Date("2026-12-01T00:00:00.000Z");
    mockChannelFindMany.mockResolvedValue([
      {
        id: "ch_1",
        title: "Creator Channel",
        thumbnail: "https://example.com/thumb.jpg",
        platform: "YOUTUBE",
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const res = (await executeAtlasTool("get_channel", {}, ctx)) as {
      channels: Record<string, unknown>[];
    };

    expect(mockYoutubeGetChannels).not.toHaveBeenCalled();
    expect(mockChannelFindMany).toHaveBeenCalledTimes(1);
    const queryArg = mockChannelFindMany.mock.calls[0][0];
    expect(queryArg.where).toEqual({ userId: "user_123" });
    expect(queryArg.select).not.toHaveProperty("subscribers");
    expect(queryArg.select).not.toHaveProperty("subscriberCount");
    expect(queryArg.select).not.toHaveProperty("viewCount");
    expect(queryArg.select).not.toHaveProperty("videoCount");

    expect(res.channels).toHaveLength(1);
    expect(res.channels[0]).not.toHaveProperty("subscribers");
    expect(res.channels[0]).not.toHaveProperty("subscriberCount");
    expect(res.channels[0]).not.toHaveProperty("viewCount");
    expect(res.channels[0]).not.toHaveProperty("videoCount");
  });

  it("throws ToolError for invalid get_jobs status instead of leaking TRPC validation error", async () => {
    await expect(
      executeAtlasTool("get_jobs", { status: "INVALID_STATUS" }, ctx),
    ).rejects.toBeInstanceOf(ToolError);
    expect(mockUploadJobsList).not.toHaveBeenCalled();
  });

  it("converts NOT_FOUND webhookId into ToolError in get_webhooks_health", async () => {
    mockWebhookDeliveries.mockRejectedValueOnce({ code: "NOT_FOUND", message: "Webhook not found." });
    await expect(
      executeAtlasTool("get_webhooks_health", { webhookId: "wh_missing" }, ctx),
    ).rejects.toBeInstanceOf(ToolError);
  });

  it("rejects rolled-over invalid calendar dates (both YYYY-MM-DD and T-timestamp) in get_heatmap", async () => {
    await expect(
      executeAtlasTool("get_heatmap", { from: "2026-02-31", to: "2026-03-05" }, ctx),
    ).rejects.toBeInstanceOf(ToolError);
    await expect(
      executeAtlasTool("get_heatmap", { from: "2026-02-31T00:00:00Z", to: "2026-03-05T00:00:00Z" }, ctx),
    ).rejects.toBeInstanceOf(ToolError);
    await expect(
      executeAtlasTool("get_heatmap", { from: "2026-04-31T12:00:00.000Z", to: "2026-05-01T00:00:00Z" }, ctx),
    ).rejects.toBeInstanceOf(ToolError);
    expect(mockUploadJobsByMonth).not.toHaveBeenCalled();
  });

  it("system prompt does not promise YouTube view-count or watch-time analysis (III.E.4.h)", () => {
    expect(ATLAS_SYSTEM_PROMPT).not.toMatch(/47k views/i);
    expect(ATLAS_SYSTEM_PROMPT).not.toMatch(/average-watch-time/i);
    expect(ATLAS_SYSTEM_PROMPT).not.toMatch(/real retention graph/i);
  });

  it("batches aggregate get_webhooks_health into 2 queries instead of 2N+1 fan-out", async () => {
    mockWebhookEndpointFindMany.mockResolvedValueOnce([
      { id: "wh_1", url: "https://a.example.com/hook", active: true },
      { id: "wh_2", url: "https://b.example.com/hook", active: false },
    ]);
    mockQueryRaw.mockResolvedValueOnce([
      { webhookId: "wh_1", total: BigInt(5), succeeded: BigInt(4) },
    ]);

    const res = (await executeAtlasTool("get_webhooks_health", {}, ctx)) as {
      webhooks: Array<{
        id: string;
        url: string;
        active: boolean;
        successRate: number | null;
        recentFailures: number;
      }>;
    };

    expect(mockWebhookEndpointFindMany).toHaveBeenCalledTimes(1);
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
    expect(mockWebhookDeliveries).not.toHaveBeenCalled();
    expect(res.webhooks).toEqual([
      { id: "wh_1", url: "https://a.example.com/hook", active: true, successRate: 80, recentFailures: 1 },
      { id: "wh_2", url: "https://b.example.com/hook", active: false, successRate: null, recentFailures: 0 },
    ]);
  });
});

describe("computeHealthScore & aggregateHeatmap bounds", () => {
  it("caps coverage and score at 100 even with 15 UTC dates and future scheduled jobs", () => {
    const now = Date.now();
    const jobs = [];
    // 15 days spanning 14*24h plus 20 future scheduled days
    for (let d = -14; d <= 20; d++) {
      jobs.push({
        status: "COMPLETED",
        scheduledAt: new Date(now + d * 24 * 3600_000).toISOString(),
        createdAt: new Date(now).toISOString(),
      });
    }
    const result = computeHealthScore(jobs);
    expect(result.breakdown.coverage).toBeLessThanOrEqual(100);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.score).toBeGreaterThanOrEqual(0);
  });

  it("ignores invalid date values without throwing RangeError", () => {
    const jobs = [
      { status: "COMPLETED", createdAt: "not-a-date", scheduledAt: "bad-date" },
      { status: "COMPLETED", createdAt: new Date().toISOString() },
    ];
    expect(() => computeHealthScore(jobs)).not.toThrow();
    expect(() => aggregateHeatmap(jobs)).not.toThrow();
    expect(aggregateHeatmap(jobs)).toHaveLength(1);
  });
});
