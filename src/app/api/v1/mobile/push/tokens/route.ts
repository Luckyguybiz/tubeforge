/**
 * POST   /api/v1/mobile/push/tokens  register or refresh the Expo push token of this phone.
 * DELETE /api/v1/mobile/push/tokens  sign-out: this phone stops getting notifications.
 *
 * Body of both: { token: "ExponentPushToken[...]" }; POST also takes platform (ios | android),
 * locale (language of the app) and timezone (IANA). Answer: { ok: true }.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isExpoPushToken } from '@/lib/autopost/push/expo';
import { disablePushToken, registerPushToken } from '@/lib/autopost/push/service';

export const dynamic = 'force-dynamic';

const Token = z.string().refine(isExpoPushToken, 'token must be an Expo push token');

const Register = z.object({
  token: Token,
  platform: z.enum(['ios', 'android']),
  locale: z.string().max(20).optional(),
  timezone: z.string().max(64).optional(),
});

const Remove = z.object({ token: Token });

export async function POST(req: Request) {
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
