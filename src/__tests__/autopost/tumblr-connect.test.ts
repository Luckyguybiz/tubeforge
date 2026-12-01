// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tapOnConfirmPage } from './connect-confirm-helper';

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

const { POST: start } = await import('@/app/api/v1/auth/tumblr/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/tumblr/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken } = await import('@/lib/autopost/social/security');

const UUID = 't:0aY0xL2Fi1OFJg4YxpmegQ';
const request = (body: object = { redirectUri: 'autopost://channels', timezone: 'Asia/Almaty' }) =>
  new Request('https://tubeforge.co/api/v1/auth/tumblr/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const tumblr = (blogs: object[]) => vi.fn()
  .mockResolvedValueOnce(Response.json({ access_token: 'at-1', refresh_token: 'rt-1', expires_in: 2520, scope: 'write offline_access', token_type: 'bearer' }))
  .mockResolvedValueOnce(Response.json({ meta: { status: 200 }, response: { user: { name: 'me', blogs } } }));
async function startedState() {
  const res = await start(request());
  expect(res.status).toBe(200);
  return new URL((await res.json()).authorizationUrl).searchParams.get('state')!;
}
const query = (redirect: Response) => Object.fromEntries(new URL(redirect.headers.get('location')!).searchParams);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_ID', 'consumer-key');
  vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_SECRET', 'consumer-secret');
  vi.stubEnv('AUTOPOST_TUMBLR_PUBLIC', '');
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

describe('connecting Tumblr from the phone app', () => {
  it('stays closed to people outside the test group until AUTOPOST_TUMBLR_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await start(request());
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'tumblr', available: false });
    expect(m.tokens.create).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_TUMBLR_PUBLIC', 'true');
    expect((await start(request())).status).toBe(200);
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'tumblr', available: true });
  });

  it('stays closed without the consumer key and secret, even for testers', async () => {
    vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_SECRET', '');
    expect((await start(request())).status).toBe(503);
  });

  it('rate limits and validates the return address', async () => {
    expect((await start(request({ redirectUri: 'https://evil.example/' }))).status).toBe(400);
    m.limit.mockResolvedValue({ success: false });
    expect((await start(request())).status).toBe(429);
  });

  it('opens the Tumblr consent page, then stores the primary blog with sealed tokens', async () => {
    const res = await start(request());
    const url = new URL((await res.json()).authorizationUrl);
    expect(url.origin + url.pathname).toBe('https://www.tumblr.com/oauth2/authorize');
    expect(url.searchParams.get('client_id')).toBe('consumer-key');
    const state = url.searchParams.get('state')!;
    expect(state).toMatch(/^[a-f0-9]{64}$/);

    vi.stubGlobal('fetch', tumblr([{ name: 'main-blog', uuid: UUID, primary: true, type: 'public' }]));
    const back = await tapOnConfirmPage(await callback(new Request(`https://tubeforge.co/api/v1/auth/tumblr/callback?code=c-1&state=${state}`)));
    expect(back.headers.get('location')!.split('?')[0]).toBe('autopost://channels');
    expect(query(back)).toEqual({ status: 'ok', channelId: 'tumblr:' + UUID, count: '1' });
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ id: 'tumblr:' + UUID, platform: 'TUMBLR', title: 'main-blog' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_tumblr', providerAccountId: 'tumblr:' + UUID, session_state: 'consumer-key',
      token_type: 'Bearer', scope: 'write offline_access' });
    const context = 'owner:tumblr:tumblr:' + UUID;
    expect(openToken(saved.access_token, context + ':access')).toBe('at-1');
    expect(openToken(saved.refresh_token, context + ':refresh')).toBe('rt-1');
    expect(saved.access_token).not.toContain('at-1');
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.tumblr.connect', target: 'tumblr:' + UUID }) });

    // The state works once.
    expect((await callback(new Request(`https://tubeforge.co/api/v1/auth/tumblr/callback?code=c-1&state=${state}`))).status).toBe(400);
  });

  it('explains an account without a usable primary blog', async () => {
    const state = await startedState();
    vi.stubGlobal('fetch', tumblr([{ name: 'main-blog', uuid: UUID, primary: true, type: 'private' }]));
    const back = await tapOnConfirmPage(await callback(new Request(`https://tubeforge.co/api/v1/auth/tumblr/callback?code=c&state=${state}`)));
    expect(query(back)).toEqual({ status: 'error', reason: 'tumblr_no_blog' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('explains missing permissions when the grant has no refresh token', async () => {
    const state = await startedState();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ access_token: 'at-1', expires_in: 2520, scope: 'basic write' })));
    const back = await tapOnConfirmPage(await callback(new Request(`https://tubeforge.co/api/v1/auth/tumblr/callback?code=c&state=${state}`)));
    expect(query(back)).toEqual({ status: 'error', reason: 'social_scope_missing' });
  });

  it('reports a declined consent without calling Tumblr', async () => {
    const state = await startedState();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const back = await callback(new Request(`https://tubeforge.co/api/v1/auth/tumblr/callback?error=access_denied&state=${state}`));
    expect(query(back)).toEqual({ status: 'error', reason: 'cancelled' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
