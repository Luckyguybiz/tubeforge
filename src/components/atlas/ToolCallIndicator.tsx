"use client";

import { memo } from "react";
import { CheckCircle2, AlertCircle, Loader2, Wrench } from "lucide-react";
import { useLocaleStore } from "@/stores/useLocaleStore";
import { cn } from "@/lib/utils";
import type { AtlasToolCallState } from "@/lib/atlas/types";

function tx(t: (k: string) => string, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

const TOOL_LABELS: Record<string, { key: string; fallback: string }> = {
  get_jobs: { key: "atlas.tool.get_jobs", fallback: "Checking upload jobs" },
  get_job: { key: "atlas.tool.get_job", fallback: "Inspecting upload job" },
  get_channel: { key: "atlas.tool.get_channel", fallback: "Reading connected channels" },
  get_heatmap: { key: "atlas.tool.get_heatmap", fallback: "Analyzing schedule heatmap" },
  get_health_score: { key: "atlas.tool.get_health_score", fallback: "Computing delivery health" },
  get_webhooks_health: { key: "atlas.tool.get_webhooks_health", fallback: "Checking webhook deliveries" },
  search_user_video_titles: { key: "atlas.tool.search_user_video_titles", fallback: "Searching job titles" },
};

export const ToolCallIndicator = memo(function ToolCallIndicator({ toolCalls }: { toolCalls: AtlasToolCallState[] }) {
  const t = useLocaleStore((s) => s.t);
  if (!toolCalls || toolCalls.length === 0) return null;

  return (
    <div className="mb-2 flex flex-wrap gap-1.5" aria-label={tx(t, "atlas.toolsUsed", "Data checks")}>
      {toolCalls.map((tc) => {
        const meta = TOOL_LABELS[tc.name];
        const label = meta ? tx(t, meta.key, meta.fallback) : tc.name;
        return (
          <span
            key={tc.id}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
              tc.status === "running" &&
                "border-brand-500/30 bg-brand-500/10 text-brand-500",
              tc.status === "done" &&
                "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
              tc.status === "error" &&
                "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
            )}
          >
            {tc.status === "running" ? (
              <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
            ) : tc.status === "done" ? (
              <CheckCircle2 className="size-3" />
            ) : tc.status === "error" ? (
              <AlertCircle className="size-3" />
            ) : (
              <Wrench className="size-3" />
            )}
            <span>{label}</span>
            {typeof tc.durationMs === "number" && (
              <span className="font-mono text-[10px] opacity-75">
                {tc.durationMs}ms
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
});
