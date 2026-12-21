import { SALES_OPEN } from "@/lib/sales-availability";
/**
 * Studio billing. GET: plan, limits and prices.
 * POST { action: 'checkout', plan, interval } or { action: 'portal' }: Stripe link.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { AutopostError } from '@/lib/autopost/service';
import { billingState } from '@/lib/autopost/billing/present';
import { createCheckout, createPortal } from '@/lib/autopost/billing/stripe';
import { isPlayDistribution, playCheckoutRefusal } from '@/lib/autopost/billing/distribution';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('checkout'), plan: z.enum(['SOLO', 'STUDIO']), interval: z.enum(['month', 'year']) }).strict(),
  z.object({ action: z.literal('portal') }).strict(),
]);

export async function GET(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  return ok(await billingState(user.userId, undefined, { play: isPlayDistribution(req) }));
}

export async function POST(req: Request) {
  // Both actions make a Stripe link: none for the Google Play build.
  if (isPlayDistribution(req)) return playCheckoutRefusal();
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, Body);
  if (!body.ok) return body.response;
  const limit = await rateLimit({ identifier: `autopost:web-billing:${user.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many attempts');
  try {
    if (!SALES_OPEN && body.data.action === 'checkout') return fail(403, 'checkout_unavailable', 'New purchases are paused');
    const url = body.data.action === 'checkout'
      ? await createCheckout(user.userId, body.data.plan, body.data.interval, 'web')
      : await createPortal(user.userId, 'web');
    return ok({ url });
  } catch (e) {
    if (e instanceof AutopostError) return fail(e.status, e.code, e.message, e.extra);
    throw e;
  }
}
