/**
 * POST   /api/v1/mobile/push/tokens  register or refresh the Expo push token of this phone.
 * DELETE /api/v1/mobile/push/tokens  sign-out: this phone stops getting notifications.
 *
 * Body of both: { token: "ExponentPushToken[...]" }; POST also takes platform (ios | android),
 * locale (language of the app) and timezone (IANA). Answer: { ok: true }.
 */
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { clientIp, fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isExpoPushToken } from '@/lib/autopost/push/expo';
import { disablePushToken, registerPushToken } from '@/lib/autopost/push/service';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const Token = z.string().refine(isExpoPushToken, 'token must be an Expo push token');

const Register = z.object({
  token: Token,
  platform: z.enum(['ios', 'android']),
  locale: z.string().max(20).optional(),
  timezone: z.string().max(64).optional(),
});

const Remove = z.object({ token: Token });

/** Who is calling, without touching the database: the device key if the request carries one, else the address. */
function caller(req: Request): string {
  const key = req.headers.get('x-forge-key') ?? req.headers.get('authorization') ?? req.headers.get('x-api-key');
  return createHash('sha256').update(key ? `key:${key}` : `ip:${clientIp(req)}`).digest('hex').slice(0, 24);
}

export async function POST(req: Request) {
  // App versions before 1.3.3 can re-send the token in a tight loop after the notification prompt
  // (about a hundred requests a second from one phone). A phone needs this call once per launch at
  // most, so the limit sits before auth and the database.
  const limit = await rateLimit({ identifier: `autopost:push-token:${caller(req)}`, limit: 6, window: 60 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many requests');
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const body = await readBody(req, Register);
  if (!body.ok) return body.response;
  try {
    await registerPushToken(auth.userId, auth.apiKeyId ?? null, body.data);
  } catch {
    return fail(500, 'push_register_failed', 'Could not save the push token');
  }
  return ok({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const body = await readBody(req, Remove);
  if (!body.ok) return body.response;
  const disabled = await disablePushToken(auth.userId, body.data.token);
  return ok({ ok: true, disabled });
}
