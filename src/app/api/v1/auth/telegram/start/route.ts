import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { allowedReturn } from '@/lib/autopost/social/security';
import { telegramStudioConfig } from '@/lib/autopost/social/telegram';
import { startTelegramAppConnection } from '@/lib/autopost/social/telegram-app-connect';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
const Input = z.object({ redirectUri: z.string().refine(allowedReturn), timezone: z.string().refine(isValidTimeZone).default('UTC') }).strict();

/** Same contract as the other networks: the app opens authorizationUrl in the system browser. */
export async function POST(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!telegramStudioConfig(auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  return ok(await startTelegramAppConnection({ userId: auth.userId, apiKeyId: auth.apiKeyId, returnTo: body.data.redirectUri, timezone: body.data.timezone }));
}
