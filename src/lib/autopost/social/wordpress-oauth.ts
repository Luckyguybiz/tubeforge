/**
 * WordPress.com OAuth2 (https://developer.wordpress.com/docs/oauth2/). Without a scope the token is for one blog: the
 * authorize screen lets the person pick the site, and the token answer names it (blog_id, blog_url). The channel is
 * that blog. Tokens from the code flow carry no expiry and there is no refresh token; a revoked token answers 401.
 */
import { z } from 'zod';
import { SocialApiError } from './api';
import type { SocialIdentity } from './oauth-api';

type Client = { clientId: string; clientSecret: string };

export const WORDPRESS_PROVIDER = 'autopost_wordpress';
export const WORDPRESS_CALLBACK = 'https://tubeforge.co/api/v1/auth/wordpress/callback';
export const WORDPRESS_API = 'https://public-api.wordpress.com/rest/v1.1/';

/** A definite HTTP answer. The message holds only the step, the status and WordPress.com's error word. */
export class WordpressApiError extends Error {
  constructor(readonly status: number, readonly error: string, readonly step: string) {
    super(`WordPress.com ${step} returned HTTP ${status}${error ? ` (${error})` : ''}`);
    this.name = 'WordpressApiError';
  }
}

export async function wordpressErrorWord(response: Response): Promise<string> {
  const body = await response.json().catch(() => null) as { error?: unknown } | null;
  return typeof body?.error === 'string' && /^[a-z0-9_]{1,60}$/i.test(body.error) ? body.error : '';
}

export function wordpressAuthorizationUrl(clientId: string, state: string): string {
  if (!clientId || !state) throw new Error('Missing WordPress.com connection context');
  const url = new URL('https://public-api.wordpress.com/oauth2/authorize');
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: WORDPRESS_CALLBACK, response_type: 'code', state }).toString();
  return url.toString();
}

const Token = z.object({
  access_token: z.string().min(1).max(4096), token_type: z.string().regex(/^bearer$/i).optional(),
  blog_id: z.union([z.string(), z.number().int()]).transform(String), blog_url: z.string().max(2000).optional(), scope: z.string().optional(),
}).passthrough();

/** Undocumented members are optional: their absence only means the check is left to the upload. */
const Site = z.object({
  ID: z.number().int().positive(),
  name: z.string().max(500).optional(),
  URL: z.string().max(2000).optional(),
  is_private: z.boolean().optional(),
  icon: z.object({ img: z.string().max(2000).optional() }).passthrough().nullable().optional(),
  capabilities: z.object({ publish_posts: z.boolean().optional(), upload_files: z.boolean().optional() }).passthrough().optional(),
  options: z.object({
    allowed_file_types: z.array(z.string().max(20)).max(200).optional(),
    max_upload_size: z.union([z.number(), z.boolean()]).optional(),
  }).passthrough().nullable().optional(),
}).passthrough();

export const WordpressProfile = z.object({
  blogId: z.string().regex(/^\d{1,20}$/),
  /** File extensions the site accepts (options.allowed_file_types); null when not announced. */
  extensions: z.array(z.string().max(20)).max(200).nullable(),
  /** options.max_upload_size in bytes; null when not announced. */
  maxBytes: z.number().int().positive().nullable(),
}).strict();
export type WordpressProfile = z.infer<typeof WordpressProfile>;

export type WordpressIdentity = SocialIdentity & { profile: WordpressProfile };

export async function wordpressSite(token: string, blogId: string) {
  const response = await fetch(`${WORDPRESS_API}sites/${encodeURIComponent(blogId)}`, {
    redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { Authorization: 'Bearer ' + token },
  });
  if (!response.ok) throw new WordpressApiError(response.status, await wordpressErrorWord(response), '/sites/:site');
  return Site.parse(await response.json());
}

/**
 * Exchanges the code for the blog the person picked. A private site, or a role that cannot publish posts or upload
 * files, is not offered (null): every post would fail or stay hidden.
 */
export async function exchangeWordpressCode(client: Client, code: string): Promise<WordpressIdentity | null> {
  if (!client.clientId || !client.clientSecret || !code) throw new Error('Incomplete WordPress.com authorization');
  const response = await fetch('https://public-api.wordpress.com/oauth2/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, code,
      grant_type: 'authorization_code', redirect_uri: WORDPRESS_CALLBACK }),
  });
  if (!response.ok) throw new WordpressApiError(response.status, await wordpressErrorWord(response), '/oauth2/token');
  const token = Token.parse(await response.json());
  // A global token (blog_id 0) is not tied to one site; we never ask for it.
  if (!/^[1-9]\d{0,19}$/.test(token.blog_id)) throw new SocialApiError('auth', false, false, 'scope_missing');
  const site = await wordpressSite(token.access_token, token.blog_id);
  if (String(site.ID) !== token.blog_id) throw new SocialApiError('invalid_response');
  if (site.is_private || site.capabilities?.publish_posts === false || site.capabilities?.upload_files === false) return null;
  const host = URL.parse(site.URL ?? token.blog_url ?? '')?.hostname ?? '';
  const icon = site.icon?.img?.startsWith('https://') ? site.icon.img : null;
  const max = site.options?.max_upload_size;
  return {
    remoteId: token.blog_id, title: (site.name?.trim() || host || 'WordPress.com').slice(0, 200), thumbnail: icon,
    accessToken: token.access_token, refreshToken: null, expiresAt: null, scope: token.scope ?? 'site',
    profile: {
      blogId: token.blog_id,
      extensions: site.options?.allowed_file_types?.map(ext => ext.toLowerCase()) ?? null,
      maxBytes: typeof max === 'number' && Number.isSafeInteger(max) && max > 0 ? max : null,
    },
  };
}

/** A WordPress.com channel is the blog: wordpress:<blog id>. */
export function wordpressChannelId(blogId: string): string {
  if (!/^[1-9]\d{0,19}$/.test(blogId)) throw new Error('Invalid WordPress.com blog identifier');
  return 'wordpress:' + blogId;
}
