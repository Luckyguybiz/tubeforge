// @vitest-environment node
/** Connecting Misskey (MiAuth) and Pixelfed (a client registered per server) from the phone app. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CHALLENGE, finishInApp } from './connect-confirm-helper';

type Reply = { status: number; body: unknown };
const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(),
  tokens: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() }, key: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(), publicHost: vi.fn(), request: vi.fn(),
  apps: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect,
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/lib/autopost/social/instance-net', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/instance-net')>(),
  assertPublicHost: m.publicHost, instanceRequest: m.request,
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, autopostInstanceApp: m.apps,
    $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: misskeyStart } = await import('@/app/api/v1/auth/misskey/start/route');
const { GET: misskeyCallback } = await import('@/app/api/v1/auth/misskey/callback/route');
const { POST: pixelfedStart } = await import('@/app/api/v1/auth/pixelfed/start/route');
const { GET: pixelfedCallback } = await import('@/app/api/v1/auth/pixelfed/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');
const { openProfile } = await import('@/lib/autopost/social/instance-profile');
const { MisskeyProfile } = await import('@/lib/autopost/social/misskey-auth');
const { PixelfedProfile } = await import('@/lib/autopost/social/pixelfed-auth');

const body = (extra: object = {}) => ({ redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', codeChallenge: APP_CHALLENGE, ...extra });
const post = (url: string, data: object) =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
const json = (status: number, value: unknown): Reply => ({ status, body: value });
/** Routes the instance requests by host and path; each answer is used once unless it is the last for its key. */
function server(routes: Record<string, Reply[]>) {
  m.request.mockImplementation(async (host: string, path: string) => {
    const queue = routes[`${host}${path}`];
    const reply = queue && (queue.length > 1 ? queue.shift()! : queue[0]);
    if (!reply) throw new Error('unexpected request ' + path);
    return { status: reply.status, headers: {}, body: Buffer.from(JSON.stringify(reply.body)) };
  });
}
const calls = (path: string) => m.request.mock.calls.filter(([, p]) => p === path);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_MISSKEY_PUBLIC', '');
  vi.stubEnv('AUTOPOST_PIXELFED_PUBLIC', '');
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
  m.publicHost.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('connecting Misskey', () => {
  const META = json(200, { version: '2026.7.0', maxNoteTextLength: 3000, maxFileSize: 524_288_000, name: 'Misskey.io' });
  const ME = { id: '9abc1234de', username: 'tubeforge', host: null, avatarUrl: 'https://media.misskey.io/a.webp',
    policies: { maxFileSizeMb: 30, canPublicNote: true, uploadableFileTypes: ['image/*', 'video/*'] } };

  it('stays closed to people outside the test group until AUTOPOST_MISSKEY_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await misskeyStart(post('https://tubeforge.co/api/v1/auth/misskey/start', body({ instance: 'misskey.io' })));
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    expect((await (await platforms(post('https://tubeforge.co/x', {}))).json()).platforms)
      .toContainEqual({ platform: 'misskey', available: false, needs: 'instance' });
    vi.stubEnv('AUTOPOST_MISSKEY_PUBLIC', 'true');
    server({ 'misskey.io/api/meta': [META] });
    expect((await misskeyStart(post('https://tubeforge.co/api/v1/auth/misskey/start', body({ instance: 'misskey.io' })))).status).toBe(200);
  });

  it('needs the server address and the binding (codeChallenge)', async () => {
    const start = (data: object) => misskeyStart(post('https://tubeforge.co/api/v1/auth/misskey/start', data));
    expect((await start(body())).status).toBe(400);
    expect((await start({ redirectUri: 'autopost://channels', instance: 'misskey.io' })).status).toBe(426);
    for (const instance of ['http://misskey.io', '127.0.0.1', 'localhost', 'misskey.io:3000', 'misskey.io/notes']) {
      const res = await start(body({ instance }));
      expect(res.status, instance).toBe(400);
      expect((await res.json()).error.code).toBe('instance_invalid');
    }
    expect(m.request).not.toHaveBeenCalled();
  });

  it('explains a server that resolves to a private address, is unknown, or does not run Misskey', async () => {
    const start = () => misskeyStart(post('https://tubeforge.co/api/v1/auth/misskey/start', body({ instance: 'evil.example.com' })));
    const { InstanceError } = await import('@/lib/autopost/social/instance-net');
    m.publicHost.mockRejectedValueOnce(new InstanceError('instance_invalid'));
    expect((await (await start()).json()).error.code).toBe('instance_invalid');
    m.publicHost.mockRejectedValueOnce(new InstanceError('instance_not_found'));
    expect((await (await start()).json()).error.code).toBe('instance_not_found');
    expect(m.request).not.toHaveBeenCalled();
    server({ 'evil.example.com/api/meta': [json(404, { error: 'Not Found' })] });
    const res = await start();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: 'instance_unsupported', message: 'This server does not run Misskey or does not accept apps' } });
  });

  it('opens MiAuth, then collects the token once and stores the account with its limits', async () => {
    server({
      'misskey.io/api/meta': [META],
      'misskey.io/api/i': [json(200, ME)],
    });
    const res = await misskeyStart(post('https://tubeforge.co/api/v1/auth/misskey/start', body({ instance: 'https://Misskey.io/' })));
    const url = new URL((await res.json()).authorizationUrl);
    const session = url.pathname.split('/')[2];
    expect(url.origin + '/miauth/').toBe('https://misskey.io/miauth/');
    expect(session).toMatch(/^[0-9a-f-]{36}$/);
    expect(url.searchParams.get('callback')).toBe('https://tubeforge.co/api/v1/auth/misskey/callback');
    expect(url.searchParams.get('permission')).toBe('write:notes,write:drive,read:account');
    expect(url.searchParams.get('name')).toBe('Auto Post Scheduler');
    expect(calls('/api/meta')[0][2]).toMatchObject({ method: 'POST', body: JSON.stringify({ detail: false }) });

    // Misskey sends only ?session=; nothing is connected before the app claims it.
    m.request.mockClear();
    const parked = await misskeyCallback(new Request(`https://tubeforge.co/api/v1/auth/misskey/callback?session=${session}`));
    expect(m.request).not.toHaveBeenCalled();
    server({
      [`misskey.io/api/miauth/${session}/check`]: [json(200, { ok: true, token: 'mk-token', user: { id: ME.id, username: 'tubeforge' } })],
      'misskey.io/api/i': [json(200, ME)],
    });
    const channelId = 'misskey:9abc1234de@misskey.io';
    expect(await finishInApp(parked)).toEqual({ status: 'ok', channelId, count: '1' });
    expect(calls(`/api/miauth/${session}/check`)[0][2]).toMatchObject({ method: 'POST' });
    expect(calls('/api/i')[0][2].headers.Authorization).toBe('Bearer mk-token');
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ id: channelId, platform: 'MISSKEY', title: '@tubeforge@misskey.io' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_misskey', providerAccountId: channelId, session_state: 'misskey.io',
      refresh_token: null, scope: 'write:notes,write:drive,read:account' });
    expect(openToken(saved.access_token, `owner:misskey:${channelId}:access`)).toBe('mk-token');
    expect(openProfile(MisskeyProfile, 'owner', 'misskey', channelId, saved.id_token))
      .toEqual({ host: 'misskey.io', textMax: 3000, fileBytes: 30 * 1024 * 1024, types: ['image/*', 'video/*'] });
  });

  it('refuses a callback without a known session, and accounts that cannot post publicly', async () => {
    expect((await misskeyCallback(new Request('https://tubeforge.co/api/v1/auth/misskey/callback?session=nope'))).status).toBe(400);
    expect((await misskeyCallback(new Request('https://tubeforge.co/api/v1/auth/misskey/callback?state=' + 'a'.repeat(64)))).status).toBe(400);
    server({ 'misskey.io/api/meta': [META] });
    const res = await misskeyStart(post('https://tubeforge.co/api/v1/auth/misskey/start', body({ instance: 'misskey.io' })));
    const session = new URL((await res.json()).authorizationUrl).pathname.split('/')[2];
    const parked = await misskeyCallback(new Request(`https://tubeforge.co/api/v1/auth/misskey/callback?session=${session}`));
    server({
      [`misskey.io/api/miauth/${session}/check`]: [json(200, { ok: true, token: 'mk-token' })],
      'misskey.io/api/i': [json(200, { ...ME, policies: { canPublicNote: false } })],
    });
    expect(await finishInApp(parked)).toEqual({ status: 'error', reason: 'social_no_channel' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });
});

describe('connecting Pixelfed', () => {
  const INSTANCE = json(200, { version: '3.5.3 (compatible; Pixelfed 0.12.5)', configuration: {
    statuses: { max_characters: 2000 },
    media_attachments: { video_size_limit: 15_360_000, supported_mime_types: ['image/jpeg', 'video/mp4'] },
  } });
  const start = (instance = 'pixelfed.social') => pixelfedStart(post('https://tubeforge.co/api/v1/auth/pixelfed/start', body({ instance })));
  let stored: { id: string; network: string; host: string; clientId: string; clientSecret: string; redirectUri: string } | null;
  beforeEach(() => {
    stored = null;
    m.apps.findUnique.mockImplementation(async () => stored);
    m.apps.create.mockImplementation(async ({ data }) => { stored = { id: 'app-1', ...data }; return stored; });
  });

  it('registers our client on a new server once, sealed, and reuses it', async () => {
    server({
      'pixelfed.social/api/v1/instance': [INSTANCE],
      'pixelfed.social/api/v1/apps': [json(200, { id: '77', client_id: '77', client_secret: 's'.repeat(40) })],
    });
    const first = new URL((await (await start()).json()).authorizationUrl);
    const registration = Object.fromEntries(new URLSearchParams(calls('/api/v1/apps')[0][2].body));
    expect(registration).toMatchObject({ client_name: 'Auto Post Scheduler', redirect_uris: 'https://tubeforge.co/api/v1/auth/pixelfed/callback',
      scopes: 'read write' });
    expect(m.apps.create).toHaveBeenCalledTimes(1);
    expect(stored).toMatchObject({ network: 'pixelfed', host: 'pixelfed.social', clientId: '77' });
    expect(stored!.clientSecret).not.toContain('sss');
    expect(openToken(stored!.clientSecret, 'instance-app:pixelfed:pixelfed.social')).toBe('s'.repeat(40));

    expect(first.origin + first.pathname).toBe('https://pixelfed.social/oauth/authorize');
    expect(first.searchParams.get('client_id')).toBe('77');
    expect(first.searchParams.get('scope')).toBe('read write');
    expect(first.searchParams.get('code_challenge_method')).toBe('S256');
    expect(first.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);

    await start();
    expect(calls('/api/v1/apps')).toHaveLength(1);
  });

  it('refuses servers that are not Pixelfed or do not accept apps', async () => {
    server({ 'mastodon.social/api/v1/instance': [json(200, { version: '4.3.0', uri: 'mastodon.social' })] });
    expect((await (await start('mastodon.social')).json()).error.code).toBe('instance_unsupported');
    server({
      'closed.example.com/api/v1/instance': [INSTANCE],
      'closed.example.com/api/v1/apps': [json(404, {})],
    });
    expect((await (await start('closed.example.com')).json()).error.code).toBe('instance_unsupported');
    expect(m.apps.create).not.toHaveBeenCalled();
  });

  it('exchanges the code with the PKCE verifier and stores the account with the server limits', async () => {
    stored = { id: 'app-1', network: 'pixelfed', host: 'pixelfed.social', clientId: '77',
      clientSecret: sealToken('client-secret-1234567890', 'instance-app:pixelfed:pixelfed.social'),
      redirectUri: 'https://tubeforge.co/api/v1/auth/pixelfed/callback' };
    server({ 'pixelfed.social/api/v1/instance': [INSTANCE] });
    const url = new URL((await (await start()).json()).authorizationUrl);
    const state = url.searchParams.get('state')!;
    const parked = await pixelfedCallback(new Request(`https://tubeforge.co/api/v1/auth/pixelfed/callback?code=pf-code&state=${state}`));
    server({
      'pixelfed.social/oauth/token': [json(200, { token_type: 'Bearer', expires_in: 31_536_000, access_token: 'pf-at', refresh_token: 'pf-rt' })],
      'pixelfed.social/api/v1/accounts/verify_credentials': [json(200, { id: '700123', username: 'tubeforge', acct: 'tubeforge',
        avatar: 'https://pixelfed.social/storage/avatars/a.jpg', locked: false })],
    });
    const channelId = 'pixelfed:700123@pixelfed.social';
    expect(await finishInApp(parked)).toEqual({ status: 'ok', channelId, count: '1' });
    const exchange = Object.fromEntries(new URLSearchParams(calls('/oauth/token')[0][2].body));
    expect(exchange).toMatchObject({ grant_type: 'authorization_code', code: 'pf-code', client_id: '77',
      client_secret: 'client-secret-1234567890', redirect_uri: 'https://tubeforge.co/api/v1/auth/pixelfed/callback' });
    // The verifier matches the challenge sent to the authorize page.
    const { createHash } = await import('node:crypto');
    expect(createHash('sha256').update(exchange.code_verifier).digest('base64url')).toBe(url.searchParams.get('code_challenge'));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_pixelfed', providerAccountId: channelId, session_state: '77' });
    expect(openToken(saved.refresh_token, `owner:pixelfed:${channelId}:refresh`)).toBe('pf-rt');
    expect(openProfile(PixelfedProfile, 'owner', 'pixelfed', channelId, saved.id_token)).toEqual({ host: 'pixelfed.social', clientId: '77',
      textMax: 2000, videoBytes: 15_360_000, types: ['image/jpeg', 'video/mp4'] });
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ id: channelId, platform: 'PIXELFED', title: '@tubeforge@pixelfed.social' }) }));
  });

  it('does not offer a private account', async () => {
    stored = { id: 'app-1', network: 'pixelfed', host: 'pixelfed.social', clientId: '77',
      clientSecret: sealToken('client-secret-1234567890', 'instance-app:pixelfed:pixelfed.social'),
      redirectUri: 'https://tubeforge.co/api/v1/auth/pixelfed/callback' };
    server({ 'pixelfed.social/api/v1/instance': [INSTANCE] });
    const state = new URL((await (await start()).json()).authorizationUrl).searchParams.get('state')!;
    const parked = await pixelfedCallback(new Request(`https://tubeforge.co/api/v1/auth/pixelfed/callback?code=c&state=${state}`));
    server({
      'pixelfed.social/oauth/token': [json(200, { access_token: 'pf-at', refresh_token: 'pf-rt', expires_in: 100 })],
      'pixelfed.social/api/v1/accounts/verify_credentials': [json(200, { id: '1', username: 'me', locked: true })],
    });
    expect(await finishInApp(parked)).toEqual({ status: 'error', reason: 'social_no_channel' });
  });

  it('starts bound only', async () => {
    const res = await pixelfedStart(post('https://tubeforge.co/api/v1/auth/pixelfed/start',
      { redirectUri: 'autopost://channels', instance: 'pixelfed.social' }));
    expect(res.status).toBe(426);
    expect((await res.json()).error.code).toBe('app_update_required');
  });
});
