"use client";

import { memo } from "react";
import dynamic from "next/dynamic";
import { Sparkles, User, AlertCircle } from "lucide-react";
import { useLocaleStore } from "@/stores/useLocaleStore";
import { cn } from "@/lib/utils";
import { ToolCallIndicator } from "./ToolCallIndicator";
import type { AtlasMessageItem } from "@/lib/atlas/types";

const MarkdownContent = dynamic(() => import("./MarkdownContent"), {
  ssr: false,
  loading: () => (
    <span className="inline-block h-3.5 w-24 animate-pulse rounded bg-muted motion-reduce:animate-none" aria-hidden="true" />
  ),
});

function tx(t: (k: string) => string, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

export const MessageBubble = memo(function MessageBubble({
  message,
}: {
  message: AtlasMessageItem;
}) {
  const t = useLocaleStore((s) => s.t);
  const isUser = message.role === "user";

  return (
    <div
      className={cn(
        "flex items-start gap-2.5",
        isUser ? "flex-row-reverse" : "flex-row",
      )}
    >
      <div
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-xl",
          isUser
            ? "bg-muted text-foreground"
            : "bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-sm shadow-brand-500/20",
        )}
        aria-hidden="true"
      >
        {isUser ? <User className="size-3.5" /> : <Sparkles className="size-3.5" />}
      </div>

      <div
        className={cn(
          "min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed",
          isUser
            ? "bg-gradient-to-r from-brand-500 to-violet-500 text-white shadow-sm"
            : "border border-border bg-card text-foreground shadow-xs",
        )}
      >
        {!isUser && message.toolCalls && message.toolCalls.length > 0 && (
          <ToolCallIndicator toolCalls={message.toolCalls} />
        )}

        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{message.text}</p>
        ) : (
          <div className="space-y-2 break-words [&_a]:text-brand-500 [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[12px] [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-2.5 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-border [&_th]:bg-muted/60 [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc [&_ul]:pl-5">
            {message.text ? (
              <MarkdownContent text={message.text} />
            ) : message.streaming ? (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="size-1.5 rounded-full bg-brand-500 animate-pulse motion-reduce:animate-none" />
                <span>{tx(t, "atlas.thinking", "Atlas is thinking...")}</span>
              </span>
            ) : null}
          </div>
        )}

        {message.error && (
          <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[12px] text-rose-600 dark:text-rose-400">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <span>{message.error}</span>
          </div>
        )}
      </div>
    </div>
  );
});
