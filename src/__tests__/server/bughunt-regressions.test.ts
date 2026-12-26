// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TRPCError } from "@trpc/server";

const {
  mockApiKeyFindUnique,
  mockApiKeyUpdate,
  mockRateLimit,
  mockLookup,
  mockAuthenticateApiRequest,
  mockUploadJobFindFirst,
  mockUploadJobUpdateMany,
  mockUploadJobCreate,
} = vi.hoisted(() => ({
  mockApiKeyFindUnique: vi.fn(),
  mockApiKeyUpdate: vi.fn(),
  mockRateLimit: vi.fn(),
  mockLookup: vi.fn(),
  mockAuthenticateApiRequest: vi.fn(),
  mockUploadJobFindFirst: vi.fn(),
  mockUploadJobUpdateMany: vi.fn(),
  mockUploadJobCreate: vi.fn(),
}));

vi.mock("@/server/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/api-auth", () => ({
  authenticateApiRequest: (...args: unknown[]) => mockAuthenticateApiRequest(...args),
}));
vi.mock("node:dns/promises", () => ({
  lookup: (...args: unknown[]) => mockLookup(...args),
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));
vi.mock("@/lib/logger", () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  recordRequest: vi.fn(),
}));
vi.mock("@/server/db", () => ({
  db: {
    apiKey: { findUnique: mockApiKeyFindUnique, update: mockApiKeyUpdate },
    webhookDelivery: { create: vi.fn().mockResolvedValue({}) },
    uploadJob: {
      findFirst: mockUploadJobFindFirst,
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: mockUploadJobUpdateMany,
      create: mockUploadJobCreate,
    },
    channel: { findFirst: vi.fn() },
    externalUser: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import { lookupApiKey } from "@/lib/api-keys";
import { webhookRouter } from "@/server/routers/webhook";
import { uploadJobsRouter } from "@/server/routers/uploadJobs";
import { POST as schedulePosts } from "@/app/api/v1/posts/schedule/route";
import { POST as cancelRestJob } from "@/app/api/v1/youtube/jobs/[id]/route";

describe("Security & concurrency regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue({ success: true, remaining: 9, reset: Date.now() + 60_000 });
    mockApiKeyUpdate.mockResolvedValue({});
    mockAuthenticateApiRequest.mockResolvedValue({ userId: "u1", apiKeyId: "ak_1" });
  });

  it("lookupApiKey rejects soft-revoked API keys", async () => {
    mockApiKeyFindUnique.mockResolvedValueOnce({
      id: "key_1",
      userId: "user_1",
      revokedAt: new Date("2026-12-01T00:00:00Z"),
    });
    const userId = await lookupApiKey("tf_revoked_key");
    expect(userId).toBeNull();
    expect(mockApiKeyUpdate).not.toHaveBeenCalled();
  });

  it("lookupApiKey accepts active (non-revoked) API keys", async () => {
    mockApiKeyFindUnique.mockResolvedValueOnce({
      id: "key_2",
      userId: "user_2",
      revokedAt: null,
    });
    const userId = await lookupApiKey("tf_active_key");
    expect(userId).toBe("user_2");
  });

  it("webhook.register rejects http://, private/internal, and trailing-dot URLs", async () => {
    const dbMock = {
      user: { findUnique: vi.fn().mockResolvedValue({ plan: "STUDIO" }) },
      webhookEndpoint: { count: vi.fn().mockResolvedValue(0), create: vi.fn() },
    };
    const caller = webhookRouter.createCaller({
      db: dbMock as never,
      session: { user: { id: "u1", plan: "STUDIO" }, expires: "2099-01-01" } as never,
    });

    await expect(
      caller.register({ url: "http://127.0.0.1:3000/api/cron/cleanup", events: ["job.completed"] }),
    ).rejects.toThrow(TRPCError);
    await expect(
      caller.register({ url: "https://169.254.169.254/latest/meta-data/", events: ["job.completed"] }),
    ).rejects.toThrow(TRPCError);
    await expect(
      caller.register({ url: "https://localhost./admin", events: ["job.completed"] }),
    ).rejects.toThrow(TRPCError);
    expect(dbMock.webhookEndpoint.create).not.toHaveBeenCalled();
  });

  it("webhook.test sends ONLY to the targeted endpoint (not all endpoints)", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    mockLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);

    const findMany = vi.fn();
    const dbMock = {
      webhookEndpoint: {
        findFirst: vi.fn().mockResolvedValue({
          id: "wh_target",
          url: "https://hooks.target.org/cb",
          secret: "whsec_secret",
          active: true,
        }),
        findMany,
      },
    };
    const caller = webhookRouter.createCaller({
      db: dbMock as never,
      session: { user: { id: "u1", plan: "STUDIO" }, expires: "2099-01-01" } as never,
    });

    const res = await caller.test({ id: "wh_target" });
    expect(res).toEqual({ sent: true });
    await new Promise((r) => setTimeout(r, 30));
    expect(findMany).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe("https://hooks.target.org/cb");
    vi.unstubAllGlobals();
  });

  it("uploadJobs.create rejects private/HTTP videoUrl (SSRF)", async () => {
    const dbMock = {
      channel: { findFirst: vi.fn() },
      uploadJob: { create: vi.fn() },
    };
    const caller = uploadJobsRouter.createCaller({
      db: dbMock as never,
      session: { user: { id: "u1" }, expires: "2099-01-01" } as never,
    });

    await expect(
      caller.create({
        channelId: "ch_1",
        videoUrl: "http://127.0.0.1:8000/internal.mp4",
        title: "Test",
      }),
    ).rejects.toThrow(TRPCError);
    expect(dbMock.uploadJob.create).not.toHaveBeenCalled();
  });

  it("POST /api/v1/posts/schedule rejects unsafe videoUrl and thumbnailUrl (SSRF)", async () => {
    for (const payload of [
      {
        items: [
          {
            channelId: "ch_1",
            videoUrl: "http://127.0.0.1:3000/internal.mp4",
            title: "Bad video URL",
          },
        ],
      },
      {
        items: [
          {
            channelId: "ch_1",
            videoUrl: "https://169.254.169.254/latest/meta-data/",
            title: "Metadata video URL",
          },
        ],
      },
      {
        items: [
          {
            channelId: "ch_1",
            videoUrl: "https://localhost./video.mp4",
            title: "Trailing-dot FQDN video URL",
          },
        ],
      },
      {
        items: [
          {
            channelId: "ch_1",
            videoUrl: "https://cdn.example.org/valid.mp4",
            thumbnailUrl: "https://169.254.169.254/thumb.jpg",
            title: "Bad thumbnail URL",
          },
        ],
      },
    ]) {
      const req = new Request("https://tubeforge.co/api/v1/posts/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const res = await schedulePosts(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe("invalid_url");
    }
    expect(mockUploadJobCreate).not.toHaveBeenCalled();
  });

  it("uploadJobs.cancel returns CONFLICT when worker races and claims job first", async () => {
    const dbMock = {
      uploadJob: {
        findFirst: vi.fn().mockResolvedValue({ id: "job_1", status: "QUEUED" }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const caller = uploadJobsRouter.createCaller({
      db: dbMock as never,
      session: { user: { id: "u1" }, expires: "2099-01-01" } as never,
    });

    await expect(caller.cancel({ jobId: "job_1" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("uploadJobs.retry returns CONFLICT when concurrent retry or status transition wins the atomic update", async () => {
    const dbMock = {
      uploadJob: {
        findFirst: vi.fn().mockResolvedValue({ id: "job_2", status: "FAILED", retryCount: 1 }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const caller = uploadJobsRouter.createCaller({
      db: dbMock as never,
      session: { user: { id: "u1" }, expires: "2099-01-01" } as never,
    });

    await expect(caller.retry({ jobId: "job_2" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("POST /api/v1/youtube/jobs/[id] returns 409 when worker claims job before atomic cancel updateMany", async () => {
    mockUploadJobFindFirst.mockResolvedValueOnce({ id: "job_3", status: "QUEUED" });
    mockUploadJobUpdateMany.mockResolvedValueOnce({ count: 0 });

    const req = new Request("https://tubeforge.co/api/v1/youtube/jobs/job_3", {
      method: "POST",
    });
    const res = await cancelRestJob(req, { params: Promise.resolve({ id: "job_3" }) });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("invalid_state");
  });
});
