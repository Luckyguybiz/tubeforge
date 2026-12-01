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
  afterReconnect: m.reconnect,
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: start } = await import('@/app/api/v1/auth/vk/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/vk/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken } = await import('@/lib/autopost/social/security');

const request = (body: object = { redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', codeChallenge: APP_CHALLENGE }) =>
  new Request('https://tubeforge.co/api/v1/auth/vk/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));
/** VK ID answers the token request with the state it was sent, then the profile. */
const vk = (scope = 'vkid.personal_info video') => vi.fn()
  .mockImplementationOnce(async (_url: string, init: RequestInit) => Response.json({ access_token: 'at-1', refresh_token: 'rt-1',
    id_token: 'jwt', token_type: 'Bearer', expires_in: 3600, user_id: 1234567, state: form(init).state, scope }))
  .mockResolvedValueOnce(Response.json({ user: { user_id: '1234567', first_name: 'Ivan', last_name: 'Petrov' } }));
async function started() {
  const res = await start(request());
  expect(res.status).toBe(200);
  return new URL((await res.json()).authorizationUrl);
}
const back = (state: string, extra = '&code=c-1&device_id=dev-1') =>
  callback(new Request(`https://tubeforge.co/api/v1/auth/vk/callback?state=${state}${extra}&type=code_v2`));
const query = (redirect: Response) => Object.fromEntries(new URL(redirect.headers.get('location')!).searchParams);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_VK_CLIENT_ID', '54933861');
  vi.stubEnv('AUTOPOST_VK_CLIENT_SECRET', '');
  vi.stubEnv('AUTOPOST_VK_SERVICE_TOKEN', '');
  vi.stubEnv('AUTOPOST_VK_PUBLIC', '');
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

describe('connecting VK from the phone app', () => {
  it('stays closed to people outside the test group until AUTOPOST_VK_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await start(request());
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'vk', available: false });
    expect(m.tokens.create).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_VK_PUBLIC', 'true');
    expect((await start(request())).status).toBe(200);
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'vk', available: true });
  });

  it('works without a client secret but not without the app id', async () => {
    expect((await start(request())).status).toBe(200);
    vi.stubEnv('AUTOPOST_VK_CLIENT_ID', '');
    expect((await start(request())).status).toBe(503);
  });

  it('rate limits and validates the return address', async () => {
    expect((await start(request({ redirectUri: 'https://evil.example/' }))).status).toBe(400);
    m.limit.mockResolvedValue({ success: false });
    expect((await start(request())).status).toBe(429);
  });

  it('keeps the PKCE verifier sealed on the server and stores the profile with sealed tokens and device id', async () => {
    const url = await started();
    expect(url.origin + url.pathname).toBe('https://id.vk.ru/authorize');
    const state = url.searchParams.get('state')!;
    expect(state).toMatch(/^[a-f0-9]{64}$/);
    const challenge = url.searchParams.get('code_challenge')!;
    const stored = m.tokens.create.mock.calls[0][0].data;
    expect(stored.identifier).not.toContain(challenge);

    const fetcher = vk();
    vi.stubGlobal('fetch', fetcher);
    const res = await back(state);
    expect(res.headers.get('location')!.split('?')[0]).toBe('autopost://channels');
    // The callback only parks the answer (with device_id and state); the app that started claims it.
    expect(fetcher).not.toHaveBeenCalled();
    expect(await finishInApp(res)).toEqual({ status: 'ok', channelId: 'vk:1234567', count: '1' });
    // The verifier sent to the token endpoint is the one behind the challenge shown to VK ID.
    const sent = form(fetcher.mock.calls[0][1] as RequestInit);
    expect(createHash('sha256').update(sent.code_verifier).digest('base64url')).toBe(challenge);
    expect(sent).toMatchObject({ code: 'c-1', device_id: 'dev-1', state, client_id: '54933861' });

    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ id: 'vk:1234567', platform: 'VK', title: 'Ivan Petrov' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_vk', providerAccountId: 'vk:1234567', session_state: '54933861', token_type: 'Bearer' });
    const context = 'owner:vk:vk:1234567';
    expect(openToken(saved.access_token, context + ':access')).toBe('at-1');
    expect(openToken(saved.refresh_token, context + ':refresh')).toBe('rt-1');
    expect(openToken(saved.id_token, context + ':device')).toBe('dev-1');
    expect(JSON.stringify(saved)).not.toMatch(/at-1|rt-1|dev-1/);
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.vk.connect', target: 'vk:1234567' }) });

    // The state works once.
    expect((await back(state)).status).toBe(400);
  });

  it('explains a grant without the video access', async () => {
    const url = await started();
    vi.stubGlobal('fetch', vk('vkid.personal_info'));
    expect(await finishInApp(await back(url.searchParams.get('state')!))).toEqual({ status: 'error', reason: 'social_scope_missing' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('needs the device_id VK ID returns with the code', async () => {
    const url = await started();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(await finishInApp(await back(url.searchParams.get('state')!, '&code=c-1'))).toEqual({ status: 'error', reason: 'provider_error' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('keeps device_id and state through the confirmation page for an app without the binding', async () => {
    const res = await start(request({ redirectUri: 'autopost://channels', timezone: 'Asia/Almaty' }));
    const state = new URL((await res.json()).authorizationUrl).searchParams.get('state')!;
    const fetcher = vk();
    vi.stubGlobal('fetch', fetcher);
    const page = await back(state);
    expect(fetcher).not.toHaveBeenCalled();
    expect(query(await tapOnConfirmPage(page))).toEqual({ status: 'ok', channelId: 'vk:1234567', count: '1' });
    expect(form(fetcher.mock.calls[0][1] as RequestInit)).toMatchObject({ code: 'c-1', device_id: 'dev-1', state });
  });

  it('reports a declined consent without calling VK', async () => {
    const url = await started();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(query(await back(url.searchParams.get('state')!, '&error=access_denied'))).toEqual({ status: 'error', reason: 'cancelled' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
