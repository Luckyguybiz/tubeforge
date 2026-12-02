// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CHALLENGE, finishInApp, tapOnConfirmPage } from './connect-confirm-helper';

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
  afterReconnect: m.reconnect, AUTOPOST_REF: 'autopost-app',
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: start } = await import('@/app/api/v1/auth/blogger/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/blogger/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken } = await import('@/lib/autopost/social/security');

const SCOPE = 'https://www.googleapis.com/auth/blogger';
const request = (body: object = { redirectUri: 'autopost://channels', timezone: 'Asia/Almaty' }) =>
  new Request('https://tubeforge.co/api/v1/auth/blogger/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const google = (items: object[]) => vi.fn()
  .mockResolvedValueOnce(Response.json({ access_token: 'at-1', refresh_token: 'rt-1', expires_in: 3599, scope: SCOPE, token_type: 'Bearer' }))
  .mockResolvedValueOnce(Response.json({ kind: 'blogger#blogList', items }));
const back = (state: string, query = 'code=c-1') => callback(new Request(`https://tubeforge.co/api/v1/auth/blogger/callback?${query}&state=${state}`));
async function started(body?: object) {
  const res = await start(request(body));
  expect(res.status).toBe(200);
  return new URL((await res.json()).authorizationUrl);
}
const query = (redirect: Response) => Object.fromEntries(new URL(redirect.headers.get('location')!).searchParams);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_UNBOUND_CONNECT', '');
  vi.stubEnv('AUTOPOST_BLOGGER_CLIENT_ID', 'blogger-client');
  vi.stubEnv('AUTOPOST_BLOGGER_CLIENT_SECRET', 'blogger-secret');
  vi.stubEnv('AUTOPOST_BLOGGER_PUBLIC', '');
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

describe('connecting Blogger from the phone app', () => {
  it('stays closed to people outside the test group until AUTOPOST_BLOGGER_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await start(request());
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'blogger', available: false });
    expect(m.tokens.create).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_BLOGGER_PUBLIC', 'true');
    expect((await start(request())).status).toBe(200);
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'blogger', available: true });
  });

  it('uses only its own client: the YouTube Google client does not open Blogger', async () => {
    vi.stubEnv('AUTOPOST_BLOGGER_CLIENT_SECRET', '');
    vi.stubEnv('GOOGLE_CLIENT_ID', 'youtube-client');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'youtube-secret');
    expect((await start(request())).status).toBe(503);
  });

  it('rate limits and validates the return address', async () => {
    expect((await start(request({ redirectUri: 'https://evil.example/' }))).status).toBe(400);
    m.limit.mockResolvedValue({ success: false });
    expect((await start(request())).status).toBe(429);
  });

  it('opens Google consent with PKCE, then stores every blog with the sealed shared grant', async () => {
    const url = await started();
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe('blogger-client');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const state = url.searchParams.get('state')!;
    expect(state).toMatch(/^[a-f0-9]{64}$/);

    const provider = google([{ id: '2399953', name: 'Cooking notes' }, { id: '7700112233', name: 'Travel' }]);
    vi.stubGlobal('fetch', provider);
    const done = await tapOnConfirmPage(await back(state));
    expect(done.headers.get('location')!.split('?')[0]).toBe('autopost://channels');
    expect(query(done)).toEqual({ status: 'ok', channelId: 'blogger:2399953', count: '2' });

    // The verifier sealed at start goes with the code; the challenge Google saw is its S256 hash.
    const verifier = new URLSearchParams(String((provider.mock.calls[0][1] as RequestInit).body)).get('code_verifier')!;
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(url.searchParams.get('code_challenge'));

    expect(m.channel.upsert.mock.calls.map(([arg]) => arg.create)).toEqual([
      expect.objectContaining({ id: 'blogger:2399953', platform: 'BLOGGER', title: 'Cooking notes', thumbnail: null, userId: 'owner' }),
      expect.objectContaining({ id: 'blogger:7700112233', platform: 'BLOGGER', title: 'Travel' }),
    ]);
    for (const [i, id] of ['blogger:2399953', 'blogger:7700112233'].entries()) {
      const saved = m.account.upsert.mock.calls[i][0].create;
      expect(saved).toMatchObject({ provider: 'autopost_blogger', providerAccountId: id, session_state: 'blogger-client',
        token_type: 'Bearer', scope: SCOPE });
      expect(openToken(saved.access_token, `owner:blogger:${id}:access`)).toBe('at-1');
      expect(openToken(saved.refresh_token, `owner:blogger:${id}:refresh`)).toBe('rt-1');
      expect(saved.refresh_token).not.toContain('rt-1');
    }
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.blogger.connect', target: 'blogger:7700112233' }) });

    // The state works once.
    expect((await back(state)).status).toBe(400);
  });

  it('finishes a bound start in the app that holds the verifier', async () => {
    const url = await started({ redirectUri: 'autopost://channels', timezone: 'UTC', codeChallenge: APP_CHALLENGE });
    vi.stubGlobal('fetch', google([{ id: '2399953', name: 'Cooking notes' }]));
    expect(await finishInApp(await back(url.searchParams.get('state')!))).toEqual({ status: 'ok', channelId: 'blogger:2399953', count: '1' });
  });

  it('explains an account without blogs and a grant without a refresh token', async () => {
    vi.stubGlobal('fetch', google([]));
    expect(query(await tapOnConfirmPage(await back((await started()).searchParams.get('state')!))))
      .toEqual({ status: 'error', reason: 'blogger_no_blog' });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ access_token: 'at-1', expires_in: 3599, scope: SCOPE })));
    expect(query(await tapOnConfirmPage(await back((await started()).searchParams.get('state')!))))
      .toEqual({ status: 'error', reason: 'social_scope_missing' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('refuses a blog connected by someone else', async () => {
    m.channel.findUnique.mockResolvedValue({ userId: 'another-owner' });
    vi.stubGlobal('fetch', google([{ id: '2399953', name: 'Cooking notes' }]));
    expect(query(await tapOnConfirmPage(await back((await started()).searchParams.get('state')!))))
      .toEqual({ status: 'error', reason: 'channel_taken' });
  });

  it('reports a declined consent without calling Google', async () => {
    const state = (await started()).searchParams.get('state')!;
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(query(await back(state, 'error=access_denied'))).toEqual({ status: 'error', reason: 'cancelled' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
