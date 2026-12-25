"use client";

import { Sparkles } from "lucide-react";
import { useLocaleStore } from "@/stores/useLocaleStore";
import { cn } from "@/lib/utils";

function tx(t: (k: string) => string, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

export interface AtlasChatTriggerProps {
  onClick: () => void;
  variant?: "header" | "floating";
  className?: string;
}

export function AtlasChatTrigger({
  onClick,
  variant = "header",
  className,
}: AtlasChatTriggerProps) {
  const t = useLocaleStore((s) => s.t);
  const label = tx(t, "atlas.askAtlas", "Ask Atlas");

  if (variant === "floating") {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={cn(
          "tf-focusable fixed right-6 bottom-24 z-40 inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-r from-brand-500 to-violet-500 px-4 text-[13px] font-bold text-white shadow-lg shadow-brand-500/30 transition-transform motion-reduce:transition-none hover:scale-[1.03]",
          className,
        )}
      >
        <Sparkles className="size-4" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "tf-focusable inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-violet-500 px-4 text-[13px] font-bold text-white shadow-sm shadow-brand-500/20 transition-all motion-reduce:transition-none hover:scale-[1.02] hover:shadow-md hover:shadow-brand-500/30",
        className,
      )}
    >
      <Sparkles className="size-4" />
      <span>{label}</span>
    </button>
  );
}
