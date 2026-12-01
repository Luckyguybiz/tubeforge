/**
 * POST /api/v1/mobile/billing/checkout { plan, interval }: Stripe Checkout
 * link for buying on the website. Store purchases go through RevenueCat.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { AutopostError } from '@/lib/autopost/service';
import { createCheckout } from '@/lib/autopost/billing/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CheckoutBody = z.object({ plan: z.enum(['SOLO', 'STUDIO']), interval: z.enum(['month', 'year']) }).strict();

export async function POST(req: Request) {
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
