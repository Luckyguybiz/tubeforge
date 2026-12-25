// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockChannelFindMany, mockYoutubeGetChannels } = vi.hoisted(() => ({
  mockChannelFindMany: vi.fn(),
  mockYoutubeGetChannels: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    channel: { findMany: mockChannelFindMany },
  },
}));

vi.mock("@/server/routers/_app", () => ({
  appRouter: {
    createCaller: () => ({
      youtube: { getChannels: mockYoutubeGetChannels },
    }),
  },
}));

import { executeAtlasTool } from "@/server/atlas/executor";

describe("executeAtlasTool get_channel III.E.4.h compliance", () => {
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

    const res = (await executeAtlasTool(
      "get_channel",
      {},
      {
        userId: "user_123",
        session: { user: { id: "user_123" }, expires: "2099-01-01" } as never,
      },
    )) as { channels: Record<string, unknown>[] };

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
});
