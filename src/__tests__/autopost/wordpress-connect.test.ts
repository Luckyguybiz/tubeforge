// @vitest-environment node
/** Connecting a WordPress.com blog from the phone app: OAuth2 with the blog picked on the authorize screen. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CHALLENGE, finishInApp } from './connect-confirm-helper';

const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(),
  tokens: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() }, key: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect,
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: start } = await import('@/app/api/v1/auth/wordpress/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/wordpress/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken } = await import('@/lib/autopost/social/security');
const { openProfile } = await import('@/lib/autopost/social/instance-profile');
const { WordpressProfile } = await import('@/lib/autopost/social/wordpress-oauth');

const request = (body: object = { redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', codeChallenge: APP_CHALLENGE }) =>
  new Request('https://tubeforge.co/api/v1/auth/wordpress/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const SITE = { ID: 123456789, name: 'Daily Clips', URL: 'https://dailyclips.wordpress.com', is_private: false,
  icon: { img: 'https://secure.gravatar.com/blavatar/abc' }, capabilities: { publish_posts: true, upload_files: true },
  options: { allowed_file_types: ['jpg', 'png', 'mp4', 'mov'], max_upload_size: 1_073_741_824 } };
const wordpress = (site: object = SITE) => vi.fn()
  .mockResolvedValueOnce(Response.json({ access_token: 'wp-at', token_type: 'bearer', blog_id: '123456789', blog_url: 'https://dailyclips.wordpress.com' }))
  .mockResolvedValueOnce(Response.json(site));
async function parkedConnection(code = 'wp-code') {
  const res = await start(request());
  const state = new URL((await res.json()).authorizationUrl).searchParams.get('state')!;
  return callback(new Request(`https://tubeforge.co/api/v1/auth/wordpress/callback?code=${code}&state=${state}`));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_WORDPRESS_CLIENT_ID', '98765');
  vi.stubEnv('AUTOPOST_WORDPRESS_CLIENT_SECRET', 'wp-secret');
  vi.stubEnv('AUTOPOST_WORDPRESS_PUBLIC', '');
  vi.stubEnv('AUTOPOST_UNBOUND_CONNECT', '');
  m.user.mockResolvedValue({ userId: 'owner', apiKeyId: 'key-1' });
  m.limit.mockResolvedValue({ success: true });
  let row: { token: string; identifier: string; expires: Date } | null = null;
  m.tokens.create.mockImplementation(async ({ data }) => { row = data; });
  m.tokens.findUnique.mockImplementation(async ({ where }) => row?.token === where.token ? row : null);
  m.tokens.deleteMany.mockImplementation(async () => { const count = row ? 1 : 0; row = null; return { count }; });
  m.key.mockResolvedValue({ id: 'key-1' });
  m.channel.findUnique.mockResolvedValue(null);
  m.account.findUnique.mockResolvedValue(null);
  m.reconnect.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('connecting WordPress.com from the phone app', () => {
  it('fails cleanly without the client keys, and stays with testers until AUTOPOST_WORDPRESS_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_WORDPRESS_CLIENT_SECRET', '');
    const closed = await start(request());
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'wordpress', available: false });

    vi.stubEnv('AUTOPOST_WORDPRESS_CLIENT_SECRET', 'wp-secret');
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    expect((await start(request())).status).toBe(503);
    vi.stubEnv('AUTOPOST_WORDPRESS_PUBLIC', 'true');
    expect((await start(request())).status).toBe(200);
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'wordpress', available: true });
  });

  it('starts bound only and opens the authorize screen without a scope, so the token is for one picked blog', async () => {
    expect((await start(request({ redirectUri: 'autopost://channels' }))).status).toBe(426);
    const url = new URL((await (await start(request())).json()).authorizationUrl);
    expect(url.origin + url.pathname).toBe('https://public-api.wordpress.com/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: '98765', response_type: 'code', state: expect.stringMatching(/^[a-f0-9]{64}$/),
      redirect_uri: 'https://tubeforge.co/api/v1/auth/wordpress/callback' });
  });

  it('connects the blog named in the token answer, with a sealed token and the site limits', async () => {
    const parked = await parkedConnection();
    const fetcher = wordpress();
    vi.stubGlobal('fetch', fetcher);
    expect(await finishInApp(parked)).toEqual({ status: 'ok', channelId: 'wordpress:123456789', count: '1' });
    const [tokenUrl, tokenInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe('https://public-api.wordpress.com/oauth2/token');
    expect(Object.fromEntries(new URLSearchParams(String(tokenInit.body)))).toEqual({ client_id: '98765', client_secret: 'wp-secret',
      code: 'wp-code', grant_type: 'authorization_code', redirect_uri: 'https://tubeforge.co/api/v1/auth/wordpress/callback' });
    expect(fetcher.mock.calls[1][0]).toBe('https://public-api.wordpress.com/rest/v1.1/sites/123456789');
    expect((fetcher.mock.calls[1][1] as RequestInit).headers).toEqual({ Authorization: 'Bearer wp-at' });
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({
      id: 'wordpress:123456789', platform: 'WORDPRESS', title: 'Daily Clips', thumbnail: 'https://secure.gravatar.com/blavatar/abc' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_wordpress', providerAccountId: 'wordpress:123456789', session_state: '98765',
      refresh_token: null, expires_at: null });
    expect(openToken(saved.access_token, 'owner:wordpress:wordpress:123456789:access')).toBe('wp-at');
    expect(openProfile(WordpressProfile, 'owner', 'wordpress', 'wordpress:123456789', saved.id_token))
      .toEqual({ blogId: '123456789', extensions: ['jpg', 'png', 'mp4', 'mov'], maxBytes: 1_073_741_824 });
  });

  it('does not offer a private site or a role that cannot publish', async () => {
    for (const site of [{ ...SITE, is_private: true }, { ...SITE, capabilities: { publish_posts: false, upload_files: true } }]) {
      const parked = await parkedConnection();
      vi.stubGlobal('fetch', wordpress(site));
      expect(await finishInApp(parked)).toEqual({ status: 'error', reason: 'social_no_channel' });
    }
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('reports a declined consent without calling WordPress.com', async () => {
    const res = await start(request());
    const state = new URL((await res.json()).authorizationUrl).searchParams.get('state')!;
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const back = await callback(new Request(`https://tubeforge.co/api/v1/auth/wordpress/callback?error=access_denied&state=${state}`));
    expect(Object.fromEntries(new URL(back.headers.get('location')!).searchParams)).toEqual({ status: 'error', reason: 'cancelled' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
