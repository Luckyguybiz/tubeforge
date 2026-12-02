// @vitest-environment node
/** Connecting a SmugMug account from the phone app: OAuth 1.0a, the request token as the state, one album for the posts. */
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

const { POST: start } = await import('@/app/api/v1/auth/smugmug/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/smugmug/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken } = await import('@/lib/autopost/social/security');
const { openProfile } = await import('@/lib/autopost/social/instance-profile');
const { SmugmugProfile, smugmugKeyId } = await import('@/lib/autopost/social/smugmug-api');

const REQUEST_TOKEN = 'Rq7TokenAbCdEfGhIjKlMnOpQrStUv12';
const OAUTH = 'https://api.smugmug.com/services/oauth/1.0a/';
const ROOT = '/api/v2/node/Rt9xQ';
const request = (body: object = { redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', codeChallenge: APP_CHALLENGE }) =>
  new Request('https://tubeforge.co/api/v1/auth/smugmug/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const form = (text: string) => new Response(text, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const requestToken = (confirmed = 'true') =>
  form(`oauth_token=${REQUEST_TOKEN}&oauth_token_secret=RequestSecret1234567890abcdef&oauth_callback_confirmed=${confirmed}`);
const authUser = (nick = 'Golden-Hour') => Response.json({ Response: { User: { NickName: nick, Name: 'Golden Hour Studio',
  WebUri: `https://${nick.toLowerCase()}.smugmug.com`, Uris: { Node: { Uri: ROOT, Locator: 'Node' } } } }, Code: 200, Message: 'Ok' });
const albumNode = (key = 'Ab12Cd') => ({ Type: 'Album', Name: 'Auto Post Scheduler', UrlName: 'Auto-Post-Scheduler',
  WebUri: 'https://golden-hour.smugmug.com/Auto-Post-Scheduler', Uris: { Album: { Uri: '/api/v2/album/' + key } } });
const children = (nodes: object[]) => Response.json({ Response: { Node: nodes, Pages: { Total: nodes.length } }, Code: 200 });
let fetcher: ReturnType<typeof vi.fn>;
const calls = () => (fetcher.mock.calls as [string, RequestInit][]).map(([url, init]) => `${init?.method ?? 'GET'} ${url.split('?')[0]}`);

async function started() {
  fetcher.mockResolvedValueOnce(requestToken());
  const res = await start(request());
  expect(res.status).toBe(200);
  return new URL((await res.json()).authorizationUrl);
}
const back = (query: string) => callback(new Request(`https://tubeforge.co/api/v1/auth/smugmug/callback?${query}`));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_SMUGMUG_API_KEY', 'consumer-key');
  vi.stubEnv('AUTOPOST_SMUGMUG_API_SECRET', 'consumer-secret');
  vi.stubEnv('AUTOPOST_SMUGMUG_PUBLIC', '');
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
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('connecting SmugMug from the phone app', () => {
  it('stays with testers until AUTOPOST_SMUGMUG_PUBLIC=true and needs both keys', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await start(request());
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'smugmug', available: false });
    expect(fetcher).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_SMUGMUG_PUBLIC', 'true');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'smugmug', available: true });
    fetcher.mockResolvedValueOnce(requestToken());
    expect((await start(request())).status).toBe(200);

    vi.stubEnv('AUTOPOST_SMUGMUG_API_SECRET', '');
    expect((await start(request())).status).toBe(503);
  });

  it('starts bound only: an app without codeChallenge is asked to update', async () => {
    const res = await start(request({ redirectUri: 'autopost://channels', timezone: 'UTC' }));
    expect(res.status).toBe(426);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('signs the request token call with HMAC-SHA1 and our callback, then opens the consent page with Full access to add', async () => {
    const url = await started();
    expect(url.origin + url.pathname).toBe(OAUTH + 'authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ oauth_token: REQUEST_TOKEN, Access: 'Full', Permissions: 'Add' });
    const [[endpoint, init]] = fetcher.mock.calls as [string, RequestInit][];
    expect(endpoint).toBe(OAUTH + 'getRequestToken');
    expect(init.method).toBe('POST');
    const header = (init.headers as Record<string, string>).Authorization;
    expect(header).toMatch(/^OAuth /);
    expect(header).toContain('oauth_consumer_key="consumer-key"');
    expect(header).toContain('oauth_signature_method="HMAC-SHA1"');
    expect(header).toContain('oauth_callback="https%3A%2F%2Ftubeforge.co%2Fapi%2Fv1%2Fauth%2Fsmugmug%2Fcallback"');
    expect(header).toMatch(/oauth_signature="[A-Za-z0-9%]+"/);
    expect(header).not.toContain('consumer-secret');
    // The request token secret is kept sealed with the state, never in the database in clear.
    const stored = m.tokens.create.mock.calls[0][0].data;
    expect(stored.identifier).not.toContain('RequestSecret');
    expect(stored.identifier).not.toContain(REQUEST_TOKEN);
  });

  it('answers 502 provider_error when SmugMug refuses or ignores the callback', async () => {
    fetcher.mockResolvedValueOnce(new Response('oauth_problem=signature_invalid', { status: 401 }));
    const res = await start(request());
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe('provider_error');
    fetcher.mockResolvedValueOnce(requestToken('false'));
    expect((await start(request())).status).toBe(502);
    expect(m.tokens.create).not.toHaveBeenCalled();
  });

  it('exchanges the verifier, names the channel after the nickname and keeps the existing album', async () => {
    await started();
    fetcher
      .mockResolvedValueOnce(form('oauth_token=AccessToken0123456789abcdef&oauth_token_secret=AccessSecret0123456789abcdefghij'))
      .mockResolvedValueOnce(authUser())
      .mockResolvedValueOnce(children([{ Type: 'Folder', UrlName: 'Travel', Uris: {} }, albumNode()]));
    const parked = await back(`oauth_token=${REQUEST_TOKEN}&oauth_verifier=123456`);
    expect(await finishInApp(parked)).toEqual({ status: 'ok', channelId: 'smugmug:Golden-Hour', count: '1' });
    expect(calls()).toEqual(['POST ' + OAUTH + 'getRequestToken', 'POST ' + OAUTH + 'getAccessToken',
      'GET https://api.smugmug.com/api/v2!authuser', `GET https://api.smugmug.com${ROOT}!children`]);
    const exchange = (fetcher.mock.calls[1][1] as RequestInit).headers as Record<string, string>;
    expect(exchange.Authorization).toContain(`oauth_token="${REQUEST_TOKEN}"`);
    expect(exchange.Authorization).toContain('oauth_verifier="123456"');

    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ id: 'smugmug:Golden-Hour', platform: 'SMUGMUG', title: 'Golden-Hour' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_smugmug', providerAccountId: 'smugmug:Golden-Hour', token_type: 'OAuth1',
      scope: 'Access=Full Permissions=Add', expires_at: null, session_state: smugmugKeyId({ key: 'consumer-key', secret: 'consumer-secret' }) });
    expect(saved.session_state).not.toContain('consumer-key');
    const context = 'owner:smugmug:smugmug:Golden-Hour';
    expect(openToken(saved.access_token, context + ':access')).toBe('AccessToken0123456789abcdef');
    expect(openToken(saved.refresh_token, context + ':refresh')).toBe('AccessSecret0123456789abcdefghij');
    expect(saved.access_token).not.toContain('AccessToken');
    expect(openProfile(SmugmugProfile, 'owner', 'smugmug', 'smugmug:Golden-Hour', saved.id_token)).toEqual({
      nickName: 'Golden-Hour', albumUri: '/api/v2/album/Ab12Cd', albumUrl: 'https://golden-hour.smugmug.com/Auto-Post-Scheduler' });
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.smugmug.connect', target: 'smugmug:Golden-Hour' }) });

    // The request token works once.
    expect((await back(`oauth_token=${REQUEST_TOKEN}&oauth_verifier=123456`)).status).toBe(400);
  });

  it('creates the public album once when the account has none', async () => {
    await started();
    fetcher
      .mockResolvedValueOnce(form('oauth_token=AccessToken0123456789abcdef&oauth_token_secret=AccessSecret0123456789abcdefghij'))
      .mockResolvedValueOnce(authUser())
      .mockResolvedValueOnce(children([]))
      .mockResolvedValueOnce(Response.json({ Response: { Node: albumNode('New123') } }, { status: 201 }));
    expect(await finishInApp(await back(`oauth_token=${REQUEST_TOKEN}&oauth_verifier=654321`)))
      .toMatchObject({ status: 'ok', channelId: 'smugmug:Golden-Hour' });
    const [url, init] = fetcher.mock.calls[4] as [string, RequestInit];
    expect(url).toBe(`https://api.smugmug.com${ROOT}!children`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ Type: 'Album', Name: 'Auto Post Scheduler', UrlName: 'Auto-Post-Scheduler', Privacy: 'Public' });
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(openProfile(SmugmugProfile, 'owner', 'smugmug', 'smugmug:Golden-Hour', saved.id_token)?.albumUri).toBe('/api/v2/album/New123');
  });

  it('explains an album SmugMug would not create, and stores nothing', async () => {
    await started();
    fetcher
      .mockResolvedValueOnce(form('oauth_token=AccessToken0123456789abcdef&oauth_token_secret=AccessSecret0123456789abcdefghij'))
      .mockResolvedValueOnce(authUser())
      .mockResolvedValueOnce(children([]))
      .mockResolvedValueOnce(Response.json({ Code: 403, Message: 'Forbidden' }, { status: 403 }));
    expect(await finishInApp(await back(`oauth_token=${REQUEST_TOKEN}&oauth_verifier=654321`)))
      .toEqual({ status: 'error', reason: 'smugmug_album_refused' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('reports a declined consent (no verifier) without calling SmugMug, and refuses unknown states', async () => {
    await started();
    fetcher.mockClear();
    const declined = await back(`oauth_token=${REQUEST_TOKEN}`);
    expect(Object.fromEntries(new URL(declined.headers.get('location')!).searchParams)).toEqual({ status: 'error', reason: 'cancelled' });
    expect(fetcher).not.toHaveBeenCalled();
    expect((await back('oauth_token=bad!token&oauth_verifier=1')).status).toBe(400);
    expect((await back('state=' + 'a'.repeat(64) + '&code=1')).status).toBe(400);
  });
});
