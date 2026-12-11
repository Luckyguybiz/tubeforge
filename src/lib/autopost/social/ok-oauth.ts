/**
 * OK (Odnoklassniki) server OAuth, see https://id.vk.ru/about/business/go/docs/ru/vkid/latest/oauth/oauth-ok/server
 * The code lives two minutes and is exchanged at api.ok.ru/oauth/token.do with the application secret key. With
 * LONG_ACCESS_TOKEN the access token lives 30 days and OK extends it on use (once a day); the refresh token lives
 * 30 days and a refresh returns a new access token only, so the stored refresh token is kept.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { SocialApiError } from './api';
import type { SocialIdentity } from './oauth-api';

type Client = { clientId: string; publicKey: string; secret: string };

export const OK_AUTHORIZE = 'https://connect.ok.ru/oauth/authorize';
export const OK_TOKEN = 'https://api.ok.ru/oauth/token.do';
export const OK_API = 'https://api.ok.ru/fb.do';
export const OK_CALLBACK = 'https://tubeforge.co/api/v1/auth/ok/callback';
/**
 * VALUABLE_ACCESS opens the methods that need a session, LONG_ACCESS_TOKEN keeps the session for 30 days, VIDEO_CONTENT
 * lets video.getUploadUrl and video.update upload to the person's profile. OK grants VIDEO_CONTENT to an app on request
 * (api-support@ok.ru), so a grant without it is refused at connect.
 */
export const OK_SCOPES = ['VALUABLE_ACCESS', 'LONG_ACCESS_TOKEN', 'VIDEO_CONTENT'];
/** The rights every upload needs; users.hasAppPermission confirms them right after the sign-in. */
const NEEDED = ['VALUABLE_ACCESS', 'VIDEO_CONTENT'];

/** A definite answer from the OK token endpoint. The message holds only the step, the HTTP status and the OAuth error identifier. */
export class OkAuthError extends Error {
  readonly error: string | null;
  constructor(readonly status: number, error: unknown, readonly step: string) {
    const code = typeof error === 'string' && /^[a-z_]{1,40}$/.test(error) ? error : null;
    super(`OK ${step} returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'OkAuthError';
    this.error = code;
  }
}

/**
 * A definite answer from the OK API: error_code, or for the upload server an HTTP status. error_msg is never kept:
 * it can echo request parameters. PARAM errors (100) also name the offending field.
 */
export class OkApiError extends Error {
  constructor(readonly status: number, readonly code: number | null, readonly step: string, readonly field: string | null = null) {
    super(`OK ${step} returned ${code !== null ? `error ${code}` : `HTTP ${status}`}`);
    this.name = 'OkApiError';
  }
}

export function okAuthorizationUrl(clientId: string, state: string) {
  if (!clientId || !/^[A-Za-z0-9_-]{32,}$/.test(state)) throw new Error('Missing OK connection context');
  const url = new URL(OK_AUTHORIZE);
  url.search = new URLSearchParams({ client_id: clientId, scope: OK_SCOPES.join(';'), response_type: 'code',
    // The sign-in opens from the phone app, so OK's mobile window (layout m) rather than the desktop one.
    redirect_uri: OK_CALLBACK, layout: 'm', state }).toString();
  return url.toString();
}

const md5 = (value: string) => createHash('md5').update(value, 'utf8').digest('hex').toLowerCase();

/**
 * Signs a session call (apiok.ru/dev/methods): the access token itself is left out, the other parameters are sorted by
 * key and joined as key=value, and sig = md5(joined + md5(access_token + application_secret_key)).
 */
export function okSignature(params: Record<string, string>, accessToken: string, secret: string) {
  const joined = Object.keys(params).filter(key => key !== 'access_token' && key !== 'session_key' && key !== 'sig').sort()
    .map(key => `${key}=${params[key]}`).join('');
  return md5(joined + md5(accessToken + secret));
}

const ApiError = z.object({ error_code: z.number().int(), error_field: z.string().max(80).optional() }).passthrough();

/** Calls an OK REST method in the person's session. Returns the parsed answer (an object, an array, a boolean or null). */
export async function okMethod(client: Client, accessToken: string, method: string, params: Record<string, string>,
  fetcher: typeof fetch = fetch): Promise<unknown> {
  if (!/^[a-z]+\.[A-Za-z]+$/.test(method)) throw new Error('Invalid OK method');
  const signed: Record<string, string> = { ...params, application_key: client.publicKey, format: 'json', method };
  const body = new URLSearchParams({ ...signed, sig: okSignature(signed, accessToken, client.secret), access_token: accessToken });
  const response = await fetcher(OK_API, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  if (!response.ok) throw new OkApiError(response.status, null, method);
  const text = await response.text().catch(() => null);
  if (text === null) throw new SocialApiError('invalid_response');
  // Methods that return nothing (video.update, video.delete) answer with an empty body.
  if (!text.trim()) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new SocialApiError('invalid_response'); }
  const error = ApiError.safeParse(parsed);
  if (error.success) throw new OkApiError(response.status, error.data.error_code, method, error.data.error_field ?? null);
  return parsed;
}

const Token = z.object({
  access_token: z.string().min(1).max(4096), refresh_token: z.string().min(1).max(4096).optional(),
  expires_in: z.union([z.number().positive(), z.string().regex(/^\d{1,10}$/)]).optional(),
  token_type: z.string().optional(),
});

async function tokenRequest(client: Client, params: Record<string, string>, step: string) {
  const response = await fetch(OK_TOKEN, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: client.clientId, client_secret: client.secret }),
  });
  const body = await response.json().catch(() => null) as Record<string, unknown> | null;
  // Refusals come as { error, error_description }; only the identifier is kept.
  if (!response.ok || !body || typeof body !== 'object' || 'error' in body) throw new OkAuthError(response.status, body?.error, step);
  const token = Token.parse(body);
  const lifetime = token.expires_in === undefined ? 30 * 60 : Number(token.expires_in);
  return { accessToken: token.access_token, refreshToken: token.refresh_token ?? null,
    expiresAt: Math.floor(Date.now() / 1000) + Math.max(60, Math.floor(lifetime)) };
}

const User = z.object({
  uid: z.union([z.string().regex(/^[1-9]\d{0,19}$/), z.number().int().positive()]),
  name: z.string().max(300).optional(), first_name: z.string().max(200).optional(), last_name: z.string().max(200).optional(),
  pic128x128: z.string().max(2000).optional(),
}).passthrough();

/** The signed-in profile: its numeric id names the channel, the name and picture label it. */
export async function okCurrentUser(client: Client, accessToken: string, fetcher: typeof fetch = fetch) {
  const user = User.parse(await okMethod(client, accessToken, 'users.getCurrentUser',
    { fields: 'uid,name,first_name,last_name,pic128x128' }, fetcher));
  const title = (user.name?.trim() || [user.first_name, user.last_name].map(part => part?.trim()).filter(Boolean).join(' '))
    .slice(0, 100) || 'OK';
  const picture = user.pic128x128 && /^https:\/\/[^/\s]+\.(mycdn\.me|okcdn\.ru|ok\.ru)\//.test(user.pic128x128) ? user.pic128x128 : null;
  return { userId: String(user.uid), title, thumbnail: picture };
}

/** True when the person granted the app this right (users.hasAppPermission). */
export async function okHasPermission(client: Client, accessToken: string, permission: string, fetcher: typeof fetch = fetch) {
  const answer = await okMethod(client, accessToken, 'users.hasAppPermission', { ext_perm: permission }, fetcher);
  return answer === true || answer === 'true';
}

/** Exchanges the code, checks the rights the uploads need, then names the channel after the person. */
export async function exchangeOkCode(client: Client, code: string): Promise<SocialIdentity> {
  if (!client.clientId || !code || code.length > 2000) throw new Error('Incomplete OK authorization');
  const token = await tokenRequest(client, { grant_type: 'authorization_code', code, redirect_uri: OK_CALLBACK }, '/oauth/token.do');
  // Without a refresh token the channel would stop once the access token expires.
  if (!token.refreshToken) throw new SocialApiError('auth', false, false, 'scope_missing');
  for (const permission of NEEDED) {
    if (!await okHasPermission(client, token.accessToken, permission)) throw new SocialApiError('auth', false, false, 'scope_missing');
  }
  const user = await okCurrentUser(client, token.accessToken);
  return { remoteId: user.userId, title: user.title, thumbnail: user.thumbnail, accessToken: token.accessToken,
    refreshToken: token.refreshToken, expiresAt: token.expiresAt, scope: OK_SCOPES.join(';') };
}

/** A refresh returns a new access token; the refresh token stays the same until it expires. */
export async function refreshOkToken(client: Client, refreshToken: string) {
  if (!client.clientId || !refreshToken) throw new Error('Incomplete OK renewal');
  const token = await tokenRequest(client, { grant_type: 'refresh_token', refresh_token: refreshToken }, '/oauth/token.do refresh');
  return { accessToken: token.accessToken, refreshToken: token.refreshToken ?? refreshToken, expiresAt: token.expiresAt };
}
