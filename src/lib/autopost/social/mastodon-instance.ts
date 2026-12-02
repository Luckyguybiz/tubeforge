/**
 * Mastodon sign-in from the phone app on any Mastodon server the person names, and on servers that speak the same client
 * API (https://docs.joinmastodon.org/client/token/, https://docs.joinmastodon.org/methods/apps/):
 *
 * - /api/v2/instance proves a Mastodon compatible server and announces the caption limit
 *   (configuration.statuses.max_characters), the accepted media types and the video upload limit
 *   (configuration.media_attachments.supported_mime_types and video_size_limit). They are kept per channel.
 * - Each server needs its own OAuth client: POST /api/v1/apps registers ours once (redirect
 *   https://tubeforge.co/api/v1/auth/mastodon/callback, scopes write:media write:statuses read:accounts). The client is
 *   cached per host in AutopostInstanceApp (network mastodon) with the secret sealed.
 * - Authorization code with PKCE (S256) at /oauth/authorize and /oauth/token. Mastodon tokens do not expire; servers
 *   that do issue expiring tokens with a refresh token are renewed like Pixelfed ones.
 *
 * The web studio keeps its own mastodon.social client (mastodon-oauth.ts) and its grants (providerAccountId
 * mastodon.social:<id>). Phone channels are mastodon:<account id>@<host> under the same provider, so the two never mix.
 */
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { InstanceError, InstanceHttpError, instanceJson, instanceRequest } from './instance-net';
import type { SocialIdentity } from './oauth-api';
import { openToken, sealToken } from './security';

export const MASTODON_PROVIDER = 'autopost_mastodon';
export const MASTODON_CALLBACK = 'https://tubeforge.co/api/v1/auth/mastodon/callback';
export const MASTODON_SCOPES = 'write:media write:statuses read:accounts';
/** mastodon.social and most servers announce 500 characters; it is the default when a server does not say. */
export const MASTODON_TEXT_DEFAULT = 500;
export const MASTODON_VERIFIER = /^[A-Za-z0-9_-]{64}$/;
/** Account, media and status ids: digits on Mastodon, ULIDs on GoToSocial, flake ids on Akkoma. Always path safe. */
export const MASTODON_ID = /^[A-Za-z0-9_-]{1,64}$/;
const CLIENT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const APP_NAME = 'Auto Post Scheduler';
const NETWORK = 'mastodon';

export const MastodonProfile = z.object({
  host: z.string().min(1).max(253),
  clientId: z.string().regex(CLIENT_ID),
  textMax: z.number().int().positive(),
  /** configuration.media_attachments.video_size_limit in bytes; null when not announced. */
  videoBytes: z.number().int().positive().nullable(),
  /** Accepted MIME types (configuration.media_attachments.supported_mime_types); null when not announced. */
  types: z.array(z.string().max(100)).max(200).nullable(),
}).strict();
export type MastodonProfile = z.infer<typeof MastodonProfile>;

/** What the start keeps (sealed) for the callback: the server, its client, the PKCE verifier, the limits and the handle domain. */
export const MastodonPendingSchema = MastodonProfile.extend({
  verifier: z.string().regex(MASTODON_VERIFIER),
  /** The domain of the handles (@name@domain); it can differ from the web host. */
  domain: z.string().regex(/^[a-z0-9.-]{1,253}$/),
}).strict();
export type MastodonPending = z.infer<typeof MastodonPendingSchema>;

async function call(host: string, path: string, step: string, init: { form?: Record<string, string>; token?: string } = {}) {
  const response = await instanceRequest(host, path, {
    method: init.form ? 'POST' : 'GET',
    ...(init.form ? { body: new URLSearchParams(init.form).toString() } : {}),
    headers: { ...(init.form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(init.token ? { Authorization: 'Bearer ' + init.token } : {}) },
  });
  if (response.status < 200 || response.status >= 300) {
    // Only an OAuth error code is kept (invalid_client, invalid_grant): free text can quote what was sent.
    const error = (instanceJson(response) as { error?: unknown } | null)?.error;
    throw new InstanceHttpError('Mastodon', step, response.status, typeof error === 'string' && /^[a-z_]{1,40}$/.test(error) ? error : '');
  }
  return instanceJson(response);
}

const Instance = z.object({
  domain: z.string().min(1).max(253),
  version: z.string().max(200),
  configuration: z.object({
    statuses: z.object({ max_characters: z.number().int().positive().optional() }).passthrough().optional(),
    media_attachments: z.object({
      video_size_limit: z.number().int().positive().optional(),
      supported_mime_types: z.array(z.string().max(100)).max(200).optional(),
    }).passthrough().optional(),
  }).passthrough().optional(),
}).passthrough();

/** Networks with their own connection here: their servers are not offered as Mastodon. */
const OTHER_NETWORKS = /\b(Pixelfed|Misskey|PeerTube|Lemmy)\b/i;

/** Confirms the host answers the Mastodon instance API (v2) and reads its limits. */
export async function mastodonServer(host: string) {
  let raw: unknown;
  try { raw = await call(host, '/api/v2/instance', '/api/v2/instance'); }
  catch (error) {
    if (error instanceof InstanceHttpError && error.status >= 400 && error.status < 500) throw new InstanceError('instance_unsupported');
    throw error;
  }
  const instance = Instance.safeParse(raw);
  if (!instance.success || OTHER_NETWORKS.test(instance.data.version)) throw new InstanceError('instance_unsupported');
  const config = instance.data.configuration;
  const domain = instance.data.domain.trim().toLowerCase();
  return {
    textMax: config?.statuses?.max_characters ?? MASTODON_TEXT_DEFAULT,
    videoBytes: config?.media_attachments?.video_size_limit ?? null,
    types: config?.media_attachments?.supported_mime_types ?? null,
    domain: /^[a-z0-9.-]{1,253}$/.test(domain) ? domain : host,
  };
}

const App = z.object({
  client_id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(CLIENT_ID)),
  client_secret: z.string().min(16).max(256),
}).passthrough();

const sealContext = (host: string) => `instance-app:${NETWORK}:${host}`;

/**
 * Our OAuth client on this server: cached, or registered now. Two starts racing on a new server may both register;
 * the first stored client wins and the other one is simply never used.
 */
export async function mastodonClient(host: string): Promise<{ clientId: string; clientSecret: string }> {
  const open = (row: { clientId: string; clientSecret: string }) => ({ clientId: row.clientId, clientSecret: openToken(row.clientSecret, sealContext(host)) });
  const cached = await db.autopostInstanceApp.findUnique({ where: { network_host: { network: NETWORK, host } } });
  if (cached && cached.redirectUri === MASTODON_CALLBACK) return open(cached);
  let raw: unknown;
  try {
    raw = await call(host, '/api/v1/apps', '/api/v1/apps', { form: {
      client_name: APP_NAME, redirect_uris: MASTODON_CALLBACK, scopes: MASTODON_SCOPES, website: 'https://tubeforge.co/autopost',
    } });
  } catch (error) {
    // 403 and 404: the server takes no apps; 422: it does not know these scopes.
    if (error instanceof InstanceHttpError && [403, 404, 422].includes(error.status)) throw new InstanceError('instance_unsupported');
    throw error;
  }
  const app = App.parse(raw);
  const data = { network: NETWORK, host, clientId: app.client_id, redirectUri: MASTODON_CALLBACK, clientSecret: sealToken(app.client_secret, sealContext(host)) };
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
export async function cachedMastodonClient(host: string, clientId: string) {
  const row = await db.autopostInstanceApp.findUnique({ where: { network_host: { network: NETWORK, host } } });
  if (!row || row.clientId !== clientId) return null;
  return { clientId: row.clientId, clientSecret: openToken(row.clientSecret, sealContext(host)) };
}

export function mastodonPkce() {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function mastodonInstanceAuthorizationUrl(host: string, clientId: string, state: string, challenge: string): string {
  const url = new URL(`https://${host}/oauth/authorize`);
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: MASTODON_CALLBACK, response_type: 'code',
    scope: MASTODON_SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  return url.toString();
}

const Token = z.object({
  access_token: z.string().min(1).max(4096), token_type: z.string().regex(/^bearer$/i).optional(),
  expires_in: z.number().positive().optional(), refresh_token: z.string().min(1).max(4096).optional(), scope: z.string().max(500).optional(),
}).passthrough();

/** Posting needs media upload and status writing; the broader write scope covers both. */
function canPost(scope: string): boolean {
  const granted = new Set(scope.split(/[ ,+]+/));
  return granted.has('write') || (granted.has('write:media') && granted.has('write:statuses'));
}

async function tokenRequest(host: string, client: { clientId: string; clientSecret: string }, params: Record<string, string>) {
  const token = Token.parse(await call(host, '/oauth/token', '/oauth/token', { form: {
    ...params, client_id: client.clientId, client_secret: client.clientSecret,
  } }));
  if (token.scope && !canPost(token.scope)) throw new SocialApiError('auth', false, false, 'scope_missing');
  return { accessToken: token.access_token, refreshToken: token.refresh_token ?? null, scope: token.scope ?? MASTODON_SCOPES,
    expiresAt: token.expires_in ? Math.floor(Date.now() / 1000) + Math.floor(token.expires_in) : null };
}

const Account = z.object({
  id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(MASTODON_ID)),
  username: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/),
  avatar_static: z.string().max(2000).nullable().optional(),
  avatar: z.string().max(2000).nullable().optional(),
}).passthrough();

export type MastodonIdentity = SocialIdentity & { profile: MastodonProfile };

/** Exchanges the code with the cached client, then names the channel. */
export async function exchangeMastodonInstanceCode(pending: MastodonPending, code: string): Promise<MastodonIdentity> {
  const client = await cachedMastodonClient(pending.host, pending.clientId);
  if (!client) throw new SocialApiError('auth', false, false, 'client_changed');
  let token;
  try {
    token = await tokenRequest(pending.host, client, { grant_type: 'authorization_code', code, redirect_uri: MASTODON_CALLBACK,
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
  const avatar = [account.avatar_static, account.avatar].find(value => value?.startsWith('https://')) ?? null;
  const profile: MastodonProfile = { host: pending.host, clientId: pending.clientId, textMax: pending.textMax,
    videoBytes: pending.videoBytes, types: pending.types };
  return {
    remoteId: account.id, title: `@${account.username}@${pending.domain}`, thumbnail: avatar,
    accessToken: token.accessToken, refreshToken: token.refreshToken, expiresAt: token.expiresAt, scope: token.scope, profile,
  };
}

export async function refreshMastodonToken(host: string, client: { clientId: string; clientSecret: string }, refreshToken: string) {
  return tokenRequest(host, client, { grant_type: 'refresh_token', refresh_token: refreshToken, scope: MASTODON_SCOPES });
}

/** A Mastodon channel is the account on its server: mastodon:<account id>@<host>, within 100 characters. */
export function mastodonChannelId(accountId: string, host: string): string {
  const id = `mastodon:${accountId}@${host}`;
  if (!MASTODON_ID.test(accountId) || id.length > 100) throw new Error('Invalid Mastodon account identifier');
  return id;
}

export function mastodonHostOf(channelId: string): string | null {
  const match = /^mastodon:[A-Za-z0-9_-]{1,64}@([a-z0-9.-]{3,253})$/.exec(channelId);
  return match ? match[1] : null;
}
