/**
 * Tumblr OAuth 2.0 (authorization code with refresh tokens), see https://github.com/tumblr/docs/blob/master/api.md#oauth2-authorization
 * Access tokens are short lived (the docs show expires_in 2520 seconds); each refresh returns a new refresh token.
 */
import { z } from 'zod';
import { SocialApiError } from './api';
import type { SocialIdentity } from './oauth-api';

type Client = { clientId: string; clientSecret: string };

export const TUMBLR_CALLBACK = 'https://tubeforge.co/api/v1/auth/tumblr/callback';
/** basic reads the account, write creates posts, offline_access returns the refresh token. */
export const TUMBLR_SCOPES = ['basic', 'write', 'offline_access'];
export const TUMBLR_API = 'https://api.tumblr.com/v2/';
/** Tumblr requires a User-Agent and expects the same value on every request. */
export const TUMBLR_USER_AGENT = 'TubeForge-AutoPost/1.0';

/** A definite HTTP answer from Tumblr. The message holds only the API path, the status and the numeric subcode. */
export class TumblrApiError extends Error {
  constructor(readonly status: number, readonly subcode: number | null, readonly step: string) {
    super(`Tumblr ${step} returned HTTP ${status}${subcode ? ` (${subcode})` : ''}`);
    this.name = 'TumblrApiError';
  }
}

/** The first numeric error code of a Tumblr error body ({ meta, errors: [{ code }] }). */
export async function tumblrSubcode(response: Response): Promise<number | null> {
  const body = await response.json().catch(() => null) as { errors?: { code?: unknown }[] } | null;
  const code = Array.isArray(body?.errors) ? body.errors[0]?.code : undefined;
  return typeof code === 'number' && Number.isInteger(code) ? code : null;
}

export function tumblrAuthorizationUrl(clientId: string, state: string) {
  if (!clientId || !state) throw new Error('Missing Tumblr connection context');
  const url = new URL('https://www.tumblr.com/oauth2/authorize');
  url.search = new URLSearchParams({ client_id: clientId, response_type: 'code', scope: TUMBLR_SCOPES.join(' '),
    state, redirect_uri: TUMBLR_CALLBACK }).toString();
  return url.toString();
}

const Token = z.object({
  access_token: z.string().min(1), expires_in: z.number().positive(), token_type: z.string().regex(/^bearer$/i).optional(),
  scope: z.string().optional(), refresh_token: z.string().min(1).optional(),
});

async function tokenRequest(client: Client, params: Record<string, string>) {
  const response = await fetch(TUMBLR_API + 'oauth2/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'User-Agent': TUMBLR_USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: client.clientId, client_secret: client.clientSecret }),
  });
  if (!response.ok) throw new TumblrApiError(response.status, await tumblrSubcode(response), '/v2/oauth2/token');
  const token = Token.parse(await response.json());
  // Posting needs write; without offline_access there is no refresh token and the channel would stop within the hour.
  const scope = token.scope ?? TUMBLR_SCOPES.join(' ');
  if (!scope.split(/[ ,]+/).includes('write') || !token.refresh_token) throw new SocialApiError('auth', false, false, 'scope_missing');
  return { accessToken: token.access_token, refreshToken: token.refresh_token, scope,
    expiresAt: Math.floor(Date.now() / 1000) + Math.floor(token.expires_in) };
}

const Blog = z.object({
  name: z.string().regex(/^[A-Za-z0-9-]{1,64}$/), uuid: z.string().optional(), title: z.string().optional(),
  primary: z.boolean().optional(), type: z.string().optional(),
  avatar: z.array(z.object({ width: z.number().optional(), url: z.string().url() })).optional(),
});
const UserInfo = z.object({ response: z.object({ user: z.object({ blogs: z.array(Blog) }) }) });

/** The primary blog is where Auto Post publishes; a private primary blog would hide every post, so it is refused. */
export function primaryBlog(blogs: z.infer<typeof Blog>[]) {
  const blog = blogs.find(b => b.primary === true);
  if (!blog || !blog.uuid || !/^t:[A-Za-z0-9_-]{8,64}$/.test(blog.uuid) || blog.type === 'private') return null;
  const avatar = [...(blog.avatar ?? [])].filter(a => a.url.startsWith('https://'))
    .sort((a, b) => Math.abs((a.width ?? 0) - 128) - Math.abs((b.width ?? 0) - 128))[0]?.url;
  return { uuid: blog.uuid, name: blog.name,
    // The avatar route answers unsigned requests with the image itself, so it works as an image URL.
    thumbnail: avatar ?? `${TUMBLR_API}blog/${encodeURIComponent(blog.uuid)}/avatar/128` };
}

export async function tumblrPrimaryBlog(accessToken: string) {
  const response = await fetch(TUMBLR_API + 'user/info', {
    redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { Authorization: 'Bearer ' + accessToken, 'User-Agent': TUMBLR_USER_AGENT },
  });
  if (!response.ok) throw new TumblrApiError(response.status, await tumblrSubcode(response), '/v2/user/info');
  return primaryBlog(UserInfo.parse(await response.json()).response.user.blogs);
}

/** Exchanges the code, then names the channel after the person's primary blog. */
export async function exchangeTumblrCode(client: Client, code: string): Promise<SocialIdentity> {
  if (!client.clientId || !client.clientSecret || !code) throw new Error('Incomplete Tumblr authorization');
  const token = await tokenRequest(client, { grant_type: 'authorization_code', code, redirect_uri: TUMBLR_CALLBACK });
  const blog = await tumblrPrimaryBlog(token.accessToken);
  if (!blog) throw new Error('tumblr_no_blog');
  return { remoteId: blog.uuid, title: blog.name, thumbnail: blog.thumbnail, accessToken: token.accessToken,
    refreshToken: token.refreshToken, expiresAt: token.expiresAt, scope: token.scope };
}

/** Single-use refresh: the answer carries the next refresh token, which must replace the stored one. */
export async function refreshTumblrToken(client: Client, refreshToken: string) {
  if (!client.clientId || !client.clientSecret || !refreshToken) throw new Error('Incomplete Tumblr renewal');
  return tokenRequest(client, { grant_type: 'refresh_token', refresh_token: refreshToken });
}
