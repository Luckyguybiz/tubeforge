import { createHash, createHmac } from 'node:crypto';
import { z } from 'zod';
import type { SocialIdentity } from './oauth-api';

const origin = 'https://mastodon.social';
const redirect = 'https://tubeforge.co/api/v1/auth/mastodon/callback';
const scopes = ['profile', 'write:media', 'write:statuses'];
type Client = { clientId: string; clientSecret: string };

/**
 * The studio's grants are mastodon.social accounts (mastodon.social:<id>). Phone channels share the provider
 * autopost_mastodon on any server (mastodon:<id>@<host>) and are never shown or used by the studio.
 */
export function isStudioMastodonAccount(providerAccountId: string): boolean {
  return /^mastodon\.social:\d{1,90}$/.test(providerAccountId);
}

// Caller generates and consumes a random, expiring state bound to its signed-in user.
function verifier(client: Client, state: string) {
  if (!client.clientId || !client.clientSecret || !state) throw new Error('Incomplete OAuth context');
  return createHmac('sha256', client.clientSecret).update('autopost-mastodon-pkce\0').update(state).digest('base64url');
}

export function mastodonAuthorizationUrl(client: Client, state: string) {
  const challenge = createHash('sha256').update(verifier(client, state)).digest('base64url');
  const url = new URL('/oauth/authorize', origin);
  url.search = new URLSearchParams({
    client_id: client.clientId, redirect_uri: redirect, response_type: 'code', scope: scopes.join(' '),
    state, code_challenge_method: 'S256', code_challenge: challenge,
  }).toString();
  return url.toString();
}

async function responseJson(path: string, options: RequestInit) {
  const response = await fetch(origin + path, { ...options, redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Mastodon OAuth request returned HTTP ' + response.status);
  return response.json();
}

export async function exchangeMastodonCode(client: Client, state: string, code: string): Promise<SocialIdentity> {
  if (!code) throw new Error('Missing Mastodon authorization code');
  const raw = await responseJson('/oauth/token', { method: 'POST', body: new URLSearchParams({
    client_id: client.clientId, client_secret: client.clientSecret, grant_type: 'authorization_code',
    redirect_uri: redirect, code, code_verifier: verifier(client, state),
  }) });
  const token = z.object({
    access_token: z.string().min(1), token_type: z.string().regex(/^bearer$/i), scope: z.string(),
    expires_in: z.number().positive().optional(), refresh_token: z.string().min(1).optional(),
  }).parse(raw);
  const grants = new Set(token.scope.split(/\s+/));
  if (!scopes.every(scope => grants.has(scope))) throw new Error('Missing Mastodon permissions');
  const profile = z.object({
    id: z.string().regex(/^\d+$/), acct: z.string().min(1), avatar_static: z.string().url().optional(),
  }).parse(await responseJson('/api/v1/accounts/verify_credentials', {
    headers: { Authorization: 'Bearer ' + token.access_token },
  }));
  return { remoteId: profile.id, title: profile.acct, thumbnail: profile.avatar_static ?? null,
    accessToken: token.access_token, refreshToken: token.refresh_token ?? null,
    expiresAt: token.expires_in ? Math.floor(Date.now() / 1000) + token.expires_in : null, scope: token.scope };
}
