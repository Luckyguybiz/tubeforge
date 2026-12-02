// @vitest-environment node
/** Connecting Mastodon from the phone app on any server: a client registered per server, PKCE, and the studio callback kept. */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CHALLENGE, finishInApp } from './connect-confirm-helper';

type Reply = { status: number; body: unknown };
const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(), studio: vi.fn(), log: vi.fn(),
  tokens: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() }, key: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(), publicHost: vi.fn(), request: vi.fn(),
  apps: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
vi.mock('@/lib/logger', () => {
  const log = { debug: m.log, info: m.log, warn: m.log, error: m.log };
  return { createLogger: () => log, logger: log };
});
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect,
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/lib/autopost/social/studio-grant', () => ({ completeStudioGrant: m.studio }));
vi.mock('@/lib/autopost/social/instance-net', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/instance-net')>(),
  assertPublicHost: m.publicHost, instanceRequest: m.request,
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, autopostInstanceApp: m.apps,
    $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: start } = await import('@/app/api/v1/auth/mastodon/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/mastodon/callback/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');
const { openProfile } = await import('@/lib/autopost/social/instance-profile');
const { MastodonProfile } = await import('@/lib/autopost/social/mastodon-instance');
const { InstanceError } = await import('@/lib/autopost/social/instance-net');

const CLIENT_SECRET = 'mastodon-client-secret-0123456789';
const CALLBACK = 'https://tubeforge.co/api/v1/auth/mastodon/callback';
const body = (extra: object = {}) => ({ redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', codeChallenge: APP_CHALLENGE, ...extra });
const post = (data: object) => start(new Request('https://tubeforge.co/api/v1/auth/mastodon/start', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }));
const json = (status: number, value: unknown): Reply => ({ status, body: value });
function server(routes: Record<string, Reply[]>) {
  m.request.mockImplementation(async (host: string, path: string) => {
    const queue = routes[`${host}${path}`];
    const reply = queue && (queue.length > 1 ? queue.shift()! : queue[0]);
    if (!reply) throw new Error('unexpected request ' + path);
    return { status: reply.status, headers: {}, body: Buffer.from(JSON.stringify(reply.body)) };
  });
}
const calls = (path: string) => m.request.mock.calls.filter(([, p]) => p === path);
const INSTANCE = json(200, { domain: 'mastodon.online', title: 'Mastodon', version: '4.4.1', configuration: {
  statuses: { max_characters: 500 },
  media_attachments: { video_size_limit: 103_809_024, supported_mime_types: ['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm'] },
} });
let stored: { id: string; network: string; host: string; clientId: string; clientSecret: string; redirectUri: string } | null;
const cached = (host = 'mastodon.online') => ({ id: 'app-1', network: 'mastodon', host, clientId: 'mst-client-1',
  clientSecret: sealToken(CLIENT_SECRET, `instance-app:mastodon:${host}`), redirectUri: CALLBACK });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_MASTODON_PUBLIC', '');
  vi.stubEnv('AUTOPOST_MASTODON_MOBILE_PUBLIC', '');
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
  m.studio.mockResolvedValue(new Response(null, { status: 302 }));
  stored = null;
  m.apps.findUnique.mockImplementation(async () => stored);
  m.apps.create.mockImplementation(async ({ data }) => { stored = { id: 'app-1', ...data }; return stored; });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('Mastodon in the phone app: availability', () => {
  it('stays closed outside the test group, and the studio flag does not open it', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    vi.stubEnv('AUTOPOST_MASTODON_PUBLIC', 'true');
    const closed = await post(body({ instance: 'mastodon.social' }));
    expect(closed.status).toBe(503);
    expect((await closed.json()).error.code).toBe('not_configured');
    const listed = async () => (await (await platforms(new Request('https://tubeforge.co/api/v1/mobile/platforms'))).json()).platforms;
    expect(await listed()).toContainEqual({ platform: 'mastodon', available: false, needs: 'instance' });
    expect(m.request).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_MASTODON_MOBILE_PUBLIC', 'true');
    expect(await listed()).toContainEqual({ platform: 'mastodon', available: true, needs: 'instance' });
    server({ 'mastodon.online/api/v2/instance': [INSTANCE], 'mastodon.online/api/v1/apps': [json(200, { client_id: 'c1', client_secret: CLIENT_SECRET })] });
    expect((await post(body({ instance: 'mastodon.online' }))).status).toBe(200);
  });

  it('is open to testers, and needs the server address and the binding', async () => {
    const listed = (await (await platforms(new Request('https://tubeforge.co/api/v1/mobile/platforms'))).json()).platforms;
    expect(listed).toContainEqual({ platform: 'mastodon', available: true, needs: 'instance' });
    expect((await post(body())).status).toBe(400);
    const unbound = await post({ redirectUri: 'autopost://channels', instance: 'mastodon.social' });
    expect(unbound.status).toBe(426);
    expect((await unbound.json()).error.code).toBe('app_update_required');
    for (const instance of ['http://mastodon.social', '10.0.0.1', 'localhost', 'mastodon.social:8443', 'mastodon.social/@anna', 'tubeforge.co']) {
      const res = await post(body({ instance }));
      expect(res.status, instance).toBe(400);
      expect(await res.json(), instance).toEqual({ error: { code: 'instance_invalid', message: 'Enter the server address, for example mastodon.social' } });
    }
    expect(m.request).not.toHaveBeenCalled();
  });
});

describe('Mastodon in the phone app: starting on a server', () => {
  it('explains a private address, an unknown host, and a server that is not Mastodon', async () => {
    m.publicHost.mockRejectedValueOnce(new InstanceError('instance_invalid'));
    expect((await (await post(body({ instance: 'inside.example.com' }))).json()).error.code).toBe('instance_invalid');
    m.publicHost.mockRejectedValueOnce(new InstanceError('instance_not_found'));
    expect((await (await post(body({ instance: 'nowhere.example.com' }))).json()).error.code).toBe('instance_not_found');
    expect(m.request).not.toHaveBeenCalled();

    server({ 'misskey.io/api/v2/instance': [json(404, { error: 'Not Found' })] });
    const misskey = await post(body({ instance: 'misskey.io' }));
    expect(misskey.status).toBe(400);
    expect(await misskey.json()).toEqual({ error: { code: 'instance_unsupported', message: 'This server does not run Mastodon or does not accept apps' } });
    server({ 'pixelfed.social/api/v2/instance': [json(200, { domain: 'pixelfed.social', version: '3.5.3 (compatible; Pixelfed 0.12.5)' })] });
    expect((await (await post(body({ instance: 'pixelfed.social' }))).json()).error.code).toBe('instance_unsupported');
    server({ 'blog.example.com/api/v2/instance': [json(200, '<html>')] });
    expect((await (await post(body({ instance: 'blog.example.com' }))).json()).error.code).toBe('instance_unsupported');
    server({ 'closed.example.com/api/v2/instance': [INSTANCE], 'closed.example.com/api/v1/apps': [json(422, { error: 'Validation failed' })] });
    expect((await (await post(body({ instance: 'closed.example.com' }))).json()).error.code).toBe('instance_unsupported');
    expect(m.apps.create).not.toHaveBeenCalled();
  });

  it('answers provider_error when the server is down, without the host or any answer in the log', async () => {
    server({ 'down.example.com/api/v2/instance': [json(503, { error: 'maintenance at down.example.com' })] });
    const res = await post(body({ instance: 'down.example.com' }));
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe('provider_error');
    expect(JSON.stringify(m.log.mock.calls)).not.toContain('down.example.com');
  });

  it('registers our client once per server, sealed, and opens the authorize page with PKCE', async () => {
    server({
      'mastodon.online/api/v2/instance': [INSTANCE],
      'mastodon.online/api/v1/apps': [json(200, { id: '5', name: 'Auto Post Scheduler', client_id: 'mst-client-1', client_secret: CLIENT_SECRET })],
    });
    const res = await post(body({ instance: 'https://Mastodon.Online/' }));
    expect(res.status).toBe(200);
    const answer = await res.json();
    expect(JSON.stringify(answer)).not.toContain(CLIENT_SECRET);
    const url = new URL(answer.authorizationUrl);
    expect(url.origin + url.pathname).toBe('https://mastodon.online/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: 'mst-client-1', redirect_uri: CALLBACK, response_type: 'code',
      scope: 'write:media write:statuses read:accounts', code_challenge_method: 'S256' });
    expect(url.searchParams.get('state')).toMatch(/^[a-f0-9]{64}$/);
    expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const registration = Object.fromEntries(new URLSearchParams(calls('/api/v1/apps')[0][2].body));
    expect(registration).toEqual({ client_name: 'Auto Post Scheduler', redirect_uris: CALLBACK, scopes: 'write:media write:statuses read:accounts',
      website: 'https://tubeforge.co/autopost' });
    expect(m.publicHost).toHaveBeenCalledWith('mastodon.online');
    expect(stored).toMatchObject({ network: 'mastodon', host: 'mastodon.online', clientId: 'mst-client-1', redirectUri: CALLBACK });
    expect(stored!.clientSecret).not.toContain(CLIENT_SECRET);
    expect(openToken(stored!.clientSecret, 'instance-app:mastodon:mastodon.online')).toBe(CLIENT_SECRET);
    // The verifier stays server side: the pending state is sealed.
    expect(m.tokens.create.mock.calls[0][0].data.identifier).not.toContain('mastodon.online');

    await post(body({ instance: 'mastodon.online' }));
    expect(calls('/api/v1/apps')).toHaveLength(1);
  });
});

describe('Mastodon in the phone app: the callback', () => {
  async function started(host = 'mastodon.online', instance = INSTANCE) {
    stored = cached(host);
    server({ [`${host}/api/v2/instance`]: [instance] });
    const url = new URL((await (await post(body({ instance: host }))).json()).authorizationUrl);
    return { url, state: url.searchParams.get('state')! };
  }

  it('parks the answer, exchanges the code with the PKCE verifier and stores the channel with the server limits', async () => {
    const { url, state } = await started();
    const parked = await callback(new Request(`${CALLBACK}?code=mst-code&state=${state}`));
    expect(m.studio).not.toHaveBeenCalled();
    server({
      'mastodon.online/oauth/token': [json(200, { access_token: 'mst-at', token_type: 'Bearer', scope: 'write:media write:statuses read:accounts', created_at: 1 })],
      'mastodon.online/api/v1/accounts/verify_credentials': [json(200, { id: '113456789012345678', username: 'anna', acct: 'anna',
        avatar_static: 'https://files.mastodon.online/a.png', locked: true })],
    });
    const channelId = 'mastodon:113456789012345678@mastodon.online';
    expect(await finishInApp(parked)).toEqual({ status: 'ok', channelId, count: '1' });
    const exchange = Object.fromEntries(new URLSearchParams(calls('/oauth/token')[0][2].body));
    expect(exchange).toMatchObject({ grant_type: 'authorization_code', code: 'mst-code', client_id: 'mst-client-1', client_secret: CLIENT_SECRET,
      redirect_uri: CALLBACK });
    expect(createHash('sha256').update(exchange.code_verifier).digest('base64url')).toBe(url.searchParams.get('code_challenge'));
    expect(calls('/api/v1/accounts/verify_credentials')[0][2].headers.Authorization).toBe('Bearer mst-at');
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_mastodon', providerAccountId: channelId, session_state: 'mst-client-1', refresh_token: null,
      expires_at: null, scope: 'write:media write:statuses read:accounts' });
    expect(saved.access_token).not.toContain('mst-at');
    expect(openToken(saved.access_token, `owner:mastodon:${channelId}:access`)).toBe('mst-at');
    expect(openProfile(MastodonProfile, 'owner', 'mastodon', channelId, saved.id_token)).toEqual({ host: 'mastodon.online', clientId: 'mst-client-1',
      textMax: 500, videoBytes: 103_809_024, types: ['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm'] });
    // A locked Mastodon account still posts publicly; only followers need approval.
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({
      id: channelId, platform: 'MASTODON', title: '@anna@mastodon.online', thumbnail: 'https://files.mastodon.online/a.png' }) }));
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.mastodon.connect', target: channelId }) });
  });

  it('names the account by the handle domain and keeps the server defaults when they are not announced', async () => {
    const { state } = await started('social.example.com', json(200, { domain: 'example.com', version: '4.3.0' }));
    const parked = await callback(new Request(`${CALLBACK}?code=c&state=${state}`));
    server({
      'social.example.com/oauth/token': [json(200, { access_token: 'at', scope: 'write read' })],
      'social.example.com/api/v1/accounts/verify_credentials': [json(200, { id: '01HZX3V8Q1', username: 'bob' })],
    });
    const channelId = 'mastodon:01HZX3V8Q1@social.example.com';
    expect(await finishInApp(parked)).toEqual({ status: 'ok', channelId, count: '1' });
    expect(m.channel.upsert.mock.calls[0][0].create.title).toBe('@bob@example.com');
    expect(openProfile(MastodonProfile, 'owner', 'mastodon', channelId, m.account.upsert.mock.calls[0][0].create.id_token))
      .toEqual({ host: 'social.example.com', clientId: 'mst-client-1', textMax: 500, videoBytes: null, types: null });
  });

  it('refuses a grant without posting permissions, and keeps secrets out of answers and logs', async () => {
    const { state } = await started();
    const parked = await callback(new Request(`${CALLBACK}?code=c&state=${state}`));
    server({ 'mastodon.online/oauth/token': [json(200, { access_token: 'mst-at', scope: 'read:accounts' })] });
    expect(await finishInApp(parked)).toEqual({ status: 'error', reason: 'social_scope_missing' });
    expect(m.account.upsert).not.toHaveBeenCalled();

    const again = await started();
    const second = await callback(new Request(`${CALLBACK}?code=c&state=${again.state}`));
    server({ 'mastodon.online/oauth/token': [json(400, { error: 'invalid_grant', error_description: `bad code for ${CLIENT_SECRET}` })] });
    const outcome = await finishInApp(second);
    expect(outcome).toEqual({ status: 'error', reason: 'provider_error' });
    const logged = JSON.stringify(m.log.mock.calls);
    for (const secret of [CLIENT_SECRET, 'mst-at', 'mastodon.online']) expect(logged).not.toContain(secret);
  });

  it('forgets a client the server no longer knows, so the next start registers a new one', async () => {
    const { state } = await started();
    const parked = await callback(new Request(`${CALLBACK}?code=c&state=${state}`));
    server({ 'mastodon.online/oauth/token': [json(401, { error: 'invalid_client' })] });
    expect(await finishInApp(parked)).toEqual({ status: 'error', reason: 'provider_error' });
    expect(m.apps.deleteMany).toHaveBeenCalledWith({ where: { network: 'mastodon', host: 'mastodon.online', clientId: 'mst-client-1' } });
  });

  it('sends studio states and unknown answers to the studio grant, as before', async () => {
    const studioState = 'studio.' + 'b'.repeat(64);
    await callback(new Request(`${CALLBACK}?code=c&state=${studioState}`));
    await callback(new Request(`${CALLBACK}?error=access_denied&state=${studioState}`));
    await callback(new Request(`${CALLBACK}?code=c`));
    expect(m.studio).toHaveBeenCalledTimes(3);
    expect(m.studio.mock.calls.every(([, platform]) => platform === 'mastodon')).toBe(true);
    expect(m.tokens.findUnique).not.toHaveBeenCalled();
    // A phone state that is unknown or used is refused without touching the studio.
    m.studio.mockClear();
    expect((await callback(new Request(`${CALLBACK}?code=c&state=${'c'.repeat(64)}`))).status).toBe(400);
    expect(m.studio).not.toHaveBeenCalled();
  });

  it('keeps phone channels out of the studio list of mastodon.social grants', async () => {
    const { isStudioMastodonAccount } = await import('@/lib/autopost/social/mastodon-oauth');
    expect(isStudioMastodonAccount('mastodon.social:109876543210')).toBe(true);
    for (const id of ['mastodon:109876543210@mastodon.social', 'mastodon:01HZX3V8Q1@social.example.com', 'mastodon.social:abc']) {
      expect(isStudioMastodonAccount(id), id).toBe(false);
    }
  });
});
