/** POST /api/v1/mobile/billing/portal: Stripe page to change or cancel a plan bought on the website. */
import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { fail, ok, requireUser } from '@/lib/autopost/http';
import { AutopostError } from '@/lib/autopost/service';
import { createPortal } from '@/lib/autopost/billing/stripe';
import { isPlayDistribution, playCheckoutRefusal } from '@/lib/autopost/billing/distribution';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  // Google Play Payments policy: the Play build never gets a Stripe portal link.
  if (isPlayDistribution(req)) return playCheckoutRefusal();
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const limit = await rateLimit({ identifier: `autopost:portal:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many attempts');
  try {
    return ok({ url: await createPortal(auth.userId, 'app') });
  } catch (e) {
    if (e instanceof AutopostError) return fail(e.status, e.code, e.message, e.extra);
    throw e;
  }
}
