/**
 * Blogger through Google OAuth 2.0 for web server apps, authorization code with PKCE and offline access:
 * https://developers.google.com/identity/protocols/oauth2/web-server and https://developers.google.com/blogger/docs/3.0/using
 * The client is the separate "Auto Post Blogger" Google Cloud project (AUTOPOST_BLOGGER_CLIENT_ID and _SECRET), never the
 * YouTube client. Access tokens live about an hour; the refresh token stays the same across refreshes.
 */
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { SocialApiError } from './api';
import type { SocialIdentity } from './oauth-api';

type Client = { clientId: string; clientSecret: string };

export const BLOGGER_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
export const BLOGGER_TOKEN = 'https://oauth2.googleapis.com/token';
export const BLOGGER_REVOKE = 'https://oauth2.googleapis.com/revoke';
export const BLOGGER_CALLBACK = 'https://tubeforge.co/api/v1/auth/blogger/callback';
export const BLOGGER_API = 'https://www.googleapis.com/blogger/v3/';
/** Manages the person's blogs: lists them and creates posts. The only scope asked for. */
export const BLOGGER_SCOPE = 'https://www.googleapis.com/auth/blogger';
/** Blog ids are decimal numbers (for example 2399953). */
export const BLOGGER_BLOG_ID = /^\d{1,24}$/;
export const BLOGGER_VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;

/** A definite HTTP answer from Google. The message holds only the step, the status and the error reason identifier. */
export class BloggerApiError extends Error {
  readonly reason: string | null;
  constructor(readonly status: number, reason: unknown, readonly step: string) {
    const code = typeof reason === 'string' && /^[A-Za-z_]{1,40}$/.test(reason) ? reason : null;
    super(`Blogger ${step} returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'BloggerApiError';
    this.reason = code;
  }
}

/**
 * The reason identifier of a Google error body: { error: "invalid_grant" } from the token routes, or
 * { error: { errors: [{ reason }], status } } from the Blogger API. Messages are never kept: they may quote input.
 */
export async function googleReason(response: Response): Promise<string | null> {
  const body = await response.json().catch(() => null) as { error?: unknown } | null;
  const error = body?.error;
  if (typeof error === 'string') return error;
  if (!error || typeof error !== 'object') return null;
  const { errors, status } = error as { errors?: { reason?: unknown }[]; status?: unknown };
  const reason = Array.isArray(errors) ? errors[0]?.reason : undefined;
  return typeof reason === 'string' ? reason : typeof status === 'string' ? status : null;
}

/** RFC 7636 S256: the verifier stays on our server (sealed in the connection state), Google sees only the challenge. */
export function bloggerPkce() {
  const verifier = randomBytes(48).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier, 'ascii').digest('base64url') };
}

/** access_type=offline returns a refresh token; prompt=consent returns it again when the person connects a second time. */
export function bloggerAuthorizationUrl(clientId: string, state: string, challenge: string) {
  if (!clientId || !/^[A-Za-z0-9_-]{32,500}$/.test(state) || !challenge) throw new Error('Missing Blogger connection context');
  const url = new URL(BLOGGER_AUTHORIZE);
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: BLOGGER_CALLBACK, response_type: 'code',
    scope: BLOGGER_SCOPE, access_type: 'offline', prompt: 'consent', state,
    code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  return url.toString();
}

const Token = z.object({
  access_token: z.string().min(1), expires_in: z.number().positive(), refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(), token_type: z.string().regex(/^bearer$/i).optional(),
});

async function tokenRequest(client: Client, params: Record<string, string>) {
  const response = await fetch(BLOGGER_TOKEN, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: client.clientId, client_secret: client.clientSecret }),
  });
  if (!response.ok) throw new BloggerApiError(response.status, await googleReason(response), 'oauth2/token');
  const token = Token.parse(await response.json());
  const scope = token.scope ?? '';
  if (!scope.split(/[ ,]+/).includes(BLOGGER_SCOPE)) throw new SocialApiError('auth', false, false, 'scope_missing');
  return { accessToken: token.access_token, refreshToken: token.refresh_token ?? null, scope,
    expiresAt: Math.floor(Date.now() / 1000) + Math.floor(token.expires_in) };
}

const Blog = z.object({ id: z.string(), name: z.string().optional(), url: z.string().optional(), status: z.string().optional() });
const BlogList = z.object({ items: z.array(Blog).optional() });

/** Blogs the person may post to (Blogger lists those with author or admin rights); deleted blogs are skipped. */
export async function bloggerBlogs(accessToken: string) {
  const response = await fetch(BLOGGER_API + 'users/self/blogs', {
    redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { Authorization: 'Bearer ' + accessToken },
  });
  if (!response.ok) throw new BloggerApiError(response.status, await googleReason(response), '/users/self/blogs');
  return (BlogList.parse(await response.json()).items ?? [])
    .filter(blog => BLOGGER_BLOG_ID.test(blog.id) && (!blog.status || blog.status === 'LIVE'))
    .map(blog => ({ id: blog.id, name: (blog.name?.trim() || blog.url?.replace(/^https?:\/\//, '').replace(/\/$/, '') || 'Blogger').slice(0, 100) }));
}

/** Exchanges the code with its PKCE verifier, then lists the blogs: every blog becomes a channel with the same grant. */
export async function exchangeBloggerCode(client: Client, input: { code: string; verifier: string }): Promise<SocialIdentity[]> {
  if (!client.clientId || !client.clientSecret || !input.code || !BLOGGER_VERIFIER.test(input.verifier)) {
    throw new Error('Incomplete Blogger authorization');
  }
  const token = await tokenRequest(client, { grant_type: 'authorization_code', code: input.code, redirect_uri: BLOGGER_CALLBACK,
    code_verifier: input.verifier });
  // Without a refresh token the channel would stop within the hour.
  if (!token.refreshToken) throw new SocialApiError('auth', false, false, 'scope_missing');
  const blogs = await bloggerBlogs(token.accessToken);
  if (!blogs.length) throw new Error('blogger_no_blog');
  return blogs.map(blog => ({ remoteId: blog.id, title: blog.name, thumbnail: null, accessToken: token.accessToken,
    refreshToken: token.refreshToken, expiresAt: token.expiresAt, scope: token.scope }));
}

/** Google keeps the refresh token; an answer that carries a new one replaces it. */
export async function refreshBloggerToken(client: Client, refreshToken: string) {
  if (!client.clientId || !client.clientSecret || !refreshToken) throw new Error('Incomplete Blogger renewal');
  return tokenRequest(client, { grant_type: 'refresh_token', refresh_token: refreshToken });
}

/** Revokes the grant at Google (every token of it). 400 means it was already revoked or expired. */
export async function revokeBloggerToken(token: string): Promise<boolean> {
  try {
    const response = await fetch(BLOGGER_REVOKE, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }),
    });
    return response.ok || response.status === 400;
  } catch {
    return false;
  }
}
