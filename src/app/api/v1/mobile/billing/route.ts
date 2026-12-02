/**
 * GET /api/v1/mobile/billing: plan, limits, usage and prices of the signed-in person.
 * The Google Play build (X-Autopost-Distribution: play) always gets webCheckout: false.
 */
import { NextResponse } from 'next/server';
import { ok, requireUser } from '@/lib/autopost/http';
import { billingState } from '@/lib/autopost/billing/present';
import { isPlayDistribution, playCheckoutRefusal } from '@/lib/autopost/billing/distribution';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return ok(await billingState(auth.userId, undefined, { play: isPlayDistribution(req) }));
}
