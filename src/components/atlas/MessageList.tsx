"use client";

import { memo, useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { useLocaleStore } from "@/stores/useLocaleStore";
import { MessageBubble } from "./MessageBubble";
import { SuggestedPrompts } from "./SuggestedPrompts";
import type { AtlasMessageItem } from "@/lib/atlas/types";

function tx(t: (k: string) => string, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

export interface MessageListProps {
  messages: AtlasMessageItem[];
  isLoading?: boolean;
  isStreaming?: boolean;
  onSelectPrompt: (prompt: string) => void;
}

export const MessageList = memo(function MessageList({
  messages,
  isLoading,
  isStreaming,
  onSelectPrompt,
}: MessageListProps) {
  const t = useLocaleStore((s) => s.t);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const reducedMotionRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener?.("change", onChange);
    return () => {
      mq.removeEventListener?.("change", onChange);
    };
  }, []);

  useEffect(() => {
    const el = bottomRef.current;
    if (!el || typeof el.scrollIntoView !== "function") return;
    // Use instant scroll during active token streaming so overlapping smooth
    // animations do not fight each other at 60fps; smooth-scroll for discrete turns.
    el.scrollIntoView({
      behavior: isStreaming || reducedMotionRef.current ? "auto" : "smooth",
      block: "end",
    });
  }, [messages, isStreaming]);

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" />
        <span className="text-[13px]">{tx(t, "atlas.loadingHistory", "Loading conversation...")}</span>
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto px-4 py-2">
        <SuggestedPrompts onSelect={onSelectPrompt} disabled={isStreaming} />
      </div>
    );
  }

  return (
    <div
      role="log"
      aria-live="polite"
      aria-label={tx(t, "atlas.messagesAria", "Atlas conversation messages")}
      className="flex-1 space-y-4 overflow-y-auto px-4 py-4"
    >
      {messages.map((msg) => (
        <MessageBubble key={msg.id} message={msg} />
      ))}
      <div ref={bottomRef} />
    </div>
  );
});
