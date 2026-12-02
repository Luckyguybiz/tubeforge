// @vitest-environment node
/** Scheduled delivery to PeerTube, Lemmy and Nostr: request shapes, saved steps, resumption and error mapping. */
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';
import { fakeNostr } from './nostr-fake';

type Row = { id: string; access_token: string | null; expires_at?: number | null };
type Reply = { status: number; body?: unknown; headers?: Record<string, string> };
type Init = { method?: string; headers?: Record<string, string>; body?: unknown };
const m = vi.hoisted(() => ({ row: null as Row | null, findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn(), lock: vi.fn(),
  channelLost: vi.fn(), request: vi.fn(), file: '' }));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, findMany: m.findMany, update: m.update, updateMany: m.updateMany };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, autopostChannel: { updateMany: m.channelLost }, $queryRaw: m.lock, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));
vi.mock('@/lib/autopost/social/instance-net', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/instance-net')>(), instanceRequest: m.request,
}));

const { advancePeertubeDelivery, peertubeError, renewPeertubeSessions, sealPeertubeGrant, openPeertubeGrant } = await import('@/lib/autopost/social/peertube-delivery');
const { peertubeText, peertubeUploadId, receivedBytes } = await import('@/lib/autopost/social/peertube-api');
const { advanceLemmyDelivery, sealLemmyGrant } = await import('@/lib/autopost/social/lemmy-delivery');
const { lemmyText } = await import('@/lib/autopost/social/lemmy-api');
const { advanceNostrDelivery, sealNostrGrant, nostrNote } = await import('@/lib/autopost/social/nostr-delivery');
const { verifyEvent, bech32Encode, newSecretKey } = await import('@/lib/autopost/social/nostr-crypto');
const { InstanceHttpError } = await import('@/lib/autopost/social/instance-net');

const VIDEO = Buffer.from('0123456789');
const job = (channelId: string, title = 'Morning routine #shorts', description: string | null = 'Day one') =>
  ({ id: 'job-1', userId: 'owner', channelId, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(platform: Delivery['platform'], initial: Partial<Delivery> = {}) {
  let state = { platform, stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; } };
}
function server(handler: (host: string, path: string, init: Init) => Reply | undefined) {
  m.request.mockImplementation(async (host: string, path: string, init: Init = {}) => {
    const reply = handler(host, path, init);
    if (!reply) throw new Error('unexpected request ' + path);
    return { status: reply.status, headers: reply.headers ?? {}, body: Buffer.from(reply.body === undefined ? '' : JSON.stringify(reply.body)) };
  });
}
const calls = (path?: string) => m.request.mock.calls.filter(([, p]) => !path || p === path).map(([, p, init]) => ({ path: p as string, ...(init as Init) }));
const blobText = async (body: unknown) => (body instanceof Blob ? body.text() : String(body));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  const dir = mkdtempSync(join(tmpdir(), 'open-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, VIDEO);
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('PeerTube delivery', () => {
  const CHANNEL = 'peertube:12@framatube.org';
  const grant = (extra: object = {}) => ({ host: 'framatube.org', clientId: 'client', clientSecret: 'secret', accessToken: 'access-1', refreshToken: 'refresh-1',
    expiresAt: Math.floor(Date.now() / 1000) + 80_000, refreshExpiresAt: Math.floor(Date.now() / 1000) + 1_000_000, videoChannelId: 12,
    extensions: ['.mp4', '.webm'], chunkBytes: 4, ...extra });
  const seal = (extra: object = {}) => { m.row = { id: 'acc', access_token: sealPeertubeGrant('owner', CHANNEL, grant(extra)) }; };
  const video = { status: 200, body: { video: { id: 9, uuid: '9c9de5e8-0a1b-4f4c-a51e-1a2b3c4d5e6f', shortUUID: 'kkGMgK9ZtnKfYAgnEtQxbv' } } };
  /** A resumable upload that keeps the bytes it was sent. */
  function peertube(options: { held?: number; status?: number; finish?: 'ok' | 'lost' } = {}) {
    let held = options.held ?? 0;
    server((host, path, init): Reply | undefined => {
      if (path === '/api/v1/videos/upload-resumable') return { status: 201, headers: { location: '//framatube.org/api/v1/videos/upload-resumable?upload_id=up_1' } };
      if (path === '/api/v1/users/token') return { status: 200, body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 86400, refresh_token_expires_in: 1_209_600 } };
      if (path.startsWith('/api/v1/videos/upload-resumable?upload_id=')) {
        const range = init.headers!['Content-Range'];
        if (range === 'bytes */10') {
          if (options.status) return { status: options.status };
          return held >= 10 ? video : { status: 308, headers: held ? { range: `bytes=0-${held - 1}` } : {} };
        }
        const [, from, to] = /^bytes (\d+)-(\d+)\/10$/.exec(range)!.map(Number);
        if (from !== held) return { status: 409 };
        held = to + 1;
        if (held < 10) return { status: 308, headers: { range: `bytes=0-${held - 1}` } };
        if (options.finish === 'lost') throw new Error('socket hang up');
        return video;
      }
      return undefined;
    });
  }

  it('starts a resumable upload with the post text, sends chunks and links the video', async () => {
    seal();
    peertube();
    const r = run('peertube');
    const done = await advancePeertubeDelivery(r.state, job(CHANNEL), r.save);
    expect(r.stages).toEqual(['processing', 'publishing', 'published']);
    expect(done).toMatchObject({ remoteId: '9c9de5e8-0a1b-4f4c-a51e-1a2b3c4d5e6f', externalUrl: 'https://framatube.org/w/kkGMgK9ZtnKfYAgnEtQxbv', target: 'up_1' });
    const [start] = calls('/api/v1/videos/upload-resumable');
    expect(JSON.parse(start.body as string)).toEqual({ name: 'Morning routine #shorts', channelId: 12, privacy: 1, waitTranscoding: true,
      filename: 'video.mp4', description: 'Day one' });
    expect(start.headers).toMatchObject({ Authorization: 'Bearer access-1', 'X-Upload-Content-Length': '10', 'X-Upload-Content-Type': 'video/mp4' });
    const chunks = calls().filter(c => c.method === 'PUT');
    expect(chunks.map(c => c.headers!['Content-Range'])).toEqual(['bytes 0-3/10', 'bytes 4-7/10', 'bytes 8-9/10']);
    expect(await Promise.all(chunks.map(c => blobText(c.body)))).toEqual(['0123', '4567', '89']);
  });

  it('resumes where the server stopped, restarts an expired upload and checks a lost last answer', async () => {
    seal();
    peertube({ held: 8 });
    let r = run('peertube', { stage: 'processing', target: 'up_1' });
    await advancePeertubeDelivery(r.state, job(CHANNEL), r.save);
    expect(calls().filter(c => c.method === 'PUT').map(c => c.headers!['Content-Range'])).toEqual(['bytes */10', 'bytes 8-9/10']);
    expect(r.stages).toEqual(['publishing', 'published']);

    m.request.mockReset();
    peertube({ status: 404 });
    r = run('peertube', { stage: 'processing', target: 'up_old' });
    await advancePeertubeDelivery(r.state, job(CHANNEL), r.save);
    expect(r.stages).toEqual(['new', 'processing', 'publishing', 'published']);

    // The last chunk was lost, the server finished the upload: the video is found, not sent again.
    m.request.mockReset();
    peertube({ finish: 'lost' });
    r = run('peertube');
    await advancePeertubeDelivery(r.state, job(CHANNEL), r.save);
    expect(r.state.stage).toBe('published');

    // A saved publishing step asks the server first.
    m.request.mockReset();
    peertube({ held: 10 });
    r = run('peertube', { stage: 'publishing', target: 'up_1' });
    await advancePeertubeDelivery(r.state, job(CHANNEL), r.save);
    expect(r.state.stage).toBe('published');
    expect(calls()).toHaveLength(1);

    m.request.mockReset();
    peertube({ status: 404 });
    r = run('peertube', { stage: 'publishing', target: 'up_1' });
    await expect(advancePeertubeDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'network', uncertain: true, providerCode: 'unknown_delivery' });
  });

  it('renews an expiring token under the row lock and keeps the refresh token sealed', async () => {
    seal({ expiresAt: Math.floor(Date.now() / 1000) + 60 });
    peertube();
    const r = run('peertube');
    await advancePeertubeDelivery(r.state, job(CHANNEL), r.save);
    const [refresh] = calls('/api/v1/users/token');
    expect(Object.fromEntries(new URLSearchParams(refresh.body as string))).toEqual({ client_id: 'client', client_secret: 'secret',
      grant_type: 'refresh_token', refresh_token: 'refresh-1' });
    expect(m.lock).toHaveBeenCalled();
    expect(openPeertubeGrant('owner', CHANNEL, m.row!.access_token!)).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2' });
    expect(m.row!.expires_at).toBeGreaterThan(Date.now() / 1000 + 13 * 86400);
    expect(m.row!.access_token).not.toContain('refresh-2');
    expect(calls('/api/v1/videos/upload-resumable')[0].headers!.Authorization).toBe('Bearer access-2');
  });

  it('maps refusals and checks the format first', async () => {
    seal({ extensions: ['.webm'] });
    const r = run('peertube');
    await expect(advancePeertubeDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ providerCode: 'peertube_video_format' });
    expect(m.request).not.toHaveBeenCalled();
    const map = (status: number, code = '', last = false) => peertubeError(new InstanceHttpError('PeerTube', 'x', status, code), last);
    expect(map(413, 'quota_reached')).toMatchObject({ code: 'rejected', providerCode: 'peertube_quota_reached' });
    expect(map(413, 'max_file_size_reached')).toMatchObject({ providerCode: 'peertube_video_too_large' });
    expect(map(415)).toMatchObject({ providerCode: 'peertube_video_format' });
    expect(map(401)).toMatchObject({ code: 'auth' });
    expect(map(429)).toMatchObject({ code: 'quota', retryable: true });
    expect(map(403)).toMatchObject({ providerCode: 'peertube_upload_refused' });
    expect(peertubeError(new Error('socket hang up'), true)).toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(peertubeError(new Error('socket hang up'), false)).toMatchObject({ retryable: true, uncertain: false });
  });

  it('renews sessions that run out within three days and marks dead ones', async () => {
    seal();
    m.findMany.mockResolvedValue([{ id: 'acc', userId: 'owner', providerAccountId: CHANNEL }]);
    peertube();
    await renewPeertubeSessions();
    expect(openPeertubeGrant('owner', CHANNEL, m.row!.access_token!).accessToken).toBe('access-2');
    expect(m.findMany.mock.calls[0][0].where.provider).toBe('autopost_peertube');

    seal();
    server(() => ({ status: 400, body: { code: 'invalid_grant' } }));
    await renewPeertubeSessions();
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: 'acc' }, data: { expires_at: expect.any(Number) } });
    expect(m.channelLost).toHaveBeenCalledWith({ where: { channelId: CHANNEL }, data: { connectionLostAt: expect.any(Date) } });
  });

  it('cuts long names and reads upload answers strictly', () => {
    const long = 'A'.repeat(130);
    expect(peertubeText(long, 'Body')).toEqual({ name: 'A'.repeat(119) + '…', description: long + '\n\nBody' });
    expect(peertubeText('Hey', 'ok')).toEqual({ name: 'Hey', description: null });
    expect(peertubeUploadId('/api/v1/videos/upload-resumable?upload_id=abc_1', 'framatube.org')).toBe('abc_1');
    expect(peertubeUploadId('https://evil.example/api/v1/videos/upload-resumable?upload_id=abc', 'framatube.org')).toBeNull();
    expect(receivedBytes('bytes=0-262143')).toBe(262144);
    expect(receivedBytes(undefined)).toBe(0);
  });
});

describe('Lemmy delivery', () => {
  const CHANNEL = 'lemmy:5@lemmy.world/33';
  const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjV9.c2lnbmF0dXJlLXRlc3Q';
  beforeEach(() => { m.row = { id: 'acc', access_token: sealLemmyGrant('owner', CHANNEL, { host: 'lemmy.world', jwt: JWT, personId: 5, communityId: 33 }) }; });
  const lemmy = (upload: Reply | ((path: string) => Reply), created: Reply = { status: 200, body: { post_view: { post: { id: 77 } } } }) => server((host, path) => {
    if (path === '/pictrs/image' || path === '/api/v4/image') return typeof upload === 'function' ? upload(path) : upload;
    if (path === '/api/v3/post') return created;
    return undefined;
  });

  it('uploads the video to pict-rs, saves its link, then posts it to the community', async () => {
    lemmy({ status: 201, body: { msg: 'ok', files: [{ file: 'f3a1b2.mp4', delete_token: 'del' }] } });
    const r = run('lemmy');
    const done = await advanceLemmyDelivery(r.state, job(CHANNEL), r.save);
    expect(r.stages).toEqual(['processing', 'publishing', 'published']);
    expect(done).toMatchObject({ remoteId: '77', externalUrl: 'https://lemmy.world/post/77', uploaded: { url: 'https://lemmy.world/pictrs/image/f3a1b2.mp4' } });
    const [upload] = calls('/pictrs/image');
    expect(upload.headers).toMatchObject({ Authorization: 'Bearer ' + JWT });
    expect(upload.headers!['Content-Type']).toMatch(/^multipart\/form-data; boundary=/);
    expect(await blobText(upload.body)).toContain('name="images[]"; filename="video.mp4"');
    expect(JSON.parse(calls('/api/v3/post')[0].body as string)).toEqual({ name: 'Morning routine #shorts', community_id: 33,
      url: 'https://lemmy.world/pictrs/image/f3a1b2.mp4', body: 'Day one' });
  });

  it('uses the Lemmy 1.0 image route when the old one is gone', async () => {
    lemmy(path => (path === '/pictrs/image' ? { status: 404 } : { status: 200, body: { image_url: 'https://lemmy.world/api/v4/image/f3a1b2.mp4', filename: 'f3a1b2.mp4' } }));
    const r = run('lemmy');
    await advanceLemmyDelivery(r.state, job(CHANNEL), r.save);
    expect(r.state.uploaded?.url).toBe('https://lemmy.world/api/v4/image/f3a1b2.mp4');
  });

  it('explains a server that does not take video and maps post refusals', async () => {
    lemmy({ status: 400, body: { msg: 'Validation error', code: 'video-disabled' } });
    let r = run('lemmy');
    await expect(advanceLemmyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ code: 'rejected', providerCode: 'lemmy_video_not_accepted' });
    lemmy({ status: 413 });
    await expect(advanceLemmyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ providerCode: 'lemmy_video_too_large' });
    lemmy({ status: 201, body: { msg: 'ok', files: [] } });
    await expect(advanceLemmyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ providerCode: 'lemmy_video_not_accepted' });

    const uploaded = { stage: 'processing' as const, uploaded: { url: 'https://lemmy.world/pictrs/image/f.mp4', thumbnail: null } };
    for (const [answer, expected] of [
      [{ status: 400, body: { error: 'banned_from_community' } }, { code: 'rejected', providerCode: 'lemmy_banned' }],
      [{ status: 400, body: { error: 'only_mods_can_post_in_community' } }, { providerCode: 'lemmy_community_restricted' }],
      [{ status: 400, body: { error: 'rate_limit_error' } }, { code: 'quota', retryable: true }],
      [{ status: 401, body: { error: 'not_logged_in' } }, { code: 'auth' }],
    ] as const) {
      lemmy({ status: 500 }, answer);
      r = run('lemmy', uploaded);
      await expect(advanceLemmyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject(expected);
      expect(r.state.stage).toBe('processing');
    }
    expect(calls('/pictrs/image')).toHaveLength(3);
  });

  it('never resends a post whose answer was lost', async () => {
    lemmy({ status: 500 }, { status: 502 });
    m.request.mockRejectedValueOnce(new Error('socket hang up'));
    let r = run('lemmy', { stage: 'processing', uploaded: { url: 'https://lemmy.world/pictrs/image/f.mp4', thumbnail: null } });
    await expect(advanceLemmyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(r.state.stage).toBe('publishing');
    m.request.mockClear();
    r = run('lemmy', r.state);
    await expect(advanceLemmyDelivery(r.state, job(CHANNEL), r.save)).rejects.toMatchObject({ providerCode: 'unknown_delivery' });
    expect(m.request).not.toHaveBeenCalled();
  });

  it('refuses a sealed session of another channel and cuts long titles', async () => {
    const r = run('lemmy');
    await expect(advanceLemmyDelivery(r.state, job('lemmy:5@lemmy.world/34'), r.save)).rejects.toMatchObject({ code: 'auth' });
    expect(lemmyText('B'.repeat(210), 'Desc')).toEqual({ name: 'B'.repeat(199) + '…', body: 'B'.repeat(210) + '\n\nDesc' });
    expect(lemmyText('Line\nbreak', null)).toEqual({ name: 'Line break', body: null });
  });
});

describe('Nostr delivery', () => {
  const SHA = createHash('sha256').update(VIDEO).digest('hex');
  let net: ReturnType<typeof fakeNostr>;
  let channel: string;
  const seal = (extra: object = {}) => {
    channel = 'nostr:' + net.user.pubkey;
    m.row = { id: 'acc', access_token: sealNostrGrant('owner', channel, { clientSecret: newSecretKey(), signerPubkey: net.signer.pubkey,
      userPubkey: net.user.pubkey, signerRelays: ['wss://relay.signer-app.net'], writeRelays: ['wss://relay.anna.social'],
      blossom: ['https://blossom.anna.social'], ...extra }) };
  };
  const blossom = (reply?: Reply) => server((host, path) => {
    if (host === 'blossom.anna.social' && path === '/upload') {
      return reply ?? { status: 201, body: { url: `https://cdn.anna.social/${SHA}.mp4`, sha256: SHA, size: 10, type: 'video/mp4', uploaded: 1 } };
    }
    return undefined;
  });
  const deps = () => ({ opener: net.opener, signMs: 300, publishMs: 300 });
  beforeEach(() => { net = fakeNostr(); seal(); });

  it('uploads to Blossom with a signed authorization, gets the note signed and publishes it', async () => {
    blossom();
    const r = run('nostr');
    const done = await advanceNostrDelivery(r.state, job(channel), r.save, deps());
    expect(r.stages).toEqual(['processing', 'publishing', 'published']);
    const [upload] = calls('/upload');
    expect(upload.method).toBe('PUT');
    expect(upload.headers).toMatchObject({ 'Content-Type': 'video/mp4', 'X-SHA-256': SHA });
    const auth = JSON.parse(Buffer.from(upload.headers!.Authorization.replace(/^Nostr /, ''), 'base64url').toString());
    expect(verifyEvent(auth)).toBe(true);
    expect(auth).toMatchObject({ kind: 24242, pubkey: net.user.pubkey, content: 'Upload video' });
    expect(auth.tags).toEqual(expect.arrayContaining([['t', 'upload'], ['x', SHA], ['server', 'blossom.anna.social']]));
    expect(net.requests.map(q => q.method)).toEqual(['sign_event', 'sign_event']);

    const note = net.published[0].event;
    expect(verifyEvent(note)).toBe(true);
    expect(note).toMatchObject({ kind: 1, pubkey: net.user.pubkey, content: `Morning routine #shorts\n\nDay one\n\nhttps://cdn.anna.social/${SHA}.mp4` });
    expect(note.tags).toEqual([['imeta', `url https://cdn.anna.social/${SHA}.mp4`, 'm video/mp4', `x ${SHA}`, 'size 10']]);
    expect(net.published.map(p => p.relay)).toEqual(expect.arrayContaining(['wss://relay.anna.social', 'wss://relay.damus.io']));
    expect(done).toMatchObject({ remoteId: note.id, externalUrl: 'https://njump.me/' + bech32Encode('note', note.id) });
  });

  it('repeats only the publishing of a saved signed note', async () => {
    blossom();
    net.options = { accept: 'blocked: not on the allow list' };
    let r = run('nostr');
    await expect(advanceNostrDelivery(r.state, job(channel), r.save, deps())).rejects.toMatchObject({ code: 'rejected', providerCode: 'nostr_relays_rejected' });
    expect(r.state.stage).toBe('publishing');
    const signed = r.state.signedEvent!;
    net.options = {};
    m.request.mockClear();
    const before = net.requests.length;
    r = run('nostr', r.state);
    await advanceNostrDelivery(r.state, job(channel), r.save, deps());
    expect(r.state).toMatchObject({ stage: 'published', remoteId: signed.id });
    expect(net.requests.length).toBe(before);
    expect(m.request).not.toHaveBeenCalled();
    expect(net.published.at(-1)!.event).toEqual(signed);

    net.options = { down: ['wss://relay.anna.social', 'wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net'] };
    r = run('nostr', { ...r.state, stage: 'publishing' });
    await expect(advanceNostrDelivery(r.state, job(channel), r.save, deps())).rejects.toMatchObject({ code: 'network', retryable: true, uncertain: false });
  });

  it('fails clearly when the signer is offline, declines or wants an approval', async () => {
    blossom();
    for (const [options, expected] of [
      [{ silent: ['sign_event'] }, 'nostr_signer_offline'],
      [{ refuse: { sign_event: 'permission denied' } }, 'nostr_signer_rejected'],
      [{ approval: ['sign_event'] }, 'nostr_signer_approval'],
    ] as const) {
      net.options = options;
      const r = run('nostr');
      await expect(advanceNostrDelivery(r.state, job(channel), r.save, deps())).rejects.toMatchObject({ code: 'rejected', providerCode: expected });
      expect(r.stages).toEqual([]);
    }
    expect(m.request).not.toHaveBeenCalled();
  });

  it('maps storage refusals and checks the stored file', async () => {
    for (const [status, code] of [[402, 'nostr_storage_payment'], [401, 'nostr_storage_refused'], [413, 'nostr_video_too_large'], [415, 'nostr_video_format']] as const) {
      blossom({ status });
      const r = run('nostr');
      await expect(advanceNostrDelivery(r.state, job(channel), r.save, deps())).rejects.toMatchObject({ code: 'rejected', providerCode: code });
    }
    blossom({ status: 201, body: { url: 'https://cdn.anna.social/x.mp4', sha256: 'f'.repeat(64) } });
    const r = run('nostr');
    await expect(advanceNostrDelivery(r.state, job(channel), r.save, deps())).rejects.toMatchObject({ code: 'invalid_response' });
    expect(r.stages).toEqual([]);
  });

  it('uses the default Blossom server when the person names none and refuses a foreign grant', async () => {
    seal({ blossom: [] });
    server((host, path) => (host === 'blossom.primal.net' && path === '/upload'
      ? { status: 200, body: { url: `https://blossom.primal.net/${SHA}.mp4`, sha256: SHA } } : undefined));
    const r = run('nostr');
    await advanceNostrDelivery(r.state, job(channel), r.save, deps());
    expect(r.state.stage).toBe('published');
    await expect(advanceNostrDelivery(run('nostr').state, job('nostr:' + 'a'.repeat(64)), r.save, deps())).rejects.toMatchObject({ code: 'auth' });
    expect(nostrNote('T', null, { url: 'https://x.example/v.mp4', sha256: SHA, type: 'video/mp4', size: 3 }, 5).content).toBe('T\n\nhttps://x.example/v.mp4');
  });
});
