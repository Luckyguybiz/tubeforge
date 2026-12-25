"use client";

import { Sparkles, Activity, AlertTriangle, Calendar, Webhook } from "lucide-react";
import { useLocaleStore } from "@/stores/useLocaleStore";

function tx(t: (k: string) => string, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

export interface SuggestedPromptsProps {
  onSelect: (prompt: string) => void;
  disabled?: boolean;
}

export function SuggestedPrompts({ onSelect, disabled }: SuggestedPromptsProps) {
  const t = useLocaleStore((s) => s.t);

  const prompts = [
    {
      id: "health",
      Icon: Activity,
      label: tx(t, "atlas.prompt.healthLabel", "Delivery health"),
      text: tx(
        t,
        "atlas.prompt.healthText",
        "Check my TubeForge delivery health score for the last 14 days and explain what hurts my score most.",
      ),
    },
    {
      id: "failures",
      Icon: AlertTriangle,
      label: tx(t, "atlas.prompt.failuresLabel", "Diagnose failed uploads"),
      text: tx(
        t,
        "atlas.prompt.failuresText",
        "Inspect my recent failed upload jobs and explain the root causes and how to fix them.",
      ),
    },
    {
      id: "cadence",
      Icon: Calendar,
      label: tx(t, "atlas.prompt.cadenceLabel", "Best posting windows"),
      text: tx(
        t,
        "atlas.prompt.cadenceText",
        "Analyze my upload heatmap over the last 30 days and recommend my most reliable scheduling slots.",
      ),
    },
    {
      id: "webhooks",
      Icon: Webhook,
      label: tx(t, "atlas.prompt.webhooksLabel", "Webhook diagnostics"),
      text: tx(
        t,
        "atlas.prompt.webhooksText",
        "Check my webhook delivery health and highlight any failing endpoints.",
      ),
    },
  ];

  return (
    <div className="flex flex-col items-center justify-center px-2 py-6 text-center">
      <div className="mb-3 flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-md shadow-brand-500/20">
        <Sparkles className="size-5" />
      </div>
      <h3 className="text-[15px] font-bold text-foreground">
        {tx(t, "atlas.welcomeTitle", "Ask Atlas about your publishing queue")}
      </h3>
      <p className="mt-1 max-w-xs text-[12px] text-muted-foreground">
        {tx(
          t,
          "atlas.welcomeSubtitle",
          "Atlas inspects your TubeForge upload jobs, connected channels, and webhook logs to diagnose issues and improve cadence.",
        )}
      </p>

      <div className="mt-5 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
        {prompts.map(({ id, Icon, label, text }) => (
          <button
            key={id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(text)}
            className="tf-focusable flex items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-left transition-colors motion-reduce:transition-none hover:border-brand-500/50 hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon className="mt-0.5 size-4 shrink-0 text-brand-500" />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-semibold text-foreground">{label}</div>
              <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                {text}
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
