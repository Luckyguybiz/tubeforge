// @vitest-environment node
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

const { POST: start } = await import('@/app/api/v1/auth/ok/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/ok/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken } = await import('@/lib/autopost/social/security');

const SECRET = 'SECRETKEY0123456789';
const request = (body: object = { redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', codeChallenge: APP_CHALLENGE }) =>
  new Request('https://tubeforge.co/api/v1/auth/ok/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));
/** OK answers the token request, both rights checks and the profile. */
const ok = (videoRight = true) => vi.fn(async (url: string, init: RequestInit) => {
  if (url === 'https://api.ok.ru/oauth/token.do') {
    return Response.json({ access_token: 'at-1', token_type: 'session', refresh_token: 'rt-1', expires_in: '2592000' });
  }
  const body = form(init);
  if (body.method === 'users.hasAppPermission') return new Response(String(body.ext_perm !== 'VIDEO_CONTENT' || videoRight));
  return Response.json({ uid: '577777777777', name: 'Иван Петров', pic128x128: 'https://i.mycdn.me/i?r=abc' });
});
async function started() {
  const res = await start(request());
  expect(res.status).toBe(200);
  return new URL((await res.json()).authorizationUrl);
}
const back = (query: string) => callback(new Request('https://tubeforge.co/api/v1/auth/ok/callback' + query));
const query = (redirect: Response) => Object.fromEntries(new URL(redirect.headers.get('location')!).searchParams);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_OK_CLIENT_ID', '512005764106');
  vi.stubEnv('AUTOPOST_OK_PUBLIC_KEY', 'CBAPUBLICKEY1');
  vi.stubEnv('AUTOPOST_OK_CLIENT_SECRET', SECRET);
  vi.stubEnv('AUTOPOST_OK_PUBLIC', '');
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

describe('connecting OK from the phone app', () => {
  it('stays closed to people outside the test group until AUTOPOST_OK_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await start(request());
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'ok', available: false });
    expect(m.tokens.create).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_OK_PUBLIC', 'true');
    expect((await start(request())).status).toBe(200);
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'ok', available: true });
  });

  it('needs the app id, the public key and the secret', async () => {
    for (const key of ['AUTOPOST_OK_CLIENT_ID', 'AUTOPOST_OK_PUBLIC_KEY', 'AUTOPOST_OK_CLIENT_SECRET']) {
      vi.stubEnv(key, '');
      expect((await start(request())).status, key).toBe(503);
      vi.stubEnv(key, key === 'AUTOPOST_OK_CLIENT_ID' ? '512005764106' : key === 'AUTOPOST_OK_PUBLIC_KEY' ? 'CBAPUBLICKEY1' : SECRET);
    }
    expect((await start(request())).status).toBe(200);
  });

  it('starts only bound to the app: an OK code lives two minutes, too short for the confirmation page', async () => {
    const res = await start(request({ redirectUri: 'autopost://channels', timezone: 'Asia/Almaty' }));
    expect(res.status).toBe(426);
    expect(m.tokens.create).not.toHaveBeenCalled();
  });

  it('exchanges the code once and stores the profile with sealed tokens', async () => {
    const url = await started();
    expect(url.origin + url.pathname).toBe('https://connect.ok.ru/oauth/authorize');
    expect(url.searchParams.get('scope')).toBe('VALUABLE_ACCESS;LONG_ACCESS_TOKEN;VIDEO_CONTENT');
    const state = url.searchParams.get('state')!;
    expect(state).toMatch(/^[a-f0-9]{64}$/);
    expect(url.toString()).not.toContain(SECRET);

    const fetcher = ok();
    vi.stubGlobal('fetch', fetcher);
    const res = await back(`?code=c-1&state=${state}`);
    expect(res.headers.get('location')!.split('?')[0]).toBe('autopost://channels');
    // The callback only parks the answer; the app that started claims it.
    expect(fetcher).not.toHaveBeenCalled();
    expect(await finishInApp(res)).toEqual({ status: 'ok', channelId: 'ok:577777777777', count: '1' });
    expect(form(fetcher.mock.calls[0][1] as RequestInit)).toMatchObject({ code: 'c-1', grant_type: 'authorization_code', client_id: '512005764106' });

    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ id: 'ok:577777777777', platform: 'OK', title: 'Иван Петров' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_ok', providerAccountId: 'ok:577777777777', session_state: '512005764106' });
    const context = 'owner:ok:ok:577777777777';
    expect(openToken(saved.access_token, context + ':access')).toBe('at-1');
    expect(openToken(saved.refresh_token, context + ':refresh')).toBe('rt-1');
    expect(JSON.stringify(saved)).not.toMatch(/at-1|rt-1/);
    expect(JSON.stringify(saved)).not.toContain(SECRET);
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.ok.connect', target: 'ok:577777777777' }) });

    // The state works once.
    expect((await back(`?code=c-1&state=${state}`)).status).toBe(400);
  });

  it('explains a grant without video uploads', async () => {
    const url = await started();
    vi.stubGlobal('fetch', ok(false));
    expect(await finishInApp(await back(`?code=c-1&state=${url.searchParams.get('state')}`))).toEqual({ status: 'error', reason: 'social_scope_missing' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('answers a bare callback with the page that moves the refusal from the fragment into the query', async () => {
    const page = await back('');
    expect(page.status).toBe(200);
    expect(page.headers.get('cache-control')).toBe('no-store');
    const html = await page.text();
    expect(html).toContain('location.hash');
    expect(html).toContain('noindex');
    expect(html).not.toMatch(/[\u2013\u2014]/);
  });

  it('reports a declined consent without calling OK', async () => {
    const url = await started();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(query(await back(`?state=${url.searchParams.get('state')}&error=access_denied`))).toEqual({ status: 'error', reason: 'cancelled' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
