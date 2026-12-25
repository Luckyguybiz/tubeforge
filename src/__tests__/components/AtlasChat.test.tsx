import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const mockSendMessage = vi.fn();
const mockStopStreaming = vi.fn();
const mockStartNew = vi.fn();
const mockSelectConv = vi.fn();
const mockDeleteConv = vi.fn();

vi.mock("@/stores/useLocaleStore", () => ({
  useLocaleStore: (selector: (s: unknown) => unknown) =>
    selector({
      t: (key: string) => key,
    }),
}));

vi.mock("@/stores/useNotificationStore", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      atlas: {
        listConversations: { invalidate: vi.fn() },
        todayUsage: { invalidate: vi.fn() },
      },
    }),
    uploadJobs: {
      list: {
        useQuery: () => ({
          data: { items: [] },
          isFetching: false,
          refetch: vi.fn(),
        }),
      },
    },
    atlas: {
      listConversations: {
        useQuery: () => ({ data: { items: [] }, isLoading: false }),
      },
      todayUsage: {
        useQuery: () => ({ data: { inputTokens: 0, outputTokens: 0, cacheReads: 0 } }),
      },
      listMessages: {
        useQuery: () => ({ data: undefined, isLoading: false }),
      },
      deleteConversation: {
        useMutation: () => ({ mutateAsync: vi.fn() }),
      },
    },
  },
}));

vi.mock("@/components/atlas/useAtlasStream", () => ({
  useAtlasStream: () => ({
    conversationId: "conv_test",
    messages: [],
    isStreaming: false,
    error: null,
    lastUsage: null,
    conversations: [
      {
        id: "conv_prev",
        title: "Yesterday check",
        archived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        _count: { messages: 2 },
      },
    ],
    isLoadingConversations: false,
    isLoadingMessages: false,
    todayUsage: { inputTokens: 400, outputTokens: 100, cacheReads: 0 },
    sendMessage: mockSendMessage,
    stopStreaming: mockStopStreaming,
    startNewConversation: mockStartNew,
    selectConversation: mockSelectConv,
    deleteConversation: mockDeleteConv,
  }),
}));

import { AtlasChat } from "@/components/atlas/AtlasChat";
import { AtlasChatTrigger } from "@/components/atlas/AtlasChatTrigger";
import { ToolCallIndicator } from "@/components/atlas/ToolCallIndicator";
import { AutopilotPage } from "@/views/Publish/AutopilotPage";

describe("AtlasChat UI & AutopilotPage integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders trigger and calls onClick", () => {
    const onClick = vi.fn();
    render(<AtlasChatTrigger onClick={onClick} />);
    const btn = screen.getByRole("button", { name: "Ask Atlas" });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders AtlasChat empty state with suggested prompts and sends on click", () => {
    render(<AtlasChat open={true} onOpenChange={vi.fn()} />);
    expect(screen.getByText("Atlas AI")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Uses your TubeForge upload jobs and channel list, not YouTube API metrics.",
      ),
    ).toBeInTheDocument();

    const healthBtn = screen.getByText("Delivery health").closest("button")!;
    fireEvent.click(healthBtn);
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
  });

  it("renders ToolCallIndicator status pills", () => {
    render(
      <ToolCallIndicator
        toolCalls={[
          { id: "1", name: "get_health_score", status: "done", durationMs: 35 },
          { id: "2", name: "get_jobs", status: "running" },
        ]}
      />,
    );
    expect(screen.getByText("Computing delivery health")).toBeInTheDocument();
    expect(screen.getByText("35ms")).toBeInTheDocument();
    expect(screen.getByText("Checking upload jobs")).toBeInTheDocument();
  });

  it("mounts Atlas trigger inside AutopilotPage and opens the sheet", () => {
    render(<AutopilotPage />);
    const triggers = screen.getAllByRole("button", { name: "Ask Atlas" });
    expect(triggers.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(triggers[0]);
    expect(screen.getByText("Atlas AI")).toBeInTheDocument();
  });
});
