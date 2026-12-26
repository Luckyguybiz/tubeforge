import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const log = createLogger('cron-cleanup');

/**
 * Periodic cleanup endpoint for stale data.
 *
 * Purges:
 *   - ProcessedEvent rows older than 90 days (Stripe idempotency keys)
 *   - AuditLog rows older than 365 days
 *   - WebhookDelivery rows older than 30 days (per-attempt activity log)
 *   - AtlasMessage rows older than 30 days and empty AtlasConversation rows older than 30 days
 *
 * Usage with cron (run daily at 3 AM):
 *   0 3 * * * curl -sH "Authorization: Bearer $CRON_SECRET" https://tubeforge.co/api/cron/cleanup > /dev/null
 */
export async function POST(request: Request) {
  // Verify cron secret to prevent unauthorized access
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const start = Date.now();
  const results: Record<string, number> = {};

  try {
    const nowMs = Date.now();
    const ninetyDaysAgo = new Date(nowMs - 90 * 24 * 60 * 60 * 1000);
    const oneYearAgo = new Date(nowMs - 365 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(nowMs - 30 * 24 * 60 * 60 * 1000);

    // Run independent table purges concurrently; AtlasConversation runs after
    // AtlasMessage so newly emptied conversation shells are pruned in the same pass.
    const [deletedEvents, auditLogs, webhookDeliveries, atlasMessages] = await Promise.all([
      db.processedEvent.deleteMany({
        where: { createdAt: { lt: ninetyDaysAgo } },
      }),
      db.auditLog
        .deleteMany({ where: { createdAt: { lt: oneYearAgo } } })
        .then((r) => r.count)
        .catch(() => 0),
      db.webhookDelivery
        .deleteMany({ where: { createdAt: { lt: thirtyDaysAgo } } })
        .then((r) => r.count)
        .catch(() => 0),
      db.atlasMessage
        .deleteMany({ where: { createdAt: { lt: thirtyDaysAgo } } })
        .then((r) => r.count)
        .catch(() => 0),
    ]);
    results.processedEvents = deletedEvents.count;
    results.auditLogs = auditLogs;
    results.webhookDeliveries = webhookDeliveries;
    results.atlasMessages = atlasMessages;

    // Purge empty AtlasConversation shells older than 30 days.
    try {
      const deletedAtlasConversations = await db.atlasConversation.deleteMany({
        where: {
          updatedAt: { lt: thirtyDaysAgo },
          messages: { none: {} },
        },
      });
      results.atlasConversations = deletedAtlasConversations.count;
    } catch {
      // AtlasConversation table may not exist yet (pre-migration deploys)
      results.atlasConversations = 0;
    }
  } catch (err) {
    log.error('Cleanup cron failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: 'Cleanup failed', durationMs: Date.now() - start },
      { status: 500 },
    );
  }

  const durationMs = Date.now() - start;
  log.info('Cleanup completed', { ...results, durationMs });

  return NextResponse.json({
    success: true,
    purged: results,
    durationMs,
    timestamp: new Date().toISOString(),
  });
}
