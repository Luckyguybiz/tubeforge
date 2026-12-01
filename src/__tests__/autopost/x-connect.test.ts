// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CHALLENGE, finishInApp } from './connect-confirm-helper';

const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(),
  tokens: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() }, key: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(), xRefusal: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
// The plan gate for X has its own tests (x-quota.test.ts); here every person may connect X.
vi.mock('@/lib/autopost/billing/x-quota', () => ({ xConnectRefusal: m.xRefusal }));
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect,
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: start } = await import('@/app/api/v1/auth/x/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/x/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken } = await import('@/lib/autopost/social/security');

const SCOPE = 'tweet.read tweet.write users.read media.write offline.access';
const request = (body: object = { redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', codeChallenge: APP_CHALLENGE }) =>
  new Request('https://tubeforge.co/api/v1/auth/x/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));
const x = (scope = SCOPE, user: object = {}) => vi.fn()
  .mockResolvedValueOnce(Response.json({ token_type: 'bearer', expires_in: 7200, access_token: 'at-1', refresh_token: 'rt-1', scope }))
  .mockResolvedValueOnce(Response.json({ data: { id: '1234567890', name: 'Nikita', username: 'tubeforge',
    profile_image_url: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg', protected: false, ...user } }));
async function started() {
  const res = await start(request());
  expect(res.status).toBe(200);
  return new URL((await res.json()).authorizationUrl);
}
const back = (state: string, extra = '&code=c-1') => callback(new Request(`https://tubeforge.co/api/v1/auth/x/callback?state=${state}${extra}`));
const query = (redirect: Response) => Object.fromEntries(new URL(redirect.headers.get('location')!).searchParams);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_X_CLIENT_ID', 'client-id');
  vi.stubEnv('AUTOPOST_X_CLIENT_SECRET', 'client-secret');
  vi.stubEnv('AUTOPOST_X_PUBLIC', '');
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
  m.xRefusal.mockResolvedValue(null);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('connecting X from the phone app', () => {
  it('stays closed to people outside the test group until AUTOPOST_X_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await start(request());
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'x', available: false });
    expect(m.tokens.create).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_X_PUBLIC', 'true');
    expect((await start(request())).status).toBe(200);
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'x', available: true });
  });

  it('needs both the client id and the client secret', async () => {
    vi.stubEnv('AUTOPOST_X_CLIENT_SECRET', '');
    expect((await start(request())).status).toBe(503);
  });

  it('rate limits and validates the return address', async () => {
    expect((await start(request({ redirectUri: 'https://evil.example/' }))).status).toBe(400);
    m.limit.mockResolvedValue({ success: false });
    expect((await start(request())).status).toBe(429);
  });

  it('keeps the PKCE verifier sealed on the server and stores the account with sealed tokens', async () => {
    const url = await started();
    expect(url.origin + url.pathname).toBe('https://x.com/i/oauth2/authorize');
    expect(url.searchParams.get('scope')).toBe(SCOPE);
    const state = url.searchParams.get('state')!;
    expect(state).toMatch(/^[a-f0-9]{64}$/);
    const challenge = url.searchParams.get('code_challenge')!;
    expect(m.tokens.create.mock.calls[0][0].data.identifier).not.toContain(challenge);

    const fetcher = x();
    vi.stubGlobal('fetch', fetcher);
    const res = await back(state);
    expect(res.headers.get('location')!.split('?')[0]).toBe('autopost://channels');
    // The callback only parks the answer; the app that started claims it with its verifier.
    expect(fetcher).not.toHaveBeenCalled();
    expect(await finishInApp(res)).toEqual({ status: 'ok', channelId: 'x:1234567890', count: '1' });
    const sent = form(fetcher.mock.calls[0][1] as RequestInit);
    expect(createHash('sha256').update(sent.code_verifier).digest('base64url')).toBe(challenge);
    expect(sent).toMatchObject({ grant_type: 'authorization_code', code: 'c-1' });
    expect(sent.client_secret).toBeUndefined();

    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ id: 'x:1234567890', platform: 'X', title: '@tubeforge',
        thumbnail: 'https://pbs.twimg.com/profile_images/1/a_bigger.jpg' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_x', providerAccountId: 'x:1234567890', session_state: 'client-id', token_type: 'Bearer',
      scope: SCOPE });
    const context = 'owner:x:x:1234567890';
    expect(openToken(saved.access_token, context + ':access')).toBe('at-1');
    expect(openToken(saved.refresh_token, context + ':refresh')).toBe('rt-1');
    expect(JSON.stringify(saved)).not.toMatch(/at-1|rt-1/);
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.x.connect', target: 'x:1234567890' }) });

    expect((await back(state)).status).toBe(400);
  });

  it('explains a grant without the posting scopes', async () => {
    const url = await started();
    vi.stubGlobal('fetch', x('tweet.read users.read offline.access'));
    expect(await finishInApp(await back(url.searchParams.get('state')!))).toEqual({ status: 'error', reason: 'social_scope_missing' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('does not connect a protected account', async () => {
    const url = await started();
    vi.stubGlobal('fetch', x(SCOPE, { protected: true }));
    expect(await finishInApp(await back(url.searchParams.get('state')!))).toEqual({ status: 'error', reason: 'social_no_channel' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('reports a declined consent without calling X', async () => {
    const url = await started();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(query(await back(url.searchParams.get('state')!, '&error=access_denied'))).toEqual({ status: 'error', reason: 'cancelled' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('starts only bound: its 30 second codes cannot wait for the confirmation page', async () => {
    const unbound = await start(request({ redirectUri: 'autopost://channels', timezone: 'Asia/Almaty' }));
    expect(unbound.status).toBe(426);
    expect((await unbound.json()).error.code).toBe('app_update_required');
    expect(m.tokens.create).not.toHaveBeenCalled();
    // The emergency switch keeps the old behaviour, X included.
    vi.stubEnv('AUTOPOST_UNBOUND_CONNECT', 'allow');
    expect((await start(request({ redirectUri: 'autopost://channels', timezone: 'Asia/Almaty' }))).status).toBe(200);
  });

  it('gives the parked answer only to the app that started it', async () => {
    const url = await started();
    const fetcher = x();
    vi.stubGlobal('fetch', fetcher);
    const res = await back(url.searchParams.get('state')!);
    const { confirmConnectionRoute, finishConnectionRoute } = await import('@/lib/autopost/connect-resume');
    const connection = new URL(res.headers.get('location')!).searchParams.get('connection');
    const claim = (codeVerifier: string) => finishConnectionRoute(new Request('https://tubeforge.co/api/v1/auth/connect/finish', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ connection, codeVerifier }),
    }));
    expect((await claim('w'.repeat(64))).status).toBe(403);
    // A bound connection is never finished from the confirmation page either.
    const tap = await confirmConnectionRoute(new Request(`https://tubeforge.co/api/v1/auth/connect/confirm?connection=${connection}&decision=connect`,
      { headers: { 'sec-fetch-site': 'same-origin' } }));
    expect(tap.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    expect(m.account.upsert).not.toHaveBeenCalled();
  });
});
