/**
 * Pixelfed sign-in on any Pixelfed server the person names. Pixelfed speaks the Mastodon client API
 * (https://docs.joinmastodon.org/methods/apps/; Pixelfed's own routes in routes/api.php and ApiV1Controller.php of
 * https://github.com/pixelfed/pixelfed):
 *
 * - Each server needs its own OAuth client: POST /api/v1/apps registers ours once (redirect
 *   https://tubeforge.co/api/v1/auth/pixelfed/callback, scopes read write). The client is cached per host in
 *   AutopostInstanceApp with the secret sealed.
 * - Authorization code with PKCE (S256) at /oauth/authorize and /oauth/token (Laravel Passport). Tokens last a year by
 *   default (OAUTH_TOKEN_DAYS) and come with a refresh token.
 * - /api/v1/instance announces the caption limit (configuration.statuses.max_characters), the accepted media types and
 *   the upload limit (configuration.media_attachments.video_size_limit); they are kept per channel.
 */
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { InstanceError, InstanceHttpError, instanceJson, instanceRequest } from './instance-net';
import type { SocialIdentity } from './oauth-api';
import { openToken, sealToken } from './security';

export const PIXELFED_PROVIDER = 'autopost_pixelfed';
export const PIXELFED_CALLBACK = 'https://tubeforge.co/api/v1/auth/pixelfed/callback';
export const PIXELFED_SCOPES = 'read write';
/** pixelfed.social announces 2000 characters; it is the default when a server does not say. */
export const PIXELFED_TEXT_DEFAULT = 2000;
export const PIXELFED_VERIFIER = /^[A-Za-z0-9_-]{64}$/;
const APP_NAME = 'Auto Post Scheduler';
const NETWORK = 'pixelfed';

export const PixelfedProfile = z.object({
  host: z.string().min(1).max(253),
  clientId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  textMax: z.number().int().positive(),
  /** configuration.media_attachments.video_size_limit in bytes; null when not announced. */
  videoBytes: z.number().int().positive().nullable(),
  /** Accepted MIME types (configuration.media_attachments.supported_mime_types); null when not announced. */
  types: z.array(z.string().max(100)).max(100).nullable(),
}).strict();
export type PixelfedProfile = z.infer<typeof PixelfedProfile>;

/** What the start keeps (sealed) for the callback: the server, its client, the PKCE verifier and the limits. */
export const PixelfedPendingSchema = PixelfedProfile.extend({ verifier: z.string().regex(PIXELFED_VERIFIER) }).strict();
export type PixelfedPending = z.infer<typeof PixelfedPendingSchema>;

async function call(host: string, path: string, step: string, init: { method?: 'GET' | 'POST'; form?: Record<string, string>; token?: string } = {}) {
  const response = await instanceRequest(host, path, {
    method: init.method ?? (init.form ? 'POST' : 'GET'),
    ...(init.form ? { body: new URLSearchParams(init.form).toString() } : {}),
    headers: { ...(init.form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(init.token ? { Authorization: 'Bearer ' + init.token } : {}) },
  });
  if (response.status < 200 || response.status >= 300) {
    const error = (instanceJson(response) as { error?: unknown } | null)?.error;
    throw new InstanceHttpError('Pixelfed', step, response.status,
      typeof error === 'string' && /^[a-z_]{1,40}$/.test(error) ? error : '');
  }
  return instanceJson(response);
}

const Instance = z.object({
  version: z.string().max(200),
  configuration: z.object({
    statuses: z.object({ max_characters: z.number().int().positive().optional() }).passthrough().optional(),
    media_attachments: z.object({
      video_size_limit: z.number().int().positive().optional(),
      supported_mime_types: z.array(z.string().max(100)).max(100).optional(),
    }).passthrough().optional(),
  }).passthrough().optional(),
}).passthrough();

/** Confirms the host runs Pixelfed and reads its limits. */
export async function pixelfedServer(host: string) {
  let raw: unknown;
  try { raw = await call(host, '/api/v1/instance', '/api/v1/instance'); }
  catch (error) {
    if (error instanceof InstanceHttpError && error.status >= 400 && error.status < 500) throw new InstanceError('instance_unsupported');
    throw error;
  }
  const instance = Instance.safeParse(raw);
  // Pixelfed reports "3.5.3 (compatible; Pixelfed 0.12.x)"; Mastodon and others answer the same route differently.
  if (!instance.success || !/\bPixelfed\b/i.test(instance.data.version)) throw new InstanceError('instance_unsupported');
  const config = instance.data.configuration;
  return {
    textMax: config?.statuses?.max_characters ?? PIXELFED_TEXT_DEFAULT,
    videoBytes: config?.media_attachments?.video_size_limit ?? null,
    types: config?.media_attachments?.supported_mime_types ?? null,
  };
}

const App = z.object({
  client_id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)),
  client_secret: z.string().min(16).max(256),
}).passthrough();

/**
 * Our OAuth client on this server: cached, or registered now. Two starts racing on a new server may both register;
 * the first stored client wins and the other one is simply never used.
 */
export async function pixelfedClient(host: string): Promise<{ clientId: string; clientSecret: string }> {
  const open = (row: { clientId: string; clientSecret: string }) =>
    ({ clientId: row.clientId, clientSecret: openToken(row.clientSecret, `instance-app:${NETWORK}:${host}`) });
  const cached = await db.autopostInstanceApp.findUnique({ where: { network_host: { network: NETWORK, host } } });
  if (cached && cached.redirectUri === PIXELFED_CALLBACK) return open(cached);
  let raw: unknown;
  try {
    raw = await call(host, '/api/v1/apps', '/api/v1/apps', { form: {
      client_name: APP_NAME, redirect_uris: PIXELFED_CALLBACK, scopes: PIXELFED_SCOPES, website: 'https://tubeforge.co/autopost',
    } });
  } catch (error) {
    // 404: the server switched OAuth apps off (pixelfed.oauth_enabled).
    if (error instanceof InstanceHttpError && (error.status === 404 || error.status === 403)) throw new InstanceError('instance_unsupported');
    throw error;
  }
  const app = App.parse(raw);
  const data = { network: NETWORK, host, clientId: app.client_id, redirectUri: PIXELFED_CALLBACK,
    clientSecret: sealToken(app.client_secret, `instance-app:${NETWORK}:${host}`) };
  if (cached) {
    await db.autopostInstanceApp.update({ where: { id: cached.id }, data });
    return { clientId: app.client_id, clientSecret: app.client_secret };
  }
  try {
    await db.autopostInstanceApp.create({ data });
    return { clientId: app.client_id, clientSecret: app.client_secret };
  } catch (error) {
    const stored = (error as { code?: unknown }).code === 'P2002'
      ? await db.autopostInstanceApp.findUnique({ where: { network_host: { network: NETWORK, host } } }) : null;
    if (!stored) throw error;
    return open(stored);
  }
}

/** The cached client of a server, only while it is still the one a channel or sign-in was made with. */
export async function cachedPixelfedClient(host: string, clientId: string) {
  const row = await db.autopostInstanceApp.findUnique({ where: { network_host: { network: NETWORK, host } } });
  if (!row || row.clientId !== clientId) return null;
  return { clientId: row.clientId, clientSecret: openToken(row.clientSecret, `instance-app:${NETWORK}:${host}`) };
}

export function pixelfedPkce() {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function pixelfedAuthorizationUrl(host: string, clientId: string, state: string, challenge: string): string {
  const url = new URL(`https://${host}/oauth/authorize`);
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: PIXELFED_CALLBACK, response_type: 'code',
    scope: PIXELFED_SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  return url.toString();
}

const Token = z.object({
  access_token: z.string().min(1).max(4096), token_type: z.string().regex(/^bearer$/i).optional(),
  expires_in: z.number().positive().optional(), refresh_token: z.string().min(1).max(4096).optional(), scope: z.string().max(500).optional(),
}).passthrough();

async function tokenRequest(host: string, client: { clientId: string; clientSecret: string }, params: Record<string, string>) {
  const token = Token.parse(await call(host, '/oauth/token', '/oauth/token', { form: {
    ...params, client_id: client.clientId, client_secret: client.clientSecret,
  } }));
  // Passport omits the scope in its answer; when a server names it, posting must be in it.
  if (token.scope && !token.scope.split(/[ ,]+/).includes('write')) throw new SocialApiError('auth', false, false, 'scope_missing');
  return { accessToken: token.access_token, refreshToken: token.refresh_token ?? null, scope: token.scope ?? PIXELFED_SCOPES,
    expiresAt: token.expires_in ? Math.floor(Date.now() / 1000) + Math.floor(token.expires_in) : null };
}

const Account = z.object({
  id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(/^\d{1,30}$/)),
  username: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/),
  avatar: z.string().max(2000).nullable().optional(),
  locked: z.boolean().optional(),
}).passthrough();

export type PixelfedIdentity = SocialIdentity & { profile: PixelfedProfile };

/** Exchanges the code with the cached client, then names the channel. A private account is not offered (null). */
export async function exchangePixelfedCode(pending: PixelfedPending, code: string): Promise<PixelfedIdentity | null> {
  const client = await cachedPixelfedClient(pending.host, pending.clientId);
  if (!client) throw new SocialApiError('auth', false, false, 'client_changed');
  let token;
  try {
    token = await tokenRequest(pending.host, client, { grant_type: 'authorization_code', code, redirect_uri: PIXELFED_CALLBACK,
      code_verifier: pending.verifier });
  } catch (error) {
    // The server forgot our client: the next start registers a new one.
    if (error instanceof InstanceHttpError && error.status === 401 && error.code === 'invalid_client') {
      await db.autopostInstanceApp.deleteMany({ where: { network: NETWORK, host: pending.host, clientId: pending.clientId } });
    }
    throw error;
  }
  const account = Account.parse(await call(pending.host, '/api/v1/accounts/verify_credentials', '/api/v1/accounts/verify_credentials',
    { token: token.accessToken }));
  // Posts of a private account reach approved followers only.
  if (account.locked) return null;
  const profile: PixelfedProfile = { host: pending.host, clientId: pending.clientId, textMax: pending.textMax,
    videoBytes: pending.videoBytes, types: pending.types };
  return {
    remoteId: account.id, title: `@${account.username}@${pending.host}`,
    thumbnail: account.avatar?.startsWith('https://') ? account.avatar : null,
    accessToken: token.accessToken, refreshToken: token.refreshToken, expiresAt: token.expiresAt, scope: token.scope, profile,
  };
}

export async function refreshPixelfedToken(host: string, client: { clientId: string; clientSecret: string }, refreshToken: string) {
  return tokenRequest(host, client, { grant_type: 'refresh_token', refresh_token: refreshToken, scope: PIXELFED_SCOPES });
}

/** A Pixelfed channel is the account on its server: pixelfed:<account id>@<host>, within 100 characters. */
export function pixelfedChannelId(accountId: string, host: string): string {
  const id = `pixelfed:${accountId}@${host}`;
  if (!/^\d{1,30}$/.test(accountId) || id.length > 100) throw new Error('Invalid Pixelfed account identifier');
  return id;
}

export function pixelfedHostOf(channelId: string): string | null {
  const match = /^pixelfed:\d{1,30}@([a-z0-9.-]{3,253})$/.exec(channelId);
  return match ? match[1] : null;
}
