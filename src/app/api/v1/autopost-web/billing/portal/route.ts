/**
 * POST /api/v1/autopost-web/billing/portal: Stripe page to change or cancel a
 * plan bought on the website. Store purchases are managed in the store.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { AutopostError } from '@/lib/autopost/service';
import { createPortal } from '@/lib/autopost/billing/stripe';
import { isPlayDistribution, playCheckoutRefusal } from '@/lib/autopost/billing/distribution';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PortalBody = z.object({}).strict();

export async function POST(req: Request) {
  if (isPlayDistribution(req)) return playCheckoutRefusal();
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, PortalBody);
  if (!body.ok) return body.response;
  const limit = await rateLimit({ identifier: `autopost:web-billing:${user.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many attempts');
  try {
    return ok({ url: await createPortal(user.userId, 'web') });
  } catch (e) {
    if (e instanceof AutopostError) return fail(e.status, e.code, e.message, e.extra);
    throw e;
  }
}
