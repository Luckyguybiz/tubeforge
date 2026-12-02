/**
 * X OAuth 2.0 authorization code with PKCE, as a confidential client (HTTP Basic client authentication), see
 * https://docs.x.com/fundamentals/authentication/oauth-2-0/user-access-token and
 * https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code
 * The code is valid for 30 seconds. Access tokens live 2 hours; refresh tokens are single use (each refresh returns
 * the next one) and X keeps one live grant per person and app, so renewal runs under a row lock.
 */
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { SocialApiError } from './api';
import type { SocialIdentity } from './oauth-api';
import { X_API, xRequest, type XMeter } from './x-post';

type Client = { clientId: string; clientSecret: string };

export const X_AUTHORIZE = 'https://x.com/i/oauth2/authorize';
export const X_TOKEN = X_API + 'oauth2/token';
export const X_REVOKE = X_API + 'oauth2/revoke';
export const X_CALLBACK = 'https://tubeforge.co/api/v1/auth/x/callback';
/**
 * tweet.write and media.write post the video (POST /2/tweets needs tweet.read, tweet.write and users.read; the media
 * upload routes need media.write); users.read with tweet.read names the channel (GET /2/users/me); offline.access
 * returns the refresh token.
 */
export const X_SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access'];

/** A definite answer from the X token routes. The message holds only the route, the status and the OAuth error identifier. */
export class XOAuthError extends Error {
  readonly error: string | null;
  constructor(readonly status: number, error: unknown, readonly step: string) {
    const code = typeof error === 'string' && /^[a-z_]{1,40}$/.test(error) ? error : null;
    super(`X ${step} returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'XOAuthError';
    this.error = code;
  }
}

/** RFC 7636 S256: the verifier stays on our server (sealed in the connection state), the challenge goes to X. */
export function xPkce() {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: xChallenge(verifier) };
}
export function xChallenge(verifier: string) {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}
export const X_VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;

export function xAuthorizationUrl(clientId: string, state: string, challenge: string) {
  if (!clientId || !/^[A-Za-z0-9_-]{32,500}$/.test(state) || !challenge) throw new Error('Missing X connection context');
  const url = new URL(X_AUTHORIZE);
  url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: X_CALLBACK,
    scope: X_SCOPES.join(' '), state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  return url.toString();
}

const Token = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), expires_in: z.number().positive(),
  scope: z.string().optional(), token_type: z.string().regex(/^bearer$/i).optional(),
});

/** Confidential client: the id and secret travel in the Authorization header, never in the body (client_secret_basic). */
function basic(client: Client) {
  return 'Basic ' + Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64');
}

async function tokenRoute(client: Client, url: string, step: string, params: Record<string, string>) {
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { Authorization: basic(client), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params),
  });
  const body = await response.json().catch(() => null) as Record<string, unknown> | null;
  // Token errors arrive as { error, error_description }; only the identifier is kept.
  if (!response.ok || !body || typeof body !== 'object' || 'error' in body) throw new XOAuthError(response.status, body?.error, step);
  return body;
}

async function tokenRequest(client: Client, params: Record<string, string>) {
  const token = Token.parse(await tokenRoute(client, X_TOKEN, '/2/oauth2/token', params));
  const scope = token.scope ?? '';
  const granted = scope.split(/[ ,]+/);
  // Posting needs tweet.write and media.write; without a refresh token the channel would stop within two hours.
  if (!granted.includes('tweet.write') || !granted.includes('media.write') || !token.refresh_token) {
    throw new SocialApiError('auth', false, false, 'scope_missing');
  }
  return { accessToken: token.access_token, refreshToken: token.refresh_token, scope,
    expiresAt: Math.floor(Date.now() / 1000) + Math.floor(token.expires_in) };
}

const Me = z.object({ data: z.object({
  id: z.string().regex(/^[1-9][0-9]{0,18}$/), username: z.string().regex(/^[A-Za-z0-9_]{1,15}$/), name: z.string().max(200).optional(),
  profile_image_url: z.string().max(2000).optional(), protected: z.boolean().optional(),
}) });

/**
 * GET /2/users/me (billed as one User read). A protected account shows its posts to approved followers only, while
 * Auto Post publishes publicly on every network, so it is not offered as a channel.
 */
export async function xMe(token: string, meter: XMeter) {
  const url = new URL(X_API + 'users/me');
  url.search = new URLSearchParams({ 'user.fields': 'profile_image_url,protected' }).toString();
  const response = await xRequest({ token, meter, renew: null }, 'read', '/2/users/me', url.toString(), { method: 'GET', timeout: 20_000 });
  const { data } = Me.parse(await response.json());
  const avatar = data.profile_image_url && /^https:\/\/pbs\.twimg\.com\//.test(data.profile_image_url)
    ? data.profile_image_url.replace(/_normal(\.[a-z]+)$/i, '_bigger$1') : null;
  return { id: data.id, username: data.username, protected: data.protected === true, thumbnail: avatar };
}

/** Exchanges the code with the verifier, then names the channel @username. Null for a protected account. */
export async function exchangeXCode(client: Client, input: { code: string; verifier: string }, meter: XMeter)
  : Promise<SocialIdentity | null> {
  if (!client.clientId || !client.clientSecret || !input.code || !X_VERIFIER.test(input.verifier)) throw new Error('Incomplete X authorization');
  const token = await tokenRequest(client, { grant_type: 'authorization_code', code: input.code, redirect_uri: X_CALLBACK,
    code_verifier: input.verifier });
  const me = await xMe(token.accessToken, meter);
  if (me.protected) return null;
  return { remoteId: me.id, title: '@' + me.username, thumbnail: me.thumbnail, accessToken: token.accessToken,
    refreshToken: token.refreshToken, expiresAt: token.expiresAt, scope: token.scope };
}

/** Single-use refresh: the answer carries the next refresh token, which must replace the stored one. */
export async function refreshXToken(client: Client, refreshToken: string) {
  if (!client.clientId || !client.clientSecret || !refreshToken) throw new Error('Incomplete X renewal');
  return tokenRequest(client, { grant_type: 'refresh_token', refresh_token: refreshToken });
}

/** Invalidates an access or refresh token at X; true when X confirms it. */
export async function revokeXToken(client: Client, token: string) {
  const body = await tokenRoute(client, X_REVOKE, '/2/oauth2/revoke', { token });
  return body.revoked === true || Object.keys(body).length === 0;
}
