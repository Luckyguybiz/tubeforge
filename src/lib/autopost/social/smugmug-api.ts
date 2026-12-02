/**
 * SmugMug API v2 with OAuth 1.0a (HMAC-SHA1), see https://api.smugmug.com/api/v2/doc/tutorial/authorization.html
 * Request tokens live 5 minutes and work once; access tokens never expire unless the person revokes them. Auto Post asks
 * for Access=Full (private albums too) and Permissions=Add (upload, create the album), not Modify.
 * The connection state is the request token itself (like the Misskey session): SmugMug sends back oauth_token and
 * oauth_verifier, and the request token secret waits sealed in the stored state.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { SocialApiError } from './api';
import type { SocialIdentity } from './oauth-api';
import { oauth1Header, type OAuth1Client, type OAuth1Token } from './oauth1';

export const SMUGMUG_PROVIDER = 'autopost_smugmug';
export const SMUGMUG_CALLBACK = 'https://tubeforge.co/api/v1/auth/smugmug/callback';
export const SMUGMUG_OAUTH = 'https://api.smugmug.com/services/oauth/1.0a/';
export const SMUGMUG_API = 'https://api.smugmug.com';
export const SMUGMUG_UPLOAD = 'https://upload.smugmug.com/';
export const SMUGMUG_SCOPE = 'Access=Full Permissions=Add';
/** The album every post goes to, found by its address or created once per account. */
export const SMUGMUG_ALBUM_NAME = 'Auto Post Scheduler';
export const SMUGMUG_ALBUM_URL_NAME = 'Auto-Post-Scheduler';
/** Request tokens are 32 letters and digits today; a little room either way. */
export const SMUGMUG_REQUEST_TOKEN = /^[A-Za-z0-9]{16,64}$/;
/** SmugMug nicknames: letters, digits and hyphens. */
export const SMUGMUG_NICKNAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,59}$/;
export const SMUGMUG_ALBUM_URI = /^\/api\/v2\/album\/[A-Za-z0-9]{3,20}$/;

/** A definite HTTP answer from SmugMug. The message holds only the step and the status, never URLs or tokens. */
export class SmugmugApiError extends Error {
  constructor(readonly status: number, readonly step: string) {
    super(`SmugMug ${step} returned HTTP ${status}`);
    this.name = 'SmugmugApiError';
  }
}

/** The pending sign-in kept sealed server side: the request token and its secret. */
export const SmugmugPendingSchema = z.object({
  token: z.string().regex(SMUGMUG_REQUEST_TOKEN), secret: z.string().min(16).max(256),
}).strict();
export type SmugmugPending = z.infer<typeof SmugmugPendingSchema>;

/** What a SmugMug channel keeps next to its tokens (sealed in id_token, instance-profile.ts). */
export const SmugmugProfile = z.object({
  nickName: z.string().regex(SMUGMUG_NICKNAME),
  albumUri: z.string().regex(SMUGMUG_ALBUM_URI).nullable(),
  albumUrl: z.string().url().nullable(),
}).strict();
export type SmugmugProfile = z.infer<typeof SmugmugProfile>;

/** A short fingerprint of the API key, stored instead of the key itself to notice a changed key. */
export function smugmugKeyId(client: OAuth1Client): string {
  return 'smugmug:' + createHash('sha256').update(client.key).digest('hex').slice(0, 16);
}

async function oauthStep(client: OAuth1Client, step: 'getRequestToken' | 'getAccessToken', token: OAuth1Token | null,
  oauth: Record<string, string>) {
  const url = SMUGMUG_OAUTH + step;
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { Authorization: oauth1Header({ method: 'POST', url, client, token, oauth }) },
  });
  if (!response.ok) throw new SmugmugApiError(response.status, '/services/oauth/1.0a/' + step);
  const answer = new URLSearchParams(await response.text());
  const result = { token: answer.get('oauth_token') ?? '', secret: answer.get('oauth_token_secret') ?? '' };
  if (!/^[A-Za-z0-9]{8,256}$/.test(result.token) || !/^[A-Za-z0-9]{8,256}$/.test(result.secret)) {
    throw new SmugmugApiError(502, '/services/oauth/1.0a/' + step + ' answer');
  }
  return { ...result, callbackConfirmed: answer.get('oauth_callback_confirmed') === 'true' };
}

/** Step one: a request token bound to our callback. */
export async function smugmugRequestToken(client: OAuth1Client): Promise<SmugmugPending> {
  const answer = await oauthStep(client, 'getRequestToken', null, { oauth_callback: SMUGMUG_CALLBACK });
  // OAuth 1.0a: without the confirmation the provider ignored our callback, and the verifier would never reach us.
  if (!answer.callbackConfirmed || !SMUGMUG_REQUEST_TOKEN.test(answer.token)) throw new SmugmugApiError(502, '/services/oauth/1.0a/getRequestToken answer');
  return { token: answer.token, secret: answer.secret };
}

export function smugmugAuthorizationUrl(requestToken: string) {
  if (!SMUGMUG_REQUEST_TOKEN.test(requestToken)) throw new Error('Missing SmugMug connection context');
  const url = new URL(SMUGMUG_OAUTH + 'authorize');
  url.search = new URLSearchParams({ oauth_token: requestToken, Access: 'Full', Permissions: 'Add' }).toString();
  return url.toString();
}

/** Header values are bytes: UTF-8 text goes as its bytes, one line, without control characters. */
export function smugmugHeaderText(text: string): string {
  const line = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return Buffer.from(line, 'utf8').toString('latin1');
}

/** One signed JSON request to the API (never the uploader). */
export async function smugmugCall<T>(client: OAuth1Client, token: OAuth1Token, method: 'GET' | 'POST', path: string, schema: z.ZodType<T>,
  body?: object): Promise<T> {
  if (!path.startsWith('/api/v2/') && !path.startsWith('/api/v2!')) throw new Error('Unexpected SmugMug path');
  const url = SMUGMUG_API + path;
  const response = await fetch(url, {
    method, redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { Authorization: oauth1Header({ method, url, client, token }), Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  // Only the path without its query goes into the message: it names the step.
  if (!response.ok) throw new SmugmugApiError(response.status, path.split('?')[0].replace(/\/(node|album|user)\/[^/!?]+/, '/$1/:id'));
  return schema.parse(await response.json());
}

/** A link in Uris: an object with Uri by default, a plain string with some verbosity settings. */
const Link = z.union([z.string(), z.object({ Uri: z.string() }).passthrough()]).transform(v => typeof v === 'string' ? v : v.Uri);

const AuthUser = z.object({ Response: z.object({ User: z.object({
  NickName: z.string().regex(SMUGMUG_NICKNAME), Name: z.string().nullish(), WebUri: z.string().nullish(),
  Uris: z.object({ Node: Link.optional() }).passthrough().optional(),
}).passthrough() }).passthrough() });

const NodeEntry = z.object({
  Type: z.string(), UrlName: z.string().nullish(), WebUri: z.string().nullish(),
  Uris: z.object({ Album: Link.optional() }).passthrough().optional(),
}).passthrough();
const Children = z.object({ Response: z.object({ Node: z.array(NodeEntry).optional(),
  Pages: z.object({ NextPage: z.string().nullish() }).passthrough().optional() }).passthrough() });
const CreatedNode = z.object({ Response: z.object({ Node: NodeEntry }).passthrough() });
const AlbumAnswer = z.object({ Response: z.object({ Album: z.object({ Uri: z.string(), WebUri: z.string().nullish() }).passthrough() }).passthrough() });

const webUrl = (value: string | null | undefined) => value && /^https:\/\/[^\s]+$/.test(value) ? value : null;

function albumOf(node: z.infer<typeof NodeEntry>) {
  const uri = node.Type === 'Album' ? node.Uris?.Album : undefined;
  return uri && SMUGMUG_ALBUM_URI.test(uri) ? { albumUri: uri, albumUrl: webUrl(node.WebUri) } : null;
}

/** The person's account: nickname, display name and root folder node. */
export async function smugmugAuthUser(client: OAuth1Client, token: OAuth1Token) {
  const user = (await smugmugCall(client, token, 'GET', '/api/v2!authuser', AuthUser)).Response.User;
  const node = user.Uris?.Node;
  return { nickName: user.NickName, name: user.Name?.trim() || null, webUri: webUrl(user.WebUri),
    rootNode: node && /^\/api\/v2\/node\/[A-Za-z0-9]{3,20}$/.test(node) ? node : null };
}

/**
 * The "Auto Post Scheduler" album at the top of the person's site: found by its address, otherwise created as a public
 * album (every network here publishes publicly). An account without a root folder node cannot hold it.
 */
export async function ensureSmugmugAlbum(client: OAuth1Client, token: OAuth1Token, rootNode: string | null) {
  if (!rootNode) throw new SocialApiError('rejected', false, false, 'smugmug_no_album');
  const find = async () => {
    let path: string | null = `${rootNode}!children?count=100`;
    for (let page = 0; path && page < 10; page++) {
      const answer: z.infer<typeof Children> = await smugmugCall(client, token, 'GET', path, Children);
      const found = (answer.Response.Node ?? []).find(node => node.UrlName === SMUGMUG_ALBUM_URL_NAME && albumOf(node));
      if (found) return albumOf(found);
      const next = answer.Response.Pages?.NextPage;
      path = next && next.startsWith(rootNode + '!children') ? next : null;
    }
    return null;
  };
  const existing = await find();
  if (existing) return existing;
  try {
    const created = await smugmugCall(client, token, 'POST', `${rootNode}!children`, CreatedNode,
      { Type: 'Album', Name: SMUGMUG_ALBUM_NAME, UrlName: SMUGMUG_ALBUM_URL_NAME, Privacy: 'Public' });
    const album = albumOf(created.Response.Node);
    if (album) return album;
  } catch (error) {
    // 409: an album with this address appeared meanwhile; anything else definite means SmugMug refused the album.
    if (!(error instanceof SmugmugApiError && error.status === 409)) {
      if (error instanceof SmugmugApiError && (error.status === 401 || error.status === 403)) {
        throw new SocialApiError('rejected', false, false, 'smugmug_album_refused');
      }
      throw error;
    }
  }
  const raced = await find();
  if (!raced) throw new SocialApiError('rejected', false, false, 'smugmug_no_album');
  return raced;
}

/** True when the stored album still exists; false only for a definite 404. */
export async function smugmugAlbumExists(client: OAuth1Client, token: OAuth1Token, albumUri: string) {
  try { await smugmugCall(client, token, 'GET', albumUri, AlbumAnswer); return true; }
  catch (error) {
    if (error instanceof SmugmugApiError && error.status === 404) return false;
    throw error;
  }
}

/** Exchanges the verifier, then names the channel after the account and finds or creates its album. */
export async function exchangeSmugmugVerifier(client: OAuth1Client, pending: SmugmugPending, verifier: string)
  : Promise<SocialIdentity & { profile: SmugmugProfile }> {
  if (!client.key || !client.secret || !verifier || verifier.length > 256) throw new Error('Incomplete SmugMug authorization');
  const access = await oauthStep(client, 'getAccessToken', { token: pending.token, secret: pending.secret }, { oauth_verifier: verifier });
  const token = { token: access.token, secret: access.secret };
  const user = await smugmugAuthUser(client, token);
  const album = await ensureSmugmugAlbum(client, token, user.rootNode);
  return {
    remoteId: user.nickName, title: user.nickName, thumbnail: null,
    // OAuth 1.0a has no refresh token: the token secret is stored in its place, sealed the same way.
    accessToken: access.token, refreshToken: access.secret, expiresAt: null, scope: SMUGMUG_SCOPE,
    profile: { nickName: user.nickName, ...album },
  };
}
