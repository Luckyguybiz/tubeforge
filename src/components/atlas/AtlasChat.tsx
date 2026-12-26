"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, Plus, History, Trash2, ChevronLeft } from "lucide-react";
import { useLocaleStore } from "@/stores/useLocaleStore";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAtlasStream } from "./useAtlasStream";
import { MessageList } from "./MessageList";
import { Composer } from "./Composer";

function tx(t: (k: string) => string, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

export interface AtlasChatProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route?: string;
}

export function AtlasChat({ open, onOpenChange, route = "/publish/autopilot" }: AtlasChatProps) {
  const t = useLocaleStore((s) => s.t);
  const [showHistory, setShowHistory] = useState(false);

  const {
    conversationId,
    messages,
    isStreaming,
    conversations,
    isLoadingConversations,
    isLoadingMessages,
    todayUsage,
    sendMessage,
    stopStreaming,
    startNewConversation,
    selectConversation,
    deleteConversation,
  } = useAtlasStream({ route, enabled: open });

  // Preload MarkdownContent chunk once the drawer mounts so the first assistant
  // reply renders immediately without a blank-bubble loading flash.
  useEffect(() => {
    void import("./MarkdownContent");
  }, []);

  const handleSend = useCallback(
    (text: string) => {
      void sendMessage(text);
    },
    [sendMessage],
  );

  const totalTokensToday = todayUsage.inputTokens + todayUsage.outputTokens;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-lg motion-reduce:transition-none motion-reduce:animate-none"
      >
        <SheetHeader className="border-b border-border px-4 py-3 pr-11">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-sm">
                <Sparkles className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <SheetTitle className="text-[15px] font-bold">
                    {tx(t, "atlas.title", "Atlas AI")}
                  </SheetTitle>
                  <span className="rounded-md bg-brand-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-brand-500">
                    Autopilot
                  </span>
                </div>
                <SheetDescription className="truncate text-[11px]">
                  {tx(t, "atlas.subtitle", "Publishing assistant for your TubeForge queue")}
                </SheetDescription>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                aria-pressed={showHistory}
                title={tx(t, "atlas.history", "History")}
                className={cn(
                  "tf-focusable inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors motion-reduce:transition-none",
                  showHistory
                    ? "border-brand-500 bg-brand-500/10 text-brand-500"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                {showHistory ? <ChevronLeft className="size-3.5" /> : <History className="size-3.5" />}
                <span className="hidden sm:inline">{tx(t, "atlas.history", "History")}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHistory(false);
                  startNewConversation();
                }}
                title={tx(t, "atlas.newChat", "New chat")}
                className="tf-focusable inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2 text-[11px] font-semibold text-foreground transition-colors motion-reduce:transition-none hover:bg-muted"
              >
                <Plus className="size-3.5" />
                <span className="hidden sm:inline">{tx(t, "atlas.newChat", "New")}</span>
              </button>
            </div>
          </div>
        </SheetHeader>

        {showHistory ? (
          <div className="flex-1 overflow-y-auto p-4">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {tx(t, "atlas.recentConversations", "Recent conversations")}
            </h4>
            {isLoadingConversations ? (
              <p className="py-6 text-center text-[12px] text-muted-foreground">
                {tx(t, "atlas.loadingHistory", "Loading conversation...")}
              </p>
            ) : conversations.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-muted-foreground">
                {tx(t, "atlas.noConversations", "No saved conversations yet.")}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {conversations.map((conv) => {
                  const active = conv.id === conversationId;
                  return (
                    <li
                      key={conv.id}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors motion-reduce:transition-none",
                        active
                          ? "border-brand-500/60 bg-brand-500/5"
                          : "border-border bg-card hover:bg-muted/60",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          selectConversation(conv.id);
                          setShowHistory(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-[13px] font-semibold text-foreground">
                          {conv.title || tx(t, "atlas.untitled", "Untitled chat")}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {conv._count?.messages ?? 0} {tx(t, "atlas.messagesCount", "messages")}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteConversation(conv.id)}
                        aria-label={tx(t, "atlas.deleteChat", "Delete conversation")}
                        className="tf-focusable rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <>
            <MessageList
              messages={messages}
              isLoading={isLoadingMessages}
              isStreaming={isStreaming}
              onSelectPrompt={handleSend}
            />
            <Composer
              onSend={handleSend}
              onStop={stopStreaming}
              isStreaming={isStreaming}
            />
          </>
        )}

        {/* III.E.4.h compliance + token usage footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/30 px-4 py-2 text-[10px] text-muted-foreground">
          <span className="truncate">
            {tx(
              t,
              "atlas.complianceNote",
              "Uses your TubeForge upload jobs and channel list, not YouTube API metrics.",
            )}
          </span>
          {totalTokensToday > 0 && (
            <span className="shrink-0 font-mono">
              {totalTokensToday.toLocaleString()} {tx(t, "atlas.tokensToday", "tok/day")}
            </span>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
