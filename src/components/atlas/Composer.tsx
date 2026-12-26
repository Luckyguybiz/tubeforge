"use client";

import { memo, useState, useRef, type KeyboardEvent } from "react";
import { Send, Square } from "lucide-react";
import { useLocaleStore } from "@/stores/useLocaleStore";
import { cn } from "@/lib/utils";

function tx(t: (k: string) => string, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

const MAX_LENGTH = 4000;

export interface ComposerProps {
  onSend: (text: string) => void;
  onStop?: () => void;
  isStreaming?: boolean;
  disabled?: boolean;
}

export const Composer = memo(function Composer({ onSend, onStop, isStreaming, disabled }: ComposerProps) {
  const t = useLocaleStore((s) => s.t);
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const trimmed = value.trim();
  const canSend = trimmed.length > 0 && trimmed.length <= MAX_LENGTH && !isStreaming && !disabled;

  const submit = () => {
    if (!canSend) return;
    onSend(trimmed);
    setValue("");
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t border-border bg-background/95 px-4 pt-3 pb-2">
      <div className="flex items-end gap-2 rounded-2xl border border-border bg-card px-3 py-2 focus-within:border-brand-500/60 focus-within:ring-2 focus-within:ring-brand-500/15">
        <textarea
          ref={textareaRef}
          rows={2}
          maxLength={MAX_LENGTH}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          aria-label={tx(t, "atlas.composerAria", "Message Atlas")}
          placeholder={tx(
            t,
            "atlas.composerPlaceholder",
            "Ask about your upload jobs, cadence, or failures...",
          )}
          className="max-h-32 min-h-[44px] w-full resize-none bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />

        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label={tx(t, "atlas.stop", "Stop generating")}
            className="tf-focusable flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-xs transition-colors motion-reduce:transition-none hover:bg-rose-600"
          >
            <Square className="size-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            aria-label={tx(t, "atlas.send", "Send message")}
            className={cn(
              "tf-focusable flex size-9 shrink-0 items-center justify-center rounded-xl transition-all motion-reduce:transition-none",
              canSend
                ? "bg-gradient-to-r from-brand-500 to-violet-500 text-white shadow-sm hover:opacity-95"
                : "bg-muted text-muted-foreground cursor-not-allowed",
            )}
          >
            <Send className="size-4" />
          </button>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-muted-foreground">
        <span>{tx(t, "atlas.composerHint", "Enter to send · Shift+Enter for newline")}</span>
        <span className="font-mono">
          {value.length}/{MAX_LENGTH}
        </span>
      </div>
    </div>
  );
});
