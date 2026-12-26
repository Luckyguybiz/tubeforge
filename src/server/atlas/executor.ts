/**
 * Atlas — tool execution dispatch.
 *
 * Maps the 7 tool names defined for Claude to actual data fetches via
 * the project's existing TRPC caller. By going through `createCaller`
 * rather than HTTP, we:
 *   - Reuse the same `protectedProcedure` guard that every other API
 *     route uses (defence-in-depth — even if the model hallucinates
 *     `userId` in args, the executor ignores it and reads from
 *     `ctx.session.user.id`).
 *   - Avoid network round-trips inside the tool loop (latency).
 *   - Get full TS types end-to-end.
 *
 * Errors:
 *   - `ToolError` thrown for expected problems (window too wide, no
 *     data) → caller wraps into `tool_result.is_error: true` so
 *     Claude self-recovers.
 *   - Anything else bubbles up → SSE `error` event.
 */

import type { Session } from 'next-auth';
import { db } from '@/server/db';
import { appRouter } from '@/server/routers/_app';
import { ToolError } from './tool-error';
import {
  computeHealthScore,
  aggregateHeatmap,
  isoDaysAgo,
} from './health-score';

export interface AtlasExecContext {
  userId: string;
  session: Session;
}

const MAX_HEATMAP_WINDOW_DAYS = 90;
const VALID_JOB_STATUSES = new Set(['QUEUED', 'UPLOADING', 'COMPLETED', 'FAILED', 'CANCELLED']);

/**
 * Dispatch a tool call by name. Throws `ToolError` on expected
 * failures; anything else bubbles to the API route which terminates
 * the stream.
 */
export async function executeAtlasTool(
  name: string,
  rawArgs: unknown,
  ctx: AtlasExecContext,
): Promise<unknown> {
  const args = (rawArgs ?? {}) as Record<string, unknown>;
  const caller = appRouter.createCaller({ db, session: ctx.session });

  switch (name) {
    case 'get_jobs': {
      const rawStatus = typeof args.status === 'string' ? args.status.trim().toUpperCase() : undefined;
      if (rawStatus && !VALID_JOB_STATUSES.has(rawStatus)) {
        throw new ToolError(
          `Invalid \`status\` "${rawStatus}". Must be one of: QUEUED, UPLOADING, COMPLETED, FAILED, CANCELLED.`,
        );
      }
      const status = rawStatus || undefined;
      const channelId = typeof args.channelId === 'string' ? args.channelId : undefined;
      const limit = clampInt(args.limit, 1, 50, 20);
      const cursor = typeof args.cursor === 'string' ? args.cursor : undefined;
      return await caller.uploadJobs.list({
        status: status as never,
        channelId,
        limit,
        cursor,
      });
    }

    case 'get_job': {
      const jobId = expectString(args.jobId, 'jobId');
      try {
        return await caller.uploadJobs.get({ jobId });
      } catch (e) {
        // If the user passed a bad ID, surface as ToolError so Claude
        // explains it gracefully.
        if (e && typeof e === 'object' && 'code' in e && (e as { code: string }).code === 'NOT_FOUND') {
          throw new ToolError(`Job ${jobId} not found or doesn't belong to this user.`);
        }
        throw e;
      }
    }

    case 'get_channel': {
      const channels = await db.channel.findMany({
        where: { userId: ctx.userId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          thumbnail: true,
          platform: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      return { channels };
    }

    case 'get_heatmap': {
      const from = expectIsoDate(args.from, 'from');
      const to = expectIsoDate(args.to, 'to');
      if (new Date(from).getTime() > new Date(to).getTime()) {
        throw new ToolError('`from` must be <= `to`.');
      }
      const days =
        (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000;
      if (days > MAX_HEATMAP_WINDOW_DAYS) {
        throw new ToolError(
          `Date range exceeds ${MAX_HEATMAP_WINDOW_DAYS} days. Narrow the window.`,
        );
      }
      const channelId = typeof args.channelId === 'string' ? args.channelId : undefined;
      const result = await caller.uploadJobs.byMonth({
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
        channelId,
      });
      return { range: { from, to }, days: aggregateHeatmap(result.items) };
    }

    case 'get_health_score': {
      const channelId = typeof args.channelId === 'string' ? args.channelId : undefined;
      const from = isoDaysAgo(14);
      const to = isoDaysAgo(0);
      const result = await caller.uploadJobs.byMonth({ from, to, channelId });
      return computeHealthScore(result.items);
    }

    case 'get_webhooks_health': {
      const limit = clampInt(args.limit, 1, 50, 10);
      const webhookId = typeof args.webhookId === 'string' ? args.webhookId : undefined;
      if (webhookId) {
        try {
          return await caller.webhook.deliveries({ webhookId, limit });
        } catch (e) {
          if (e && typeof e === 'object' && 'code' in e && (e as { code: string }).code === 'NOT_FOUND') {
            throw new ToolError(`Webhook ${webhookId} not found or doesn't belong to this user.`);
          }
          throw e;
        }
      }
      // Aggregate path: fetch user's webhooks + top-5 recent deliveries per webhook
      // in 2 total queries (eliminates 2N+1 webhookEndpoint + webhookDelivery fan-out).
      const hooks = await db.webhookEndpoint.findMany({
        where: { userId: ctx.userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, url: true, active: true },
      });
      if (hooks.length === 0) {
        return { webhooks: [], note: 'No webhooks registered.' };
      }
      const hookIds = hooks.map((h) => h.id);
      const statsRows = await db.$queryRaw<
        Array<{ webhookId: string; total: bigint; succeeded: bigint }>
      >`
        SELECT "webhookId",
               COUNT(*)::bigint AS total,
               COUNT(*) FILTER (WHERE success = true)::bigint AS succeeded
        FROM (
          SELECT "webhookId", success,
                 ROW_NUMBER() OVER (PARTITION BY "webhookId" ORDER BY "createdAt" DESC) AS rn
          FROM "WebhookDelivery"
          WHERE "webhookId" = ANY(${hookIds}::text[])
        ) ranked
        WHERE rn <= 5
        GROUP BY "webhookId"
      `;
      const statsByHook = new Map(
        statsRows.map((r) => [
          r.webhookId,
          { total: Number(r.total), succeeded: Number(r.succeeded) },
        ]),
      );
      const summaries = hooks.map((h) => {
        const st = statsByHook.get(h.id);
        const total = st?.total ?? 0;
        const succeeded = st?.succeeded ?? 0;
        const successRate =
          total > 0 ? Math.round((succeeded / total) * 1000) / 10 : null;
        return {
          id: h.id,
          url: h.url,
          active: h.active,
          successRate,
          recentFailures: total - succeeded,
        };
      });
      return { webhooks: summaries };
    }

    case 'search_user_video_titles': {
      const query = expectString(args.query, 'query').slice(0, 120);
      const limit = clampInt(args.limit, 1, 20, 10);
      const rows = await db.uploadJob.findMany({
        where: {
          userId: ctx.userId,
          title: { contains: query, mode: 'insensitive' },
        },
        select: { id: true, title: true, status: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return { matches: rows };
    }

    default:
      throw new ToolError(`Unknown tool: ${name}`);
  }
}

/* ── tiny validators (Zod runs at the SDK boundary, these are
   belt-and-suspenders) ──────────────────────────────────────── */

function expectString(v: unknown, field: string): string {
  if (typeof v !== 'string' || v.trim().length === 0) {
    throw new ToolError(`Missing or invalid \`${field}\` parameter.`);
  }
  return v;
}

function expectIsoDate(v: unknown, field: string): string {
  if (typeof v !== 'string') {
    throw new ToolError(`\`${field}\` must be a YYYY-MM-DD string.`);
  }
  const datePrefix = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(v);
  if (!datePrefix) {
    throw new ToolError(`\`${field}\` must be a valid YYYY-MM-DD or ISO-8601 date string.`);
  }
  const year = Number(datePrefix[1]);
  const month = Number(datePrefix[2]);
  const day = Number(datePrefix[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    throw new ToolError(`\`${field}\` is not a valid calendar date.`);
  }
  if (v.includes('T') && Number.isNaN(Date.parse(v))) {
    throw new ToolError(`\`${field}\` is not a valid ISO-8601 timestamp.`);
  }
  return v;
}

function clampInt(v: unknown, min: number, max: number, def: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : def;
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.floor(n)));
}
