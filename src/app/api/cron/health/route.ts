import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const log = createLogger('cron-health');

/**
 * Cron-compatible health endpoint.
 * Verifies DB connectivity directly in-process (avoids Host-header SSRF / self-HTTP loop)
 * and logs the result. Can be pinged by external monitoring services.
 *
 * Usage with cron:
 *   * / 5 * * * * curl -s https://tubeforge.co/api/cron/health > /dev/null
 */
export async function GET() {
  const start = Date.now();

  let healthStatus: string = 'degraded';
  let dbOk = false;

  try {
    await db.$queryRaw`SELECT 1 as ok`;
    dbOk = true;
    healthStatus = 'ok';
  } catch (err) {
    healthStatus = 'error';
    log.error('Health check failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const durationMs = Date.now() - start;

  log.info('Health check completed', { status: healthStatus, db: dbOk, durationMs });

  return NextResponse.json({
    checked: true,
    status: healthStatus,
    db: dbOk,
    durationMs,
    timestamp: new Date().toISOString(),
  }, {
    status: healthStatus === 'ok' ? 200 : 503,
  });
}
