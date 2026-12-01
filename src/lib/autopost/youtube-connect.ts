/**
 * Connecting a YouTube channel to an API key holder (or to an external user
 * of an integrating org) through Google OAuth.
 *
 * Google only accepts redirect URIs registered for the OAuth client. The one
 * registered for TubeForge is the NextAuth callback
 * (https://tubeforge.co/api/auth/callback/google), so by default the connect
 * flow returns there too: the NextAuth route hands requests whose `state`
 * starts with STATE_PREFIX to handleConnectCallback() and leaves every other
 * request to NextAuth untouched. YOUTUBE_CONNECT_CALLBACK_URL switches to a
 * dedicated URI once it is registered in Google Cloud.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { assertPlanRoom } from './billing/entitlement';
import { env } from '@/lib/env';
import { API_ENDPOINTS } from '@/lib/constants';
import { createLogger } from '@/lib/logger';
import { afterReconnect, ensureSettings } from './service';
import { consumeStudioState, isStudioState } from './studio-connection';
import { allowedReturn } from './social/security';
import { bound, confirmPage, parkConnection, redirectTo, unboundConnectMode, type ParkedConnection } from './connect-binding';

const log = createLogger('youtube-connect');

export const STATE_PREFIX = 'tfy1.';
const STATE_TTL_SEC = 3600;
const UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
const READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export interface ConnectState {
  /** ApiKey.id that started the flow. */
  k: string;
  /** ExternalUser.externalUserId, or null to link the channel to the key holder. */
  e: string | null;
  /** Where to send the person afterwards. */
  r: string;
  /** Callback URL used in the authorization request (must match on exchange). */
  cb: string;
  /** Time zone for the channel slots. */
  tz: string | null;
  /** Bound start: base64url SHA-256 of the app's code verifier (connect-binding.ts). */
  c?: string;
  n: string;
  iat: number;
}

function origin(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co').replace(/\/$/, '');
}

export function connectCallbackUrl(): string {
  return process.env.YOUTUBE_CONNECT_CALLBACK_URL || `${origin()}/api/auth/callback/google`;
}

function stateSecret(): string {
  return process.env.CRON_SECRET || env.AUTH_SECRET;
}

/** The same fixed return addresses as the other networks: the phone app and the Auto Post site. */
export function isAllowedRedirect(raw: string): boolean {
  return allowedReturn(raw);
}

export function signState(payload: Omit<ConnectState, 'n' | 'iat'>, now = Date.now()): string {
  const body: ConnectState = { ...payload, n: randomBytes(12).toString('hex'), iat: Math.floor(now / 1000) };
  const b64 = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = createHmac('sha256', stateSecret()).update(STATE_PREFIX + b64).digest('base64url');
  return `${STATE_PREFIX}${b64}.${sig}`;
}

export function verifyState(state: string | null, now = Date.now()): ConnectState | 'expired' | null {
  if (!state || !state.startsWith(STATE_PREFIX)) return null;
  const rest = state.slice(STATE_PREFIX.length);
  const dot = rest.lastIndexOf('.');
  if (dot <= 0) return null;
  const b64 = rest.slice(0, dot);
  const sig = rest.slice(dot + 1);
  const expected = createHmac('sha256', stateSecret()).update(STATE_PREFIX + b64).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let parsed: ConnectState;
  try {
    parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as ConnectState;
  } catch {
    return null;
  }
  if (typeof parsed.k !== 'string' || typeof parsed.r !== 'string' || typeof parsed.cb !== 'string') return null;
  if (now / 1000 - parsed.iat > STATE_TTL_SEC) return 'expired';
  return parsed;
}

export function authorizationUrl(state: string, callbackUrl: string, loginHint?: string | null, mode: 'incremental' | 'channel-only' = 'incremental'): string {
  const oauth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  oauth.searchParams.set('client_id', env.AUTH_GOOGLE_ID);
  oauth.searchParams.set('redirect_uri', callbackUrl);
  oauth.searchParams.set('response_type', 'code');
  oauth.searchParams.set('scope', ['openid', 'email', 'profile', READONLY_SCOPE, UPLOAD_SCOPE].join(' '));
  oauth.searchParams.set('access_type', 'offline');
  // select_account lets people with several Google accounts pick the one
  // that owns the channel; consent guarantees a refresh token.
  oauth.searchParams.set('prompt', 'consent select_account');
  // The scheduler requests its listed scopes only. Other API clients retain incremental consent.
  if (mode === 'incremental') oauth.searchParams.set('include_granted_scopes', 'true');
  oauth.searchParams.set('state', state);
  if (loginHint) oauth.searchParams.set('login_hint', loginHint);
  return oauth.toString();
}

const back = redirectTo;
type Outcome = Record<string, string> & { status: 'ok' | 'error' };
/** What linking needs from either state: the API key flow or the studio. */
interface LinkState { k: string | null; e: string | null; cb: string; tz: string | null }

/** Revokes a Google token. Never throws: the account is cleaned up either way. */
export async function revokeGoogleToken(token: string | null | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(10_000),
    });
    // 400 invalid_token means it was already revoked or expired.
    return res.ok || res.status === 400;
  } catch {
    return false;
  }
}

/**
 * Google came back. Exchanges the code, finds the channel and links it.
 * Every outcome after the state check returns to the caller's redirect URI
 * with status=ok|error and a reason code, so a phone never lands on a bare
 * error page.
 */
async function resolveConnectState(raw: string | null) {
  if (isStudioState(raw, 'youtube')) {
    const studio = await consumeStudioState(raw, 'youtube');
    if (studio instanceof NextResponse) return studio;
    return { k: null, e: null, r: studio.returnTo, cb: connectCallbackUrl(), tz: studio.timezone, c: undefined, userId: studio.userId };
  }
  const verified = verifyState(raw);
  if (verified === null) return new NextResponse('Invalid state', { status: 400 });
  if (verified === 'expired') return new NextResponse('This link has expired. Start connecting the channel again.', { status: 400 });
  // States signed before the return list was fixed may still name another address.
  if (!allowedReturn(verified.r)) return new NextResponse('Invalid state', { status: 400 });
  return { ...verified, userId: null };
}

export async function handleConnectCallback(req: Request): Promise<NextResponse> {
  const url = new URL(req.url);
  const st = await resolveConnectState(url.searchParams.get('state'));
  if (st instanceof NextResponse) return st;
  const fail = (reason: string) => back(st.r, { status: 'error', reason });

  const oauthError = url.searchParams.get('error');
  if (oauthError) return fail(oauthError === 'access_denied' ? 'cancelled' : 'google_error');
  const code = url.searchParams.get('code');
  if (!code) return fail('google_error');

  const key = st.k ? await db.apiKey.findFirst({ where: { id: st.k, revokedAt: null }, select: { userId: true } }) : null;
  const ownerId = st.userId ?? key?.userId;
  if (!ownerId) return fail('signed_out');

  // Studio states are checked against the signed-in browser session. A key flow waits for its initiator (connect-binding.ts).
  if (st.k && !(st.c === undefined && unboundConnectMode() === 'allow')) {
    const parked: ParkedConnection = { flow: 'youtube', platform: 'youtube', userId: ownerId, apiKeyId: st.k, returnTo: st.r,
      challenge: st.c, code, iss: null, state: { k: st.k, e: st.e, r: st.r, cb: st.cb, tz: st.tz, c: st.c } };
    const id = await parkConnection(parked);
    return st.c ? bound(st.r, id) : confirmPage(req, parked, id);
  }
  return back(st.r, await linkYouTube(st, ownerId, code));
}

const ParkedYouTube = z.object({ k: z.string().min(1), e: z.string().nullable(), r: z.string().refine(allowedReturn), cb: z.string().min(1),
  tz: z.string().nullable(), c: z.string().optional() });

/** Finishes a parked phone connection once its initiator is confirmed. */
export async function resumeYouTubeConnection(parked: ParkedConnection): Promise<Outcome> {
  const st = ParkedYouTube.safeParse(parked.state);
  if (!st.success || st.data.k !== parked.apiKeyId || st.data.r !== parked.returnTo) return { status: 'error', reason: 'expired' };
  const key = await db.apiKey.findFirst({ where: { id: st.data.k, userId: parked.userId, revokedAt: null }, select: { userId: true } });
  if (!key) return { status: 'error', reason: 'signed_out' };
  return linkYouTube(st.data, parked.userId, parked.code);
}

async function linkYouTube(st: LinkState, ownerId: string, code: string): Promise<Outcome> {
  const fail = (reason: string): Outcome => ({ status: 'error', reason });
  const tokenRes = await fetch(API_ENDPOINTS.GOOGLE_OAUTH_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.AUTH_GOOGLE_ID,
      client_secret: env.AUTH_GOOGLE_SECRET,
      redirect_uri: st.cb,
      grant_type: 'authorization_code',
    }),
  }).catch(() => null);
  if (!tokenRes || !tokenRes.ok) {
    log.error('Token exchange failed', { status: tokenRes?.status ?? 0 });
    return fail('google_error');
  }
  const token = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
    id_token?: string;
    token_type?: string;
  };

  const granted = new Set((token.scope ?? '').split(/\s+/));
  if (!granted.has(UPLOAD_SCOPE)) {
    // Discard unused credentials. Revoking a combined Google grant can disconnect other channels.
    return fail('scope_missing');
  }

  const channelsRes = await fetch(`${API_ENDPOINTS.YOUTUBE_CHANNELS}?part=snippet,statistics&mine=true`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  }).catch(() => null);
  if (!channelsRes?.ok) {
    if (channelsRes?.status === 403 && !granted.has(READONLY_SCOPE)) {
      const body = await channelsRes.json().catch(() => null);
      const reasons = [body?.error?.errors, body?.error?.details];
      if (reasons.some(group => Array.isArray(group) && group.some(item =>
        item?.reason === 'insufficientPermissions' || item?.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'))) {
        return fail('read_scope_missing');
      }
    }
    return fail('google_error');
  }
  const data = (await channelsRes.json()) as {
    items?: Array<{
      id: string;
      snippet: { title: string; thumbnails?: { default?: { url?: string }; medium?: { url?: string } } };
      statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
    }>;
  };
  const yt = data.items?.[0];
  if (!yt) {
    return fail('no_channel');
  }

  // A channel belongs to one TubeForge account. Proof of Google access does
  // not silently move it away from somebody else.
  const issue = await db.$transaction(async tx => {
    const [existingChannel, existingAccount] = await Promise.all([
      tx.channel.findUnique({ where: { id: yt.id }, select: { userId: true } }),
      tx.account.findUnique({
        where: { provider_providerAccountId: { provider: 'google', providerAccountId: yt.id } },
        select: { userId: true, refresh_token: true },
      }),
    ]);
    if ((existingChannel && existingChannel.userId !== ownerId) || (existingAccount && existingAccount.userId !== ownerId)) {
      log.warn('Channel already linked to another account', { channelId: yt.id });
      return 'channel_taken';
    }
    if (!existingChannel) {
      try { await assertPlanRoom(ownerId, 'channels', 1, tx); }
      catch { return 'plan_limit'; }
    }
    const refresh = token.refresh_token ?? existingAccount?.refresh_token ?? null;
    if (!refresh) return 'no_refresh_token';

    const expiresAt = Math.floor(Date.now() / 1000) + (token.expires_in || 3600);
    const account = await tx.account.upsert({
      where: { provider_providerAccountId: { provider: 'google', providerAccountId: yt.id } },
      create: {
        userId: ownerId,
        provider: 'google',
        providerAccountId: yt.id,
        type: 'oauth',
        access_token: token.access_token,
        refresh_token: refresh,
        expires_at: expiresAt,
        scope: token.scope,
        id_token: token.id_token,
        token_type: token.token_type ?? 'Bearer',
      },
      update: {
        access_token: token.access_token,
        refresh_token: refresh,
        expires_at: expiresAt,
        scope: token.scope,
      },
    });

    const thumb = yt.snippet.thumbnails?.medium?.url ?? yt.snippet.thumbnails?.default?.url ?? null;
    const subs = yt.statistics?.hiddenSubscriberCount ? 0 : Number.parseInt(yt.statistics?.subscriberCount ?? '0', 10) || 0;
    await tx.channel.upsert({
      where: { id: yt.id },
      create: { id: yt.id, title: yt.snippet.title, thumbnail: thumb, subscribers: subs, userId: ownerId },
      update: { title: yt.snippet.title, thumbnail: thumb, subscribers: subs },
    });

    if (st.e && st.k) {
      await tx.externalUser.update({
        where: { apiKeyId_externalUserId: { apiKeyId: st.k, externalUserId: st.e } },
        data: { oauthAccountId: account.id, channelId: yt.id },
      });
    }

    return null;
  }, { isolationLevel: 'Serializable' }).catch((error: unknown) => {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    if (code === 'P2034' || code === 'P2002') return 'connection_conflict';
    log.error('Could not persist channel connection');
    return 'google_error';
  });
  if (issue) return fail(issue);
  await ensureSettings(yt.id, st.tz);
  await afterReconnect(yt.id).catch((e) => log.warn('afterReconnect failed', { error: String(e) }));

  await db.auditLog
    .create({
      data: {
        userId: ownerId,
        action: 'youtube.channel.connect',
        target: yt.id,
        metadata: st.k ? { via: st.e ? 'external_user' : 'api_key', apiKeyId: st.k } : { via: 'studio' },
      },
    })
    .catch(() => undefined);

  const params: Outcome = { status: 'ok', channelId: yt.id };
  if (st.e) params.externalUserId = st.e;
  return params;
}
