// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn() }));
vi.mock('@/server/db', () => {
  // The media release locks its file in a transaction.
  const db = {
    uploadJob: { findFirst: m.findFirst, findMany: m.findMany },
    $queryRaw: async () => [{ locked: 1 }],
    $transaction: async (work: (tx: unknown) => unknown) => work(db),
  };
  return { db };
});

const root = mkdtempSync(join(tmpdir(), 'token-media-'));
const USER = 'owner_user_1';
const FILE = 'A'.repeat(32);
let media: typeof import('@/lib/autopost/media');
let release: typeof import('@/lib/autopost/release-media');

beforeAll(async () => {
  vi.stubEnv('AUTOPOST_MEDIA_DIR', root);
  vi.stubEnv('AUTH_SECRET', 'test-media-secret-'.padEnd(40, 'x'));
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://tubeforge.co');
  mkdirSync(join(root, USER));
  media = await import('@/lib/autopost/media');
  release = await import('@/lib/autopost/release-media');
});
beforeEach(() => { vi.clearAllMocks(); });

describe('frames for networks that show a preview from a link', () => {
  it('returns the signed https link of the stored frame', async () => {
    writeFileSync(join(root, USER, FILE + '.mp4'), 'video');
    writeFileSync(join(root, USER, FILE + '.jpg'), 'jpeg-bytes');
    const thumb = await media.publicThumbnail(media.mediaUrl(USER, FILE, 'video', 'mp4'));
    expect(thumb).toEqual({ url: media.mediaUrl(USER, FILE, 'thumb'), path: join(root, USER, FILE + '.jpg'), size: 10 });
    expect(thumb!.url).toMatch(/^https:\/\/tubeforge\.co\/api\/v1\/mobile\/media\/owner_user_1\/A{32}\.jpg\?s=/);
    expect(media.resolveSigned(USER, FILE + '.jpg', new URL(thumb!.url).searchParams.get('s'))).toBe(thumb!.path);
  });

  it('refuses links that are not ours or carry a wrong signature', async () => {
    expect(await media.publicThumbnail('https://evil.example/api/v1/mobile/media/owner_user_1/' + FILE + '.mp4?s=x')).toBeNull();
    expect(await media.publicThumbnail(media.mediaUrl(USER, FILE, 'video', 'mp4').replace(/s=.*/, 's=forged'))).toBeNull();
  });
});

describe('keeping files that Viber and LINE play from our link', () => {
  const url = 'https://tubeforge.co/api/v1/mobile/media/owner_user_1/' + 'B'.repeat(32) + '.mp4?s=sig';

  it('never releases the file of a published Viber or LINE post', async () => {
    await release.releaseCompletedMedia({ id: 'j1', videoUrl: url, targetPlatform: 'LINE' });
    await release.releaseCompletedMedia({ id: 'j2', videoUrl: url, targetPlatform: 'VIBER' });
    expect(m.findFirst).not.toHaveBeenCalled();
  });

  it('keeps a shared file while a completed Viber or LINE post still links to it', async () => {
    m.findFirst.mockResolvedValueOnce({ id: 'line-job' });
    await release.releaseCompletedMedia({ id: 'yt', videoUrl: url, targetPlatform: 'YOUTUBE' });
    expect(m.findFirst).toHaveBeenCalledWith({
      where: { id: { not: 'yt' }, videoUrl: url, OR: [{ status: { not: 'COMPLETED' } }, { targetPlatform: { in: ['VIBER', 'LINE'] } }] },
      select: { id: true },
    });
  });

  it('keeps a shared file on disconnect while a Viber or LINE post of another channel links to it', async () => {
    const video = media.mediaUrl(USER, 'C'.repeat(32), 'video', 'mp4');
    writeFileSync(join(root, USER, 'C'.repeat(32) + '.mp4'), 'video');
    m.findMany.mockResolvedValueOnce([{ status: 'COMPLETED', thumbnailUrl: null, targetPlatform: 'LINE' }]);
    await release.releaseChannelMedia('UC1', [{ videoUrl: video, thumbnailUrl: null }]);
    expect(m.findMany).toHaveBeenCalledWith({ where: { channelId: { not: 'UC1' }, videoUrl: video },
      select: { status: true, thumbnailUrl: true, targetPlatform: true } });
    expect(existsSync(join(root, USER, 'C'.repeat(32) + '.mp4'))).toBe(true);
    m.findMany.mockResolvedValueOnce([{ status: 'COMPLETED', thumbnailUrl: null, targetPlatform: 'YOUTUBE' }]);
    await release.releaseChannelMedia('UC1', [{ videoUrl: video, thumbnailUrl: null }]);
    expect(existsSync(join(root, USER, 'C'.repeat(32) + '.mp4'))).toBe(false);
  });
});
