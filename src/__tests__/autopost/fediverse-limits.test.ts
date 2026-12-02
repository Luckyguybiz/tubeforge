// @vitest-environment node
/** Text and file limits that each Misskey or Pixelfed server (and each WordPress.com site) announced when connected. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadJob } from '@prisma/client';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 's', AUTH_GOOGLE_ID: 'c', AUTH_GOOGLE_SECRET: 'g' } }));
const db = {
  uploadJob: { updateMany: vi.fn(async () => ({ count: 1 })), findUniqueOrThrow: vi.fn(async () => ({ id: 'job1' })) },
  account: { findFirst: vi.fn() },
};
vi.mock('@/server/db', () => ({ db }));

const { editVideo } = await import('@/lib/autopost/service');
const { channelLimits } = await import('@/lib/autopost/social/instance-limits');
const { sealProfile } = await import('@/lib/autopost/social/instance-profile');

const MISSKEY = 'misskey:9abc1234de@mk.example.com';
const PIXELFED = 'pixelfed:700123@pixelfed.social';
const job = (targetPlatform: string, channelId: string) =>
  ({ id: 'job1', userId: 'owner', channelId, status: 'QUEUED', targetPlatform, title: 'Title', description: null }) as unknown as UploadJob;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
});

describe('per-server limits', () => {
  it('uses the Misskey server note limit, naming the network and the limit', async () => {
    db.account.findFirst.mockResolvedValue({ id: 'a', id_token: sealProfile('owner', 'misskey', MISSKEY,
      { host: 'mk.example.com', textMax: 500, fileBytes: null, types: null }) });
    // "Title" + blank line + 493 characters = 500.
    await expect(editVideo(job('MISSKEY', MISSKEY), { description: 'x'.repeat(493) })).resolves.toBeTruthy();
    await expect(editVideo(job('MISSKEY', MISSKEY), { description: 'x'.repeat(494) })).rejects.toMatchObject({
      status: 400, code: 'caption_too_long', extra: { platform: 'misskey', max: 500 } });
    expect(db.account.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'owner', provider: 'autopost_misskey', providerAccountId: MISSKEY } }));
  });

  it('falls back to 2000 characters on Pixelfed without a readable profile', async () => {
    db.account.findFirst.mockResolvedValue(null);
    await expect(editVideo(job('PIXELFED', PIXELFED), { description: 'x'.repeat(1993) })).resolves.toBeTruthy();
    await expect(editVideo(job('PIXELFED', PIXELFED), { description: 'x'.repeat(1994) })).rejects.toMatchObject({
      code: 'caption_too_long', extra: { platform: 'pixelfed', max: 2000 } });
  });

  it('reads the upload limits of each network, and nothing for other networks', async () => {
    db.account.findFirst.mockResolvedValue({ id: 'a', id_token: sealProfile('owner', 'pixelfed', PIXELFED,
      { host: 'pixelfed.social', clientId: '77', textMax: 2000, videoBytes: 15_360_000, types: ['video/mp4'] }) });
    expect(await channelLimits('owner', PIXELFED, 'PIXELFED')).toEqual({ network: 'pixelfed', textMax: 2000, fileBytes: 15_360_000 });
    db.account.findFirst.mockResolvedValue({ id: 'a', id_token: sealProfile('owner', 'wordpress', 'wordpress:1',
      { blogId: '1', extensions: null, maxBytes: 1_000_000 }) });
    expect(await channelLimits('owner', 'wordpress:1', 'WORDPRESS')).toEqual({ network: 'wordpress', textMax: null, fileBytes: 1_000_000 });
    // A profile sealed for another channel does not open.
    expect(await channelLimits('owner', 'wordpress:2', 'WORDPRESS')).toEqual({ network: 'wordpress', textMax: null, fileBytes: null });
    db.account.findFirst.mockClear();
    expect(await channelLimits('owner', 'tumblr:t:x', 'TUMBLR')).toBeNull();
    expect(db.account.findFirst).not.toHaveBeenCalled();
  });
});
