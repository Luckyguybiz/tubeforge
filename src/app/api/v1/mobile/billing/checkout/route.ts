import { SALES_OPEN } from "@/lib/sales-availability";
/**
 * POST /api/v1/mobile/billing/checkout { plan, interval }: Stripe Checkout
 * link for buying on the website. Store purchases go through RevenueCat.
 * The Google Play build (X-Autopost-Distribution: play) gets 403 checkout_unavailable.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { AutopostError } from '@/lib/autopost/service';
import { createCheckout } from '@/lib/autopost/billing/stripe';
import { isPlayDistribution, playCheckoutRefusal } from '@/lib/autopost/billing/distribution';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CheckoutBody = z.object({ plan: z.enum(['SOLO', 'STUDIO']), interval: z.enum(['month', 'year']) }).strict();

export async function POST(req: Request) {
  if (!SALES_OPEN) return fail(403, 'checkout_unavailable', 'New purchases are paused');
  // Google Play Payments policy: the Play build never gets a website checkout link.
  if (isPlayDistribution(req)) return playCheckoutRefusal();
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const body = await readBody(req, CheckoutBody);
  if (!body.ok) return body.response;
  const limit = await rateLimit({ identifier: `autopost:checkout:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many attempts');
  try {
    return ok({ url: await createCheckout(auth.userId, body.data.plan, body.data.interval, 'app') });
  } catch (e) {
    if (e instanceof AutopostError) return fail(e.status, e.code, e.message, e.extra);
    throw e;
  }
}
