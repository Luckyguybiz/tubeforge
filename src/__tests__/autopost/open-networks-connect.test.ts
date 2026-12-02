// @vitest-environment node
/**
 * Connecting Nostr (remote signer, NIP-46), PeerTube and Lemmy (one-time sign-in): gates, request shapes, sealed
 * storage, error codes, and that passwords and keys never reach answers, audit entries or logs.
 */
import { NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeNostr } from './nostr-fake';

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };
const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(), list: vi.fn(), log: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(), request: vi.fn(), publicHost: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ warn: m.log, info: m.log, error: m.log, debug: m.log }) }));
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
vi.mock('@/lib/autopost/social/instance-net', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/instance-net')>(), instanceRequest: m.request, assertPublicHost: m.publicHost,
}));

const { POST: connectPeertube } = await import('@/app/api/v1/mobile/peertube/connect/route');
const { POST: connectLemmy } = await import('@/app/api/v1/mobile/lemmy/connect/route');
const { POST: nostrStartRoute } = await import('@/app/api/v1/mobile/nostr/connect/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { startNostrConnectRoute, nostrConnectStatusRoute, resetNostrSessions } = await import('@/lib/autopost/social/nostr-connect');
const { openPeertubeGrant } = await import('@/lib/autopost/social/peertube-delivery');
const { openLemmyGrant } = await import('@/lib/autopost/social/lemmy-delivery');
const { openNostrGrant } = await import('@/lib/autopost/social/nostr-delivery');
const { signEvent } = await import('@/lib/autopost/social/nostr-crypto');
const { lemmyCommunityName } = await import('@/lib/autopost/social/lemmy-api');
const { parseBunkerUrl } = await import('@/lib/autopost/social/nostr-signer');

const PASSWORD = 'Correct-Horse-Battery-9';
const post = (path: string, body: object) => new Request(`https://tubeforge.co/api/v1/mobile/${path}`,
  { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const error = async (res: Response) => (await res.json()).error;
const savedToken = () => (m.account.upsert.mock.calls[0][0] as { create: { access_token: string } }).create.access_token;
const everything = async (res: Response) => JSON.stringify([await res.clone().text(), m.audit.mock.calls, m.log.mock.calls,
  m.channel.upsert.mock.calls, (m.account.upsert.mock.calls[0]?.[0] as { create?: object } | undefined)?.create ?? null]);

/** A fake server: `routes` maps "host path" (or "host path#auth" for signed-in calls) to queued answers. */
function server(routes: Record<string, Reply[] | ((init: { headers?: Record<string, string>; body?: unknown }) => Reply)>) {
  m.request.mockImplementation(async (host: string, path: string, init: { headers?: Record<string, string>; body?: unknown } = {}) => {
    const signed = init.headers?.Authorization ? '#auth' : '';
    const route = routes[`${host} ${path}${signed}`] ?? routes[`${host} ${path}`];
    const reply = typeof route === 'function' ? route(init) : route && (route.length > 1 ? route.shift()! : route[0]);
    if (!reply) throw new Error('unexpected request ' + host + path);
    return { status: reply.status, headers: reply.headers ?? {}, body: Buffer.from(reply.body === undefined ? '' : JSON.stringify(reply.body)) };
  });
}
const sent = (path: string) => m.request.mock.calls.filter(([, p]) => p === path).map(([, , init]) => init as { headers: Record<string, string>; body: string });

beforeEach(() => {
  vi.resetAllMocks();
  resetNostrSessions();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  for (const n of ['NOSTR', 'PEERTUBE', 'LEMMY']) vi.stubEnv(`AUTOPOST_${n}_PUBLIC`, '');
  m.user.mockResolvedValue({ userId: 'owner', apiKeyId: 'key-1' });
  m.limit.mockResolvedValue({ success: true });
  m.publicHost.mockResolvedValue(undefined);
  m.channel.findUnique.mockResolvedValue(null);
  m.account.findUnique.mockResolvedValue(null);
  m.reconnect.mockResolvedValue(undefined);
  m.list.mockImplementation(async () => [{ id: (m.channel.upsert.mock.calls[0]?.[0] as { create: { id: string } } | undefined)?.create.id, connection: 'ok' }]);
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('network gates', () => {
  it('keeps all three networks to testers until AUTOPOST_<NETWORK>_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    for (const run of [connectPeertube, connectLemmy, nostrStartRoute]) {
      const res = await run(post('x', {}));
      expect([res.status, (await error(res))?.code]).toEqual([503, 'not_configured']);
    }
    let list = (await (await platforms(post('x', {}))).json()).platforms;
    for (const platform of ['nostr', 'peertube', 'lemmy']) expect(list).toContainEqual({ platform, available: false });
    vi.stubEnv('AUTOPOST_LEMMY_PUBLIC', 'true');
    list = (await (await platforms(post('x', {}))).json()).platforms;
    expect(list).toContainEqual({ platform: 'lemmy', available: true });
    expect(list).toContainEqual({ platform: 'nostr', available: false });
    expect(m.request).not.toHaveBeenCalled();
  });

  it('needs the API key and shares the connect rate limit', async () => {
    m.user.mockResolvedValueOnce(NextResponse.json({ error: { code: 'unauthorized' } }, { status: 401 }));
    expect((await connectPeertube(post('x', {}))).status).toBe(401);
    m.limit.mockResolvedValue({ success: false });
    expect((await connectLemmy(post('x', {}))).status).toBe(429);
    expect((await nostrStartRoute(post('x', {}))).status).toBe(429);
    expect(m.limit).toHaveBeenCalledWith({ identifier: 'social-connect:owner', limit: 10, window: 600 });
    expect(m.request).not.toHaveBeenCalled();
  });
});

describe('PeerTube', () => {
  const HOST = 'framatube.org';
  const config = { status: 200, body: { serverVersion: '8.0.1', client: { videos: { resumableUpload: { maxChunkSize: 4_000_000 } } },
    video: { file: { extensions: ['.MP4', '.webm'] } } } };
  const me = (extra: object = {}) => ({ status: 200, body: { id: 7, username: 'anna', videoQuota: -1, videoQuotaDaily: -1,
    account: { displayName: 'Anna' }, videoChannels: [{ id: 12, name: 'anna_channel', displayName: 'Anna videos',
      avatars: [{ path: '/lazy-static/avatars/a.png', width: 120 }] }], ...extra } });
  const routes = (token: Reply | ((init: { headers?: Record<string, string> }) => Reply), user = me()) => ({
    [`${HOST} /api/v1/config`]: [config],
    [`${HOST} /api/v1/oauth-clients/local`]: [{ status: 200, body: { client_id: 'v1ikx5hnfop4mdpnci8nsqh93c45rldf', client_secret: 'AjWiOapPltI6EnsWQwlFarRtLh4u8tDt' } }],
    [`${HOST} /api/v1/users/token`]: typeof token === 'function' ? token : [token],
    [`${HOST} /api/v1/users/me`]: [user],
  });
  const tokens = { status: 200, body: { token_type: 'Bearer', access_token: 'access-90286a0b', refresh_token: 'refresh-2e0d675d', expires_in: 86400,
    refresh_token_expires_in: 1_209_600 } };

  it('signs in once, stores the tokens sealed with the first channel and never keeps the password', async () => {
    server(routes(tokens));
    const res = await connectPeertube(post('peertube/connect', { instance: 'https://FramaTube.org/', username: ' anna ', password: PASSWORD, timezone: 'Europe/Paris' }));
    expect(res.status).toBe(200);
    expect(m.publicHost).toHaveBeenCalledWith(HOST);
    const [login] = sent('/api/v1/users/token');
    expect(Object.fromEntries(new URLSearchParams(login.body))).toEqual({ client_id: 'v1ikx5hnfop4mdpnci8nsqh93c45rldf',
      client_secret: 'AjWiOapPltI6EnsWQwlFarRtLh4u8tDt', grant_type: 'password', username: 'anna', password: PASSWORD });
    expect(login.headers['x-peertube-otp']).toBeUndefined();
    expect(sent('/api/v1/users/me')[0].headers.Authorization).toBe('Bearer access-90286a0b');

    const id = 'peertube:12@framatube.org';
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { id, userId: 'owner', title: 'Anna videos (@anna_channel@framatube.org)', thumbnail: 'https://framatube.org/lazy-static/avatars/a.png', platform: 'PEERTUBE' } }));
    const create = (m.account.upsert.mock.calls[0][0] as { create: { provider: string; expires_at: number } }).create;
    expect(create.provider).toBe('autopost_peertube');
    expect(create.expires_at).toBeGreaterThan(Date.now() / 1000 + 13 * 86400);
    const grant = openPeertubeGrant('owner', id, savedToken());
    expect(grant).toMatchObject({ host: HOST, accessToken: 'access-90286a0b', refreshToken: 'refresh-2e0d675d', videoChannelId: 12,
      extensions: ['.mp4', '.webm'], chunkBytes: 4_000_000 });
    expect(JSON.stringify(grant)).not.toContain(PASSWORD);
    expect(savedToken()).not.toContain('access-90286a0b');
    expect(await everything(res)).not.toContain(PASSWORD);
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.peertube.connect', target: id }) });
  });

  it('asks for the two-factor code, sends it as x-peertube-otp and maps refusals', async () => {
    server(routes(init => init.headers?.['x-peertube-otp'] === '123456' ? tokens : { status: 401, body: { code: 'missing_two_factor', detail: 'Missing two factor header' } }));
    const code = async (body: object) => { const res = await connectPeertube(post('peertube/connect', body)); const all = await everything(res); return [res.status, (await error(res))?.code, all]; };
    const first = await code({ instance: HOST, username: 'anna', password: PASSWORD });
    expect(first.slice(0, 2)).toEqual([400, 'peertube_otp_required']);
    expect(first[2]).not.toContain(PASSWORD);
    expect((await connectPeertube(post('peertube/connect', { instance: HOST, username: 'anna', password: PASSWORD, otp: '123 456' }))).status).toBe(200);
    expect(sent('/api/v1/users/token').at(-1)!.headers['x-peertube-otp']).toBe('123456');

    m.account.upsert.mockClear();
    server(routes({ status: 400, body: { code: 'invalid_grant', detail: 'Invalid grant: user credentials are invalid' } }));
    expect((await code({ instance: HOST, username: 'anna', password: PASSWORD })).slice(0, 2)).toEqual([400, 'peertube_login_invalid']);
    expect((await code({ instance: HOST, username: 'anna', password: PASSWORD, otp: '654321' })).slice(0, 2)).toEqual([400, 'peertube_otp_invalid']);
    expect((await code({ instance: HOST, username: 'anna', password: PASSWORD, otp: 'abc' })).slice(0, 2)).toEqual([400, 'peertube_otp_invalid']);
    expect((await code({ instance: 'localhost', username: 'anna', password: PASSWORD })).slice(0, 2)).toEqual([400, 'instance_invalid']);
    expect((await code({ instance: HOST, username: 'anna', password: '' })).slice(0, 2)).toEqual([400, 'peertube_login_invalid']);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('refuses servers that are not PeerTube, blocked accounts and accounts without a channel or quota', async () => {
    const code = async () => { const res = await connectPeertube(post('peertube/connect', { instance: HOST, username: 'anna', password: PASSWORD }));
      return [res.status, (await error(res))?.code]; };
    server({ [`${HOST} /api/v1/config`]: [{ status: 404, body: {} }] });
    expect(await code()).toEqual([400, 'instance_unsupported']);
    server(routes(tokens, me({ blocked: true })));
    expect(await code()).toEqual([400, 'peertube_account_blocked']);
    server(routes(tokens, me({ videoQuota: 0 })));
    expect(await code()).toEqual([400, 'peertube_no_upload']);
    server(routes(tokens, me({ videoChannels: [] })));
    expect(await code()).toEqual([400, 'peertube_no_channel']);
    m.request.mockRejectedValue(new Error(`connect ECONNREFUSED while sending password=${PASSWORD}`));
    expect(await code()).toEqual([502, 'peertube_unreachable']);
    expect(JSON.stringify(m.log.mock.calls)).not.toContain(PASSWORD);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });
});

describe('Lemmy', () => {
  const HOST = 'lemmy.world';
  const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjUsImlzcyI6ImxlbW15LndvcmxkIn0.c2lnbmF0dXJl';
  const site = { status: 200, body: { version: '0.19.21', site_view: {} } };
  const signedSite = { status: 200, body: { version: '0.19.21', my_user: { local_user_view: { person: { id: 5, name: 'anna' } } } } };
  const community = (extra: object = {}, moderators: object[] = []) => ({ status: 200, body: { community_view: { community: { id: 33, name: 'videos',
    title: 'Videos', actor_id: 'https://lemmy.world/c/videos', icon: 'https://lemmy.world/pictrs/image/icon.png', ...extra } }, moderators } });
  const routes = (login: Reply, found: Reply = community()) => ({
    [`${HOST} /api/v3/site`]: [site], [`${HOST} /api/v3/site#auth`]: [signedSite],
    [`${HOST} /api/v3/user/login`]: [login],
    [`${HOST} /api/v3/community?name=videos#auth`]: [found],
  });
  const ok = { status: 200, body: { jwt: JWT, registration_created: false, verify_email_sent: false } };

  it('signs in once, finds the community and stores the session sealed without the password', async () => {
    server(routes(ok));
    const res = await connectLemmy(post('lemmy/connect', { instance: 'lemmy.world', username: '@anna', password: PASSWORD, community: '!videos' }));
    expect(res.status).toBe(200);
    expect(JSON.parse(sent('/api/v3/user/login')[0].body)).toEqual({ username_or_email: 'anna', password: PASSWORD });
    expect(sent('/api/v3/community?name=videos')[0].headers.Authorization).toBe('Bearer ' + JWT);
    const id = 'lemmy:5@lemmy.world/33';
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { id, userId: 'owner', title: '!videos@lemmy.world (@anna@lemmy.world)', thumbnail: 'https://lemmy.world/pictrs/image/icon.png', platform: 'LEMMY' } }));
    expect(openLemmyGrant('owner', id, savedToken())).toEqual({ host: HOST, jwt: JWT, personId: 5, communityId: 33 });
    expect(savedToken()).not.toContain(JWT);
    const all = await everything(res);
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain(JWT);
  });

  it('passes the two-factor code and explains login refusals', async () => {
    const code = async (body: object) => { const res = await connectLemmy(post('lemmy/connect', { instance: HOST, username: 'anna', password: PASSWORD, community: 'videos', ...body }));
      return [res.status, (await error(res))?.code]; };
    server(routes({ status: 400, body: { error: 'missing_totp_token' } }));
    expect(await code({})).toEqual([400, 'lemmy_totp_required']);
    server(routes(ok));
    expect(await code({ totp: '123456' })).toEqual([200, undefined]);
    expect(JSON.parse(sent('/api/v3/user/login').at(-1)!.body)).toMatchObject({ totp_2fa_token: '123456' });
    m.account.upsert.mockClear();
    for (const [lemmy, ours] of [['incorrect_login', 'lemmy_login_invalid'], ['incorrect_totp_token', 'lemmy_totp_invalid'],
      ['email_not_verified', 'lemmy_email_unverified'], ['registration_application_is_pending', 'lemmy_registration_pending'],
      ['site_ban', 'lemmy_account_blocked'], ['something_new', 'lemmy_login_invalid']]) {
      server(routes({ status: 400, body: { error: lemmy } }));
      expect(await code({})).toEqual([400, ours]);
    }
    expect(await code({ community: 'not a community!' })).toEqual([400, 'lemmy_community_invalid']);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('refuses a missing, removed or moderators-only community, and fetches a remote one through resolve_object', async () => {
    const code = async (community: string) => { const res = await connectLemmy(post('lemmy/connect', { instance: HOST, username: 'anna', password: PASSWORD, community }));
      return [res.status, (await error(res))?.code]; };
    server(routes(ok, { status: 404, body: { error: 'couldnt_find_community' } }));
    expect(await code('videos')).toEqual([400, 'lemmy_community_not_found']);
    server(routes(ok, community({ removed: true })));
    expect(await code('videos')).toEqual([400, 'lemmy_community_not_found']);
    server(routes(ok, community({ posting_restricted_to_mods: true })));
    expect(await code('videos')).toEqual([400, 'lemmy_community_restricted']);
    server(routes(ok, community({ posting_restricted_to_mods: true }, [{ moderator: { id: 5 } }])));
    expect((await code('videos'))[0]).toBe(200);

    m.channel.upsert.mockClear();
    server({ ...routes(ok),
      [`${HOST} /api/v3/community?name=clips%40lemmy.ml#auth`]: [{ status: 404, body: { error: 'couldnt_find_community' } }],
      [`${HOST} /api/v3/resolve_object?q=!clips%40lemmy.ml#auth`]: [{ status: 200, body: { community: { community: { id: 91, name: 'clips' } } } }],
      [`${HOST} /api/v3/community?id=91#auth`]: [community({ id: 91, name: 'clips', actor_id: 'https://lemmy.ml/c/clips', icon: null })],
    });
    expect(await code('https://lemmy.ml/c/clips')).toEqual([200, undefined]);
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ id: 'lemmy:5@lemmy.world/91',
      title: '!clips@lemmy.ml (@anna@lemmy.world)' }) }));
  });

  it('reads community names in every usual form', () => {
    expect(lemmyCommunityName('!videos@lemmy.world', 'lemmy.world')).toBe('videos');
    expect(lemmyCommunityName('Videos@Lemmy.ML', 'lemmy.world')).toBe('videos@lemmy.ml');
    expect(lemmyCommunityName('https://lemmy.world/c/clips@lemmy.ml', 'lemmy.world')).toBe('clips@lemmy.ml');
    expect(lemmyCommunityName('videos@localhost', 'lemmy.world')).toBeNull();
    expect(lemmyCommunityName('two words', 'lemmy.world')).toBeNull();
  });
});

describe('Nostr', () => {
  const status = (id: string, wait = 3000) => nostrConnectStatusRoute(post('nostr/connect/status', { id }), wait);
  const start = async (body: object, net: ReturnType<typeof fakeNostr>) => {
    const res = await startNostrConnectRoute(post('nostr/connect', body), net.opener);
    return { res, body: await res.clone().json() };
  };
  const profile = (user: { secret: string }) => [
    signEvent({ kind: 0, created_at: 100, tags: [], content: JSON.stringify({ name: 'anna', display_name: 'Anna Clips', picture: 'https://cdn.anna.social/a.jpg' }) }, user.secret),
    signEvent({ kind: 10002, created_at: 100, tags: [['r', 'wss://relay.anna.social'], ['r', 'wss://read.anna.social', 'read'], ['r', 'ws://plain.example']], content: '' }, user.secret),
    signEvent({ kind: 10063, created_at: 100, tags: [['server', 'https://blossom.anna.social'], ['server', 'http://bad.example']], content: '' }, user.secret),
  ];

  it('connects through a bunker link: connect with the secret, the person key, the lists, a sealed client key', async () => {
    const net = fakeNostr({ profile });
    const bunker = `bunker://${net.signer.pubkey}?relay=wss%3A%2F%2Frelay.signer-app.net&secret=s3cr3t-once`;
    const { res, body } = await start({ bunker, timezone: 'Asia/Almaty' }, net);
    expect(res.status).toBe(200);
    expect(body.pending).toMatchObject({ uri: null, approvalUrl: null });
    const saved = await status(body.pending.id);
    expect(saved.status).toBe(200);
    expect(net.requests.map(r => r.method)).toEqual(['connect', 'get_public_key', 'switch_relays']);
    const [connect] = net.requests;
    expect(connect.params).toEqual([net.signer.pubkey, 's3cr3t-once', 'sign_event:1,sign_event:24242',
      JSON.stringify({ name: 'Auto Post Scheduler', url: 'https://tubeforge.co/autopost' })]);
    const id = 'nostr:' + net.user.pubkey;
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { id, userId: 'owner', title: 'Anna Clips', thumbnail: 'https://cdn.anna.social/a.jpg', platform: 'NOSTR' } }));
    const grant = openNostrGrant('owner', id, savedToken());
    expect(grant).toMatchObject({ signerPubkey: net.signer.pubkey, userPubkey: net.user.pubkey, signerRelays: ['wss://relay.signer-app.net'],
      blossom: ['https://blossom.anna.social'] });
    expect(grant.writeRelays[0]).toBe('wss://relay.anna.social');
    expect(grant.writeRelays).not.toContain('wss://read.anna.social');
    expect(grant.clientSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(connect.client).toBe((await import('@/lib/autopost/social/nostr-crypto')).publicKeyOf(grant.clientSecret));
    const all = await everything(saved);
    expect(all).not.toContain(grant.clientSecret);
    expect(all).not.toContain('s3cr3t-once');
    expect(all).not.toContain(net.user.secret);
    // A second poll answers the same saved channel.
    expect((await status(body.pending.id)).status).toBe(200);
    expect(m.channel.upsert).toHaveBeenCalledTimes(1);
  });

  it('hands out a nostrconnect link and accepts only the signer that returns our secret', async () => {
    const net = fakeNostr();
    const { body } = await start({}, net);
    const uri = new URL(body.pending.uri.replace(/^nostrconnect:/, 'https:'));
    expect(uri.searchParams.getAll('relay')).toEqual(['wss://relay.nsec.app', 'wss://relay.primal.net']);
    expect(uri.searchParams.get('perms')).toBe('sign_event:1,sign_event:24242');
    expect(uri.searchParams.get('secret')).toMatch(/^[0-9a-f]{32}$/);
    expect((await status(body.pending.id, 50)).status).toBe(200);
    await vi.waitFor(() => expect(net.subs.length).toBeGreaterThan(0));
    // A signer with a wrong secret is ignored.
    net.scan(body.pending.uri.replace(/secret=[0-9a-f]+/, 'secret=forged'));
    expect((await (await status(body.pending.id, 50)).json()).pending.id).toBe(body.pending.id);
    net.scan(body.pending.uri);
    const saved = await status(body.pending.id);
    expect(saved.status).toBe(200);
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ id: 'nostr:' + net.user.pubkey,
      title: expect.stringMatching(/^npub1.{5}….{4}$/) }) }));
  });

  it('shows the approval page the signer asks for, then finishes', async () => {
    const net = fakeNostr({ approval: ['connect'] });
    const { body } = await start({ bunker: `bunker://${net.signer.pubkey}?relay=wss://relay.signer-app.net` }, net);
    const waiting = await (await status(body.pending.id)).json();
    expect(waiting.pending.approvalUrl).toMatch(/^https:\/\/signer\.example\/approve\?req=/);
    net.approve('connect');
    expect((await status(body.pending.id)).status).toBe(200);
  });

  it('maps refusals and keeps sessions private', async () => {
    const code = async (res: Response) => [res.status, (await error(res))?.code];
    let net = fakeNostr({ refuse: { connect: 'user declined' } });
    expect(await code((await start({ bunker: 'nsec1secretkeylookalike' }, net)).res)).toEqual([400, 'nostr_bunker_invalid']);
    expect(await code((await start({ bunker: 'bunker://abc?relay=wss://relay.signer-app.net' }, net)).res)).toEqual([400, 'nostr_bunker_invalid']);
    expect(await code((await start({ bunker: `bunker://${net.signer.pubkey}?relay=ws://relay.signer-app.net` }, net)).res)).toEqual([400, 'nostr_bunker_invalid']);
    let started = await start({ bunker: `bunker://${net.signer.pubkey}?relay=wss://relay.signer-app.net` }, net);
    expect(await code(await status(started.body.pending.id))).toEqual([400, 'nostr_signer_rejected']);

    net = fakeNostr({ down: ['wss://relay.signer-app.net'] });
    started = await start({ bunker: `bunker://${net.signer.pubkey}?relay=wss://relay.signer-app.net` }, net);
    expect(await code(await status(started.body.pending.id))).toEqual([502, 'nostr_relays_unreachable']);

    net = fakeNostr();
    started = await start({ bunker: `bunker://${net.signer.pubkey}?relay=wss://relay.signer-app.net` }, net);
    m.user.mockResolvedValueOnce({ userId: 'stranger', apiKeyId: 'key-2' });
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner,stranger');
    expect(await code(await status(started.body.pending.id))).toEqual([404, 'nostr_session_expired']);
    expect(await code(await status('8d3c7a4e-1b2f-4c5d-9e6f-a7b8c9d0e1f2'))).toEqual([404, 'nostr_session_expired']);
    // A new start replaces the earlier one.
    const again = await start({ bunker: `bunker://${net.signer.pubkey}?relay=wss://relay.signer-app.net` }, net);
    expect(await code(await status(started.body.pending.id))).toEqual([404, 'nostr_session_expired']);
    expect((await status(again.body.pending.id)).status).toBe(200);
  });

  it('reads bunker links strictly', () => {
    const key = fakeNostr().signer.pubkey;
    expect(parseBunkerUrl(`bunker://${key}?relay=wss://a.relay.net&relay=wss://a.relay.net/&relay=wss://b.relay.net:444&secret=x`))
      .toEqual({ signerPubkey: key, relays: ['wss://a.relay.net'], secret: 'x' });
    expect(parseBunkerUrl(`bunker://${key}`)).toBeNull();
    expect(parseBunkerUrl(`bunker://${key}?relay=wss://10.0.0.1`)).toBeNull();
    expect(parseBunkerUrl(`bunker://${key}?relay=wss://relay.localhost`)).toBeNull();
  });
});
