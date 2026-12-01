import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateApiRequest } from '@/lib/api-auth';
import { db } from '@/server/db';
import { isValidTimeZone } from '@/lib/autopost/time';
import { authorizationUrl, connectCallbackUrl, isAllowedRedirect, signState } from '@/lib/autopost/youtube-connect';
import { CodeChallenge, unboundConnectMode, updateRequired } from '@/lib/autopost/connect-binding';

export const dynamic = 'force-dynamic';

const InputSchema = z.object({
  /** Org end-user to link the channel to. Omit to link it to the key holder. */
  externalUserId: z.string().min(1).max(100).optional(),
  displayName: z.string().max(200).optional(),
  redirectUri: z
    .string()
    .max(2048)
    .refine(isAllowedRedirect, 'redirectUri must be autopost://channels or https://tubeforge.co/autopost'),
  /** IANA time zone for the channel slots (autopost app). */
  timezone: z.string().max(64).refine(isValidTimeZone, 'Unknown time zone').optional(),
  /** Pre-fills the Google account picker. */
  loginHint: z.string().email().max(254).optional(),
  /** Binds the connection to this app: base64url SHA-256 of its code verifier (connect-binding.ts). */
  codeChallenge: CodeChallenge.optional(),
});

/**
 * POST /api/v1/auth/youtube/start
 *
 * Returns a Google authorization URL. After consent Google redirects to the
 * registered callback. With codeChallenge it redirects to redirectUri with
 * ?status=confirm&connection=…, and POST /api/v1/auth/connect/finish with the
 * code verifier links the channel (to the ExternalUser when externalUserId was
 * given, otherwise to the API key holder). Without codeChallenge (apps up to
 * 1.2.6) the sign-in browser asks the person to confirm first, then redirects
 * with ?status=ok&channelId=… or ?status=error&reason=…
 * redirectUri is one of the fixed return addresses (autopost://channels,
 * https://tubeforge.co/autopost).
 *
 * State: HMAC-signed payload (src/lib/autopost/youtube-connect.ts), 1 hour.
 * Auth: X-Forge-Key
 */
export async function POST(req: Request) {
  const auth = await authenticateApiRequest(req);
  if (auth instanceof NextResponse) return auth;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: { code: 'invalid_json', message: 'Body must be JSON' } }, { status: 400 });
  }
  const parsed = InputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'invalid_input', message: 'Validation failed', details: parsed.error.issues } },
      { status: 400 },
    );
  }
  const { externalUserId, displayName, redirectUri, timezone, loginHint, codeChallenge } = parsed.data;
  if (!codeChallenge && unboundConnectMode() === 'off') return updateRequired();

  if (externalUserId) {
    // Ensure ExternalUser stub exists (will be linked on callback)
    await db.externalUser.upsert({
      where: { apiKeyId_externalUserId: { apiKeyId: auth.apiKeyId, externalUserId } },
      create: { apiKeyId: auth.apiKeyId, externalUserId, displayName: displayName ?? null },
      update: { ...(displayName !== undefined ? { displayName } : {}) },
    });
  }

  const callbackUrl = connectCallbackUrl();
  const grantMode = !externalUserId && new URL(redirectUri).protocol === 'autopost:' ? 'channel-only' : 'incremental';
  const state = signState({
    k: auth.apiKeyId,
    e: externalUserId ?? null,
    r: redirectUri,
    cb: callbackUrl,
    tz: timezone ?? null,
    ...(codeChallenge ? { c: codeChallenge } : {}),
  });

  return NextResponse.json(
    {
      authorizationUrl: authorizationUrl(state, callbackUrl, loginHint, grantMode),
      callbackUrl,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
