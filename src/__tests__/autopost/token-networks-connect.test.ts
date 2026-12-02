// @vitest-environment node
import { NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(), list: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
vi.mock('@/lib/autopost/present', () => ({ listMobileChannels: m.list }));
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect,
  AutopostError: class extends Error {
    constructor(readonly status: number, readonly code: string, message: string, readonly extra?: Record<string, unknown>) { super(message); }
  },
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: connectViber } = await import('@/app/api/v1/mobile/viber/connect/route');
const { POST: viberWebhook } = await import('@/app/api/v1/mobile/viber/webhook/route');
const { POST: connectLine } = await import('@/app/api/v1/mobile/line/connect/route');
const { connectGhostRoute } = await import('@/lib/autopost/social/ghost-connect');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openViberToken } = await import('@/lib/autopost/social/viber-delivery');
const { openLineToken } = await import('@/lib/autopost/social/line-delivery');
const { openGhostKey } = await import('@/lib/autopost/social/ghost-delivery');
const { AutopostError } = await import('@/lib/autopost/service');

const post = (path: string, body: object) => new Request(`https://tubeforge.co/api/v1/mobile/${path}/connect`,
  { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const error = async (res: Response) => (await res.json()).error;
const savedToken = () => (m.account.upsert.mock.calls[0][0] as { create: { access_token: string } }).create.access_token;
let fetcher: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  for (const n of ['VIBER', 'GHOST', 'LINE']) vi.stubEnv(`AUTOPOST_${n}_PUBLIC`, '');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://tubeforge.co');
  m.user.mockResolvedValue({ userId: 'owner', apiKeyId: 'key-1' });
  m.limit.mockResolvedValue({ success: true });
  m.channel.findUnique.mockResolvedValue(null);
  m.account.findUnique.mockResolvedValue(null);
  m.reconnect.mockResolvedValue(undefined);
  m.list.mockImplementation(async () => [{ id: 'listed', title: 'x' }]);
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('network gates', () => {
  it('keeps all three networks to testers until AUTOPOST_<NETWORK>_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    for (const [path, run] of [['viber', connectViber], ['line', connectLine], ['ghost', (r: Request) => connectGhostRoute(r)]] as const) {
      const res = await run(post(path, {}));
      expect(res.status).toBe(503);
      expect((await error(res)).code).toBe('not_configured');
    }
    let list = (await (await platforms(post('x', {}))).json()).platforms;
    for (const platform of ['viber', 'ghost', 'line']) expect(list).toContainEqual({ platform, available: false });
    vi.stubEnv('AUTOPOST_LINE_PUBLIC', 'true');
    list = (await (await platforms(post('x', {}))).json()).platforms;
    expect(list).toContainEqual({ platform: 'line', available: true });
    expect(list).toContainEqual({ platform: 'viber', available: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('needs the API key and shares the connect rate limit', async () => {
    m.user.mockResolvedValueOnce(NextResponse.json({ error: { code: 'unauthorized' } }, { status: 401 }));
    expect((await connectViber(post('viber', {}))).status).toBe(401);
    m.limit.mockResolvedValue({ success: false });
    expect((await connectLine(post('line', {}))).status).toBe(429);
    expect(m.limit).toHaveBeenCalledWith({ identifier: 'social-connect:owner', limit: 10, window: 600 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('Viber channel', () => {
  const TOKEN = '4453b6ac12345678-e02c5f12174805f9-daec9cbb5448c51f';
  const account = (extra: object = {}) => Response.json({ status: 0, status_message: 'ok', Id: 'pa:75346594275468546724',
    chat_hostname: 'Morning clips', members: [{ id: 'adminAAAA=', role: 'admin' }, { id: 'superBBBB=', name: 'Owner', role: 'superadmin' }], ...extra });

  it('checks the token, sets the webhook, stores the token sealed with the super admin and names the channel', async () => {
    fetcher.mockResolvedValueOnce(account()).mockResolvedValueOnce(Response.json({ status: 0, status_message: 'ok' }));
    const res = await connectViber(post('viber', { token: ` ${TOKEN} `, timezone: 'Asia/Almaty' }));
    expect(res.status).toBe(200);
    const [[infoUrl, info], [hookUrl, hook]] = fetcher.mock.calls as [string, RequestInit][];
    expect(infoUrl).toBe('https://chatapi.viber.com/pa/get_account_info');
    expect(info).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(JSON.parse(info.body as string)).toEqual({ auth_token: TOKEN });
    expect((info.headers as Record<string, string>)['X-Viber-Auth-Token']).toBe(TOKEN);
    expect(hookUrl).toBe('https://chatapi.viber.com/pa/set_webhook');
    expect(JSON.parse(hook.body as string)).toEqual({ auth_token: TOKEN, url: 'https://tubeforge.co/api/v1/mobile/viber/webhook' });

    const id = 'viber:75346594275468546724';
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { id, userId: 'owner', title: 'Morning clips', thumbnail: null, platform: 'VIBER' } }));
    expect(m.account.upsert.mock.calls[0][0]).toMatchObject({ where: { provider_providerAccountId: { provider: 'autopost_viber', providerAccountId: id } } });
    expect(savedToken()).not.toContain(TOKEN);
    expect(openViberToken('owner', id, savedToken())).toEqual({ token: TOKEN, from: 'superBBBB=' });
    expect(m.autopost).toHaveBeenCalledWith({ where: { channelId: id }, create: { channelId: id, timezone: 'Asia/Almaty' }, update: { connectionLostAt: null } });
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain(TOKEN);
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.viber.connect', target: id }) });
    expect(m.reconnect).toHaveBeenCalledWith(id);
  });

  it('keeps a webhook the channel already has', async () => {
    fetcher.mockResolvedValueOnce(account({ webhook: 'https://other.example/hook' }));
    expect((await connectViber(post('viber', { token: TOKEN }))).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('maps refusals to the phone contract', async () => {
    const code = async (body: object) => { const res = await connectViber(post('viber', body)); return [res.status, (await error(res)).code]; };
    expect(await code({ token: 'short' })).toEqual([400, 'viber_token_invalid']);
    expect(await code({ token: TOKEN, extra: 1 })).toEqual([400, 'invalid_input']);
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockResolvedValueOnce(Response.json({ status: 2, status_message: 'invalidAuthToken' }));
    expect(await code({ token: TOKEN })).toEqual([400, 'viber_token_invalid']);
    fetcher.mockResolvedValueOnce(Response.json({ status: 9, status_message: 'publicAccountSuspended' }));
    expect(await code({ token: TOKEN })).toEqual([400, 'viber_channel_blocked']);
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect(await code({ token: TOKEN })).toEqual([502, 'viber_unreachable']);
    fetcher.mockResolvedValueOnce(account({ members: [{ id: 'adminAAAA=', role: 'admin' }] }));
    expect(await code({ token: TOKEN })).toEqual([400, 'viber_no_superadmin']);
    fetcher.mockResolvedValueOnce(account()).mockResolvedValueOnce(Response.json({ status: 1, status_message: 'invalidUrl' }));
    expect(await code({ token: TOKEN })).toEqual([502, 'viber_webhook_failed']);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('refuses a channel of another account and a full plan', async () => {
    fetcher.mockImplementation(async () => account({ webhook: 'https://tubeforge.co/api/v1/mobile/viber/webhook' }));
    m.channel.findUnique.mockResolvedValueOnce({ userId: 'stranger' });
    let res = await connectViber(post('viber', { token: TOKEN }));
    expect([res.status, (await error(res)).code]).toEqual([409, 'channel_taken']);
    m.planRoom.mockRejectedValueOnce(new AutopostError(402, 'plan_limit', 'Upgrade'));
    res = await connectViber(post('viber', { token: TOKEN }));
    expect([res.status, (await error(res)).code]).toEqual([402, 'plan_limit']);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('answers the webhook check with 200 and reads nothing', async () => {
    const res = await viberWebhook();
    expect(res.status).toBe(200);
  });
});

describe('LINE Official Account', () => {
  const TOKEN = 'Abc+def/ghi=' + 'k'.repeat(160);
  const BOT = 'U' + 'a1'.repeat(16);

  it('checks the token with /v2/bot/info and stores it sealed', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ userId: BOT, basicId: '@216ruvzz', displayName: 'Clip Shop',
      pictureUrl: 'https://profile.line-scdn.net/abc', chatMode: 'bot', markAsReadMode: 'auto' }));
    const res = await connectLine(post('line', { channelAccessToken: TOKEN }));
    expect(res.status).toBe(200);
    const [[url, init]] = fetcher.mock.calls as [string, RequestInit][];
    expect(url).toBe('https://api.line.me/v2/bot/info');
    expect(init.headers).toEqual({ Authorization: `Bearer ${TOKEN}` });
    expect(init.redirect).toBe('error');
    const id = 'line:' + BOT;
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { id, userId: 'owner', title: 'Clip Shop', thumbnail: 'https://profile.line-scdn.net/abc', platform: 'LINE' } }));
    expect(openLineToken('owner', id, savedToken())).toBe(TOKEN);
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain(TOKEN);
  });

  it('maps refusals', async () => {
    const code = async (body: object) => { const res = await connectLine(post('line', body)); return [res.status, (await error(res)).code]; };
    expect(await code({ channelAccessToken: 'with spaces inside it and more' })).toEqual([400, 'line_token_invalid']);
    fetcher.mockResolvedValueOnce(Response.json({ message: 'Authentication failed. Confirm that the access token in the authorization header is valid.' }, { status: 401 }));
    expect(await code({ channelAccessToken: TOKEN })).toEqual([400, 'line_token_invalid']);
    fetcher.mockResolvedValueOnce(new Response('', { status: 500 }));
    expect(await code({ channelAccessToken: TOKEN })).toEqual([502, 'line_unreachable']);
    fetcher.mockResolvedValueOnce(Response.json({ userId: 'not-a-bot' }));
    expect(await code({ channelAccessToken: TOKEN })).toEqual([502, 'line_unreachable']);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });
});

describe('Ghost site', () => {
  const KEY_ID = '6489f2b1c0ffee0012345678';
  const SECRET = 'ab'.repeat(32);
  type Call = { url: string; method: string; headers: Record<string, string> };
  const transport = (answers: Record<string, { status: number; body?: unknown; location?: string }>) => {
    const calls: Call[] = [];
    const send = vi.fn(async (url: URL, init: { method: string; headers: Record<string, string> }) => {
      calls.push({ url: url.href, method: init.method, headers: init.headers });
      const answer = answers[url.href] ?? { status: 404, body: { errors: [{ type: 'NotFoundError' }] } };
      return { status: answer.status, headers: (answer.location ? { location: answer.location } : {}) as Record<string, string>,
        body: Buffer.from(JSON.stringify(answer.body ?? {})) };
    });
    return { send, calls };
  };
  const site = { site: { title: 'Field Notes', url: 'https://notes.example.com/', version: '6.80', icon: 'https://notes.example.com/content/images/icon.png' } };

  it('follows a checked redirect to the admin domain, proves the key and stores both sealed', async () => {
    const t = transport({
      'https://notes.example.com/ghost/api/admin/site/': { status: 301, location: 'https://notes.ghost.io/ghost/api/admin/site/' },
      'https://notes.ghost.io/ghost/api/admin/site/': { status: 200, body: site },
      'https://notes.ghost.io/ghost/api/admin/posts/?limit=1&fields=id': { status: 200, body: { posts: [] } },
    });
    const res = await connectGhostRoute(post('ghost', { siteUrl: 'notes.example.com/ghost/', adminKey: `${KEY_ID}:${SECRET}` }), t.send);
    expect(res.status).toBe(200);
    expect(t.calls.map(c => c.url)).toEqual(['https://notes.example.com/ghost/api/admin/site/', 'https://notes.ghost.io/ghost/api/admin/site/',
      'https://notes.ghost.io/ghost/api/admin/posts/?limit=1&fields=id']);
    expect(t.calls[0].headers.Authorization).toBeUndefined();
    expect(t.calls[2].headers.Authorization).toMatch(/^Ghost [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(t.calls[2].headers['Accept-Version']).toBe('v5.0');
    const id = 'ghost:notes.ghost.io';
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { id, userId: 'owner', title: 'Field Notes', thumbnail: 'https://notes.example.com/content/images/icon.png', platform: 'GHOST' } }));
    expect(openGhostKey('owner', id, savedToken())).toEqual({ base: 'https://notes.ghost.io/', id: KEY_ID, secret: SECRET });
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain(SECRET);
  });

  it('refuses unsafe addresses and malformed keys before any request', async () => {
    const t = transport({});
    const code = async (siteUrl: string, adminKey = `${KEY_ID}:${SECRET}`) => {
      const res = await connectGhostRoute(post('ghost', { siteUrl, adminKey }), t.send);
      return [res.status, (await error(res)).code];
    };
    for (const bad of ['http://notes.example.com', 'https://127.0.0.1', 'https://[::1]/', 'https://localhost', 'https://intranet',
      'https://notes.example.com:8443', 'https://user:pw@notes.example.com', 'https://notes.example.com/?x=1', 'ftp://notes.example.com',
      'https://printer.local', 'https://notes.example.com/a b']) {
      expect(await code(bad)).toEqual([400, 'ghost_site_invalid']);
    }
    expect(await code('https://notes.example.com', 'abc:def')).toEqual([400, 'ghost_key_invalid']);
    expect(await code('https://notes.example.com', `${KEY_ID}:${SECRET.toUpperCase()}`)).toEqual([400, 'ghost_key_invalid']);
    expect(t.send).not.toHaveBeenCalled();
  });

  it('refuses a redirect to an unsafe place, a site that is not Ghost and a key the site rejects', async () => {
    const run = async (answers: Parameters<typeof transport>[0]) => {
      const res = await connectGhostRoute(post('ghost', { siteUrl: 'https://notes.example.com', adminKey: `${KEY_ID}:${SECRET}` }), transport(answers).send);
      return [res.status, (await error(res)).code];
    };
    const SITE = 'https://notes.example.com/ghost/api/admin/site/';
    expect(await run({ [SITE]: { status: 302, location: 'https://10.0.0.7/ghost/api/admin/site/' } })).toEqual([400, 'ghost_site_invalid']);
    expect(await run({ [SITE]: { status: 302, location: 'https://evil.example/elsewhere' } })).toEqual([400, 'ghost_site_invalid']);
    expect(await run({ [SITE]: { status: 200, body: { hello: 'world' } } })).toEqual([400, 'ghost_site_invalid']);
    expect(await run({ [SITE]: { status: 503 } })).toEqual([502, 'ghost_unreachable']);
    expect(await run({ [SITE]: { status: 200, body: site },
      'https://notes.example.com/ghost/api/admin/posts/?limit=1&fields=id': { status: 401, body: { errors: [{ type: 'UnauthorizedError' }] } } }))
      .toEqual([400, 'ghost_key_invalid']);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });
});
