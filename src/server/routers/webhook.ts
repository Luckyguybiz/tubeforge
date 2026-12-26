import { z } from 'zod';
import { router, protectedProcedure } from '../trpc';
import { TRPCError } from '@trpc/server';
import { rateLimit } from '@/lib/rate-limit';
import { RATE_LIMIT_ERROR } from '@/lib/constants';
import { stripTags } from '@/lib/sanitize';
import { assertPublicUrl, isSafeExternalHttpsUrl } from '@/lib/ssrf';
import { randomBytes, createHmac } from 'crypto';
import { createLogger } from '@/lib/logger';
import { db } from '@/server/db';

const log = createLogger('webhook');

export const WEBHOOK_EVENTS = ['video.completed', 'project.created', 'job.queued', 'job.uploading', 'job.completed', 'job.failed', 'job.cancelled'] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Delivery timeout in milliseconds */
const DELIVERY_TIMEOUT_MS = 5_000;

/** Number of retries on delivery failure (total attempts = MAX_RETRIES + 1) */
const MAX_RETRIES = 2;

/** Exponential backoff schedule between retry attempts (ms).
 *  Indexed by attempt-just-completed: backoff[0] = wait before attempt 2.
 *  No backoff after the final attempt (we give up). */
const RETRY_BACKOFF_MS = [2_000, 5_000];

/** Mutation rate limit */
async function checkRate(userId: string) {
  const { success } = await rateLimit({ identifier: `webhook:${userId}`, limit: 10, window: 60 });
  if (!success) throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: RATE_LIMIT_ERROR });
}

/**
 * Sign a webhook payload with HMAC-SHA256.
 */
export function signPayload(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/**
 * Deliver a single webhook POST to one endpoint with retry logic.
 * Returns true on success, false on failure.
 */
async function deliverToEndpoint(
  endpointId: string,
  url: string,
  secret: string,
  event: string,
  body: string,
): Promise<boolean> {
  const signature = signPayload(secret, body);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-TubeForge-Event': event,
    'X-TubeForge-Signature': `sha256=${signature}`,
    'X-Forge-Signature': signature, // SDK-friendly alias
  };

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let statusCode: number | null = null;
    let responseBody: string | null = null;
    let errorMessage: string | null = null;
    let success = false;

    try {
      const safeTarget = await assertPublicUrl(url);
      const res = await fetch(safeTarget.toString(), {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      });
      statusCode = res.status;
      // Read first 2 KB of response body for debugging
      try {
        const txt = await res.text();
        responseBody = txt.slice(0, 2048);
      } catch {
        /* unreadable body */
      }
      success = res.ok;

      if (!success) {
        log.warn('Webhook delivery non-OK response', {
          url,
          event,
          status: res.status,
          attempt: attempt + 1,
        });
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : String(err);
      log.warn('Webhook delivery failed', {
        url,
        event,
        attempt: attempt + 1,
        error: errorMessage,
      });
    }

    // Persist the attempt for observability — fire-and-forget so the
    // caller never blocks on DB.
    db.webhookDelivery
      .create({
        data: {
          webhookId: endpointId,
          event,
          payload: body,
          signature,
          statusCode,
          responseBody,
          attempt: attempt + 1,
          success,
          errorMessage,
          deliveredAt: success ? new Date() : null,
        },
      })
      .catch((e) => log.error('Failed to log delivery', { error: e instanceof Error ? e.message : String(e) }));

    if (success) return true;

    // Exponential backoff before next retry — give a flaky endpoint time
    // to recover instead of hammering it with N+1 requests in <1s.
    // Skip backoff after the final attempt.
    if (attempt < MAX_RETRIES) {
      const delayMs = RETRY_BACKOFF_MS[attempt] ?? 5_000;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  return false;
}

/**
 * Deliver a webhook event to all active endpoints registered by a user for the given event type.
 *
 * Queries all active WebhookEndpoint records matching the user and event,
 * POSTs the payload to each URL with HMAC-SHA256 signature,
 * retries once on failure, and logs success/failure for each endpoint.
 *
 * Runs in the background (fire-and-forget) so it does not block the caller.
 */
export function deliverWebhooks(userId: string, event: WebhookEvent, payload: Record<string, unknown>): void {
  // Fire-and-forget — errors are logged but never thrown to the caller
  void deliverWebhooksAsync(userId, event, payload);
}

async function deliverWebhooksAsync(
  userId: string,
  event: WebhookEvent,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    const endpoints = await db.webhookEndpoint.findMany({
      where: {
        userId,
        active: true,
        events: { has: event },
      },
      select: { id: true, url: true, secret: true },
    });

    if (endpoints.length === 0) {
      return;
    }

    const body = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      data: payload,
    });

    const results = await Promise.allSettled(
      endpoints.map(async (ep) => {
        const ok = await deliverToEndpoint(ep.id, ep.url, ep.secret, event, body);
        if (ok) {
          log.info('Webhook delivered', { endpointId: ep.id, event, url: ep.url });
        } else {
          log.error('Webhook delivery failed after retries', { endpointId: ep.id, event, url: ep.url });
        }
        return { endpointId: ep.id, ok };
      }),
    );

    const succeeded = results.filter(
      (r) => r.status === 'fulfilled' && r.value.ok,
    ).length;
    log.info('Webhook delivery batch complete', {
      event,
      userId,
      total: endpoints.length,
      succeeded,
      failed: endpoints.length - succeeded,
    });
  } catch (err) {
    log.error('Webhook delivery query error', {
      event,
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export const webhookRouter = router({
  /** Register a new webhook endpoint. */
  register: protectedProcedure
    .input(z.object({
      url: z.string().url().max(2000),
      events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length),
    }))
    .mutation(async ({ ctx, input }) => {
      await checkRate(ctx.session.user.id);

      // Check plan - only STUDIO users get webhook access
      const user = await ctx.db.user.findUnique({
        where: { id: ctx.session.user.id },
        select: { plan: true },
      });
      if (user?.plan !== 'STUDIO') {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Webhooks are available on the Studio plan only.',
        });
      }

      // Validate URL (SSRF-safe public https:// only)
      const url = isSafeExternalHttpsUrl(input.url);
      if (!url) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid URL. Only public https:// URLs are allowed.' });
      }

      // Limit: max 10 webhooks per user
      const existingCount = await ctx.db.webhookEndpoint.count({
        where: { userId: ctx.session.user.id },
      });
      if (existingCount >= 10) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Maximum 10 webhooks allowed. Delete an existing webhook first.',
        });
      }

      const secret = `whsec_${randomBytes(24).toString('hex')}`;

      const entry = await ctx.db.webhookEndpoint.create({
        data: {
          userId: ctx.session.user.id,
          url: stripTags(url),
          events: input.events,
          secret,
          active: true,
        },
        select: {
          id: true,
          url: true,
          events: true,
          secret: true,
          active: true,
          createdAt: true,
        },
      });

      return {
        id: entry.id,
        url: entry.url,
        events: entry.events,
        /** Secret - shown only once at registration */
        secret: entry.secret,
        active: entry.active,
        createdAt: entry.createdAt,
      };
    }),

  /** List all webhooks for the current user. Secrets are NOT returned. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const webhooks = await ctx.db.webhookEndpoint.findMany({
      where: { userId: ctx.session.user.id },
      select: {
        id: true,
        url: true,
        events: true,
        active: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return webhooks;
  }),

  /** Delete a webhook by id. */
  delete: protectedProcedure
    .input(z.object({ id: z.string().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      await checkRate(ctx.session.user.id);

      const entry = await ctx.db.webhookEndpoint.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!entry) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Webhook not found.' });
      }

      await ctx.db.webhookEndpoint.delete({ where: { id: input.id } });
      return { success: true };
    }),

  /**
   * Test webhook — fires a dummy job.completed payload to the registered URL.
   * Lets users verify their endpoint receives + verifies HMAC signature
   * without having to create a real upload job first.
   */
  test: protectedProcedure
    .input(z.object({ id: z.string().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      await checkRate(ctx.session.user.id);

      const endpoint = await ctx.db.webhookEndpoint.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
        select: { id: true, url: true, secret: true, active: true },
      });
      if (!endpoint) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Webhook not found." });
      }
      if (!endpoint.active) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Webhook is inactive — re-activate it before testing.",
        });
      }

      // Deliver synthetic test payload strictly to this selected endpoint
      const testBody = JSON.stringify({
        event: "job.completed",
        timestamp: new Date().toISOString(),
        data: {
          jobId: "test-job-" + randomBytes(4).toString("hex"),
          youtubeVideoId: "dQw4w9WgXcQ",
          channelId: "UC_test_channel",
          title: "TubeForge webhook test",
          test: true,
        },
      });
      void deliverToEndpoint(endpoint.id, endpoint.url, endpoint.secret, "job.completed", testBody);
      return { sent: true };
    }),

  /**
   * Recent delivery log for one webhook endpoint. Returns up to 50 most-
   * recent attempts (success + failure). UI shows status code, latency,
   * truncated response body, and a per-row retry button for failures.
   */
  deliveries: protectedProcedure
    .input(z.object({ webhookId: z.string().min(1).max(100), limit: z.number().min(1).max(100).default(50) }))
    .query(async ({ ctx, input }) => {
      // Verify ownership
      const hook = await ctx.db.webhookEndpoint.findFirst({
        where: { id: input.webhookId, userId: ctx.session.user.id },
        select: { id: true, url: true, secret: false }, // never return secret
      });
      if (!hook) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Webhook not found.' });
      }
      const deliveries = await ctx.db.webhookDelivery.findMany({
        where: { webhookId: input.webhookId },
        orderBy: { createdAt: 'desc' },
        take: input.limit,
        select: {
          id: true,
          event: true,
          statusCode: true,
          responseBody: true,
          attempt: true,
          success: true,
          errorMessage: true,
          deliveredAt: true,
          createdAt: true,
        },
      });
      // Compute summary stats from the same window
      const total = deliveries.length;
      const succeeded = deliveries.filter((d) => d.success).length;
      const successRate = total > 0 ? Math.round((succeeded / total) * 1000) / 10 : null;
      return {
        webhookUrl: hook.url,
        deliveries,
        stats: {
          total,
          succeeded,
          failed: total - succeeded,
          successRate, // null when no deliveries, else 0–100 float
        },
      };
    }),

  /**
   * Re-attempt delivery of a previously failed event. Reuses the stored
   * payload byte-for-byte so the HMAC signature remains valid; creates a
   * new WebhookDelivery row recording this retry attempt.
   *
   * Idempotent — successful deliveries can also be re-sent (useful for
   * "I missed the event, replay it"). UI calls this only on failures
   * but the procedure accepts both.
   */
  retry: protectedProcedure
    .input(z.object({ deliveryId: z.string().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      await checkRate(ctx.session.user.id);

      const delivery = await ctx.db.webhookDelivery.findUnique({
        where: { id: input.deliveryId },
        select: {
          id: true,
          event: true,
          payload: true,
          webhook: {
            select: { id: true, userId: true, url: true, secret: true, active: true },
          },
        },
      });
      if (!delivery || delivery.webhook.userId !== ctx.session.user.id) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Delivery not found.' });
      }
      if (!delivery.webhook.active) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Webhook is inactive — re-activate it before retrying.',
        });
      }

      // Synchronous delivery so the UI can show the result inline.
      // (deliverToEndpoint writes a new WebhookDelivery row for this retry.)
      const ok = await deliverToEndpoint(
        delivery.webhook.id,
        delivery.webhook.url,
        delivery.webhook.secret,
        delivery.event,
        delivery.payload,
      );

      return { success: ok };
    }),
});
