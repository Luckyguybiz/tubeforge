// @vitest-environment node
/** Scheduled delivery to SmugMug: one signed raw upload into the channel's album, never sent twice. */
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; id_token: string | null };
const m = vi.hoisted(() => ({ row: null as Row | null, findFirst: vi.fn(), updateMany: vi.fn(), file: '' }));
vi.mock('@/server/db', () => ({ db: { account: { findFirst: m.findFirst, updateMany: m.updateMany } } }));
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));

const { advanceSmugmugDelivery, smugmugError } = await import('@/lib/autopost/social/smugmug-delivery');
const { SmugmugProfile, smugmugKeyId } = await import('@/lib/autopost/social/smugmug-api');
const { openProfile, sealProfile } = await import('@/lib/autopost/social/instance-profile');
const { sealToken } = await import('@/lib/autopost/social/security');

const CHANNEL = 'smugmug:Golden-Hour';
const CONTEXT = 'owner:smugmug:' + CHANNEL;
const ALBUM = '/api/v2/album/Ab12Cd';
const UPLOAD = 'https://upload.smugmug.com/';
const BYTES = 'video-bytes';
const uploaded = () => Response.json({ stat: 'ok', method: 'smugmug.images.upload', Image: {
  ImageUri: '/api/v2/album/Ab12Cd/image/Xy98-0', AlbumImageUri: '/api/v2/album/Ab12Cd/image/Xy98-0', StatusImageReplaceUri: null,
  URL: 'http://golden-hour.smugmug.com/Auto-Post-Scheduler/i-Xy98' } });
const albumFound = () => Response.json({ Response: { Album: { Uri: ALBUM, WebUri: 'https://golden-hour.smugmug.com/Auto-Post-Scheduler' } } });

const job = (title = 'Закат на море', description: string | null = 'Первый день\n\nДо завтра') =>
  ({ userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description, durationSec: 42 });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'smugmug', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j = job()) => advanceSmugmugDelivery(state, j, save) };
}
let fetcher: ReturnType<typeof vi.fn>;
const uploads = () => (fetcher.mock.calls as [string, RequestInit][]).filter(([url]) => url === UPLOAD);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_SMUGMUG_API_KEY', 'consumer-key');
  vi.stubEnv('AUTOPOST_SMUGMUG_API_SECRET', 'consumer-secret');
  const dir = mkdtempSync(join(tmpdir(), 'smugmug-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, BYTES);
  m.row = { id: 'acc', access_token: sealToken('access-token', CONTEXT + ':access'), refresh_token: sealToken('token-secret', CONTEXT + ':refresh'),
    id_token: sealProfile('owner', 'smugmug', CHANNEL, { nickName: 'Golden-Hour', albumUri: ALBUM, albumUrl: 'https://golden-hour.smugmug.com/Auto-Post-Scheduler' }) };
  m.findFirst.mockImplementation(async ({ where }: { where: { session_state?: string } }) =>
    m.row && (!where.session_state || where.session_state === smugmugKeyId({ key: 'consumer-key', secret: '' })) ? { ...m.row } : null);
  m.updateMany.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; return { count: 1 }; });
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('scheduled delivery to SmugMug', () => {
  it('checks the album, saves the step, then uploads the raw file with the SmugMug headers', async () => {
    fetcher.mockResolvedValueOnce(albumFound()).mockResolvedValueOnce(uploaded());
    const d = run();
    await d.step();
    expect(d.stages).toEqual(['publishing', 'published']);
    expect(d.state).toMatchObject({ stage: 'published', remoteId: '/api/v2/album/Ab12Cd/image/Xy98-0',
      externalUrl: 'https://golden-hour.smugmug.com/Auto-Post-Scheduler/i-Xy98' });
    expect((fetcher.mock.calls[0] as [string])[0]).toBe('https://api.smugmug.com' + ALBUM);

    const [[, init]] = uploads();
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Smug-AlbumUri']).toBe(ALBUM);
    expect(headers['X-Smug-ResponseType']).toBe('JSON');
    expect(headers['X-Smug-Version']).toBe('v2');
    expect(headers['Content-Type']).toBe('video/mp4');
    expect(headers['Content-MD5']).toBe(createHash('md5').update(BYTES).digest('base64'));
    expect(Buffer.from(headers['X-Smug-Title'], 'latin1').toString('utf8')).toBe('Закат на море');
    expect(Buffer.from(headers['X-Smug-Caption'], 'latin1').toString('utf8')).toBe('Первый день До завтра');
    expect(headers.Authorization).toMatch(/^OAuth .*oauth_token="access-token"/);
    expect(headers.Authorization).toContain('oauth_signature_method="HMAC-SHA1"');
    expect(headers.Authorization).not.toContain('token-secret');
    expect(await (init.body as Blob).text()).toBe(BYTES);
  });

  it('finds or creates the album again when the stored one was deleted', async () => {
    fetcher
      .mockResolvedValueOnce(Response.json({ Code: 404, Message: 'Not Found' }, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ Response: { User: { NickName: 'Golden-Hour', Uris: { Node: { Uri: '/api/v2/node/Rt9xQ' } } } } }))
      .mockResolvedValueOnce(Response.json({ Response: { Node: [] } }))
      .mockResolvedValueOnce(Response.json({ Response: { Node: { Type: 'Album', UrlName: 'Auto-Post-Scheduler',
        WebUri: 'https://golden-hour.smugmug.com/Auto-Post-Scheduler', Uris: { Album: { Uri: '/api/v2/album/New123' } } } } }, { status: 201 }))
      .mockResolvedValueOnce(uploaded());
    const d = run();
    await d.step();
    expect(d.state.stage).toBe('published');
    expect((uploads()[0][1].headers as Record<string, string>)['X-Smug-AlbumUri']).toBe('/api/v2/album/New123');
    expect(openProfile(SmugmugProfile, 'owner', 'smugmug', CHANNEL, m.row!.id_token)?.albumUri).toBe('/api/v2/album/New123');
  });

  it('starts over after a definite refusal and never resends a lost answer', async () => {
    fetcher.mockResolvedValueOnce(albumFound()).mockResolvedValueOnce(Response.json({ stat: 'fail', code: 5, message: 'system error' }));
    const refused = run();
    await expect(refused.step()).rejects.toMatchObject({ code: 'rejected', uncertain: false, providerCode: 'smugmug_upload_refused' });
    expect(refused.stages).toEqual(['publishing', 'new']);

    fetcher.mockReset();
    fetcher.mockResolvedValueOnce(albumFound()).mockRejectedValueOnce(new TypeError('fetch failed'));
    const lost = run();
    await expect(lost.step()).rejects.toMatchObject({ code: 'network', uncertain: true, providerCode: 'unknown_delivery' });
    expect(lost.state.stage).toBe('publishing');
    await expect(lost.step()).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(uploads()).toHaveLength(1);
  });

  it('treats a 2xx answer without a readable image, or a 5xx, as delivered but unknown', async () => {
    fetcher.mockResolvedValueOnce(albumFound()).mockResolvedValueOnce(Response.json({ stat: 'ok' }));
    await expect(run().step()).rejects.toMatchObject({ uncertain: true });
    fetcher.mockResolvedValueOnce(albumFound()).mockResolvedValueOnce(new Response('Bad gateway', { status: 502 }));
    await expect(run().step()).rejects.toMatchObject({ uncertain: true });
  });

  it('marks a revoked grant for reconnection and maps limits', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ Code: 401, Message: 'Unauthorized' }, { status: 401 }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'auth' });
    expect(d.save).not.toHaveBeenCalled();
    expect(uploads()).toHaveLength(0);
    const { SmugmugUploadError } = await import('@/lib/autopost/social/smugmug-delivery');
    expect(smugmugError(new SmugmugUploadError(429, null))).toMatchObject({ code: 'quota', retryable: true, providerCode: 'smugmug_rate_limit' });
    expect(smugmugError(new SmugmugUploadError(413, null))).toMatchObject({ providerCode: 'smugmug_video_too_large', uncertain: false });
  });

  it('refuses a WebM file, a long caption or a changed API key before anything is sent', async () => {
    m.file = m.file.replace(/\.mp4$/, '.webm');
    writeFileSync(m.file, BYTES);
    await expect(run().step()).rejects.toMatchObject({ code: 'rejected', providerCode: 'smugmug_video_format' });
    m.file = m.file.replace(/\.webm$/, '.mp4');
    await expect(run().step(job('Title', 'x'.repeat(2001)))).rejects.toMatchObject({ providerCode: 'caption_too_long' });
    vi.stubEnv('AUTOPOST_SMUGMUG_API_KEY', 'another-key');
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    vi.stubEnv('AUTOPOST_SMUGMUG_API_KEY', 'consumer-key');
    await expect(run().step({ ...job(), durationSec: 1201 })).rejects.toMatchObject({ providerCode: 'video_duration' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
