/**
 * GET /api/v1/mobile/stats?days=7|28|90: views, likes and comments of videos
 * the app published, by network, with the previous period for comparison.
 */
import { NextResponse } from 'next/server';
import { fail, ok, requireUser } from '@/lib/autopost/http';
import { buildStats } from '@/lib/autopost/stats';
import { allowedStatsDays } from '@/lib/autopost/billing/entitlement';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PERIODS = new Set([7, 28, 90]);

export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const days = Number(new URL(req.url).searchParams.get('days') ?? '28');
  if (!PERIODS.has(days)) return fail(400, 'invalid_period', 'days must be 7, 28 or 90');
  const limit = await rateLimit({ identifier: `autopost:stats:${auth.userId}`, limit: 30, window: 60 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many requests');
  return ok(await buildStats(auth.userId, await allowedStatsDays(auth.userId, days)));
}
