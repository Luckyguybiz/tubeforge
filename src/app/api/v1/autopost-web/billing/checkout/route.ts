import { SALES_OPEN } from "@/lib/sales-availability";
/**
 * POST /api/v1/autopost-web/billing/checkout { plan, period }: Stripe Checkout
 * link for the studio. Stripe sends the person back to the Plans view.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { AutopostError } from '@/lib/autopost/service';
import { createCheckout } from '@/lib/autopost/billing/stripe';
import { isPlayDistribution, playCheckoutRefusal } from '@/lib/autopost/billing/distribution';
import type { PaidPlan } from '@/lib/autopost/billing/plans';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CheckoutBody = z.object({ plan: z.enum(['solo', 'studio']), period: z.enum(['month', 'year']) }).strict();

export async function POST(req: Request) {
  if (!SALES_OPEN) return fail(403, 'checkout_unavailable', 'New purchases are paused');
  // Google Play Payments policy: no website checkout for the Play build.
  if (isPlayDistribution(req)) return playCheckoutRefusal();
  // Same-origin check and browser session; a foreign page cannot start a purchase.
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, CheckoutBody);
  if (!body.ok) return body.response;
  const limit = await rateLimit({ identifier: `autopost:web-billing:${user.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many attempts');
  try {
    const plan = body.data.plan.toUpperCase() as PaidPlan;
    return ok({ url: await createCheckout(user.userId, plan, body.data.period, 'web') });
  } catch (e) {
    if (e instanceof AutopostError) return fail(e.status, e.code, e.message, e.extra);
    throw e;
  }
}
