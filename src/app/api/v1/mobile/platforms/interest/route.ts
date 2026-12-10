/**
 * «Tell me when it opens» for a network that is still closed.
 *
 * POST { platform } saves the request and is safe to repeat. GET lists the networks this account
 * still waits for. The notification itself goes out with the phone notifications once the network opens.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { saveInterest, waitingNetworks } from '@/lib/autopost/platform-interest';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const Body = z.object({ platform: z.string().min(1).max(40) });

export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return ok({ platforms: await waitingNetworks(auth.userId) });
}

export async function POST(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const limit = await rateLimit({ identifier: `autopost:platform-interest:${auth.userId}`, limit: 30, window: 60 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many requests');
  const body = await readBody(req, Body);
  if (!body.ok) return body.response;
  const platform = body.data.platform.trim().toLowerCase();
  const result = await saveInterest(auth.userId, platform);
  if (result === 'unknown') return fail(400, 'invalid_input', 'Unknown network');
  if (result === 'already_open') return fail(409, 'already_open', 'This network is already open');
  return ok({ platform, saved: true });
}
