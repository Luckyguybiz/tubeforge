// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { advanceMastodonDelivery, type MastodonDelivery } from '@/lib/autopost/social/mastodon-delivery';

afterEach(() => vi.useRealTimers());

function fixture() {
  vi.useFakeTimers();
  const client = { upload: vi.fn().mockResolvedValue('42'), ready: vi.fn(), publish: vi.fn().mockResolvedValue('100') };
  const input = { jobId: 'stable-job', caption: 'Demo', description: 'Clip', visibility: 'private' as const,
    openFile: vi.fn().mockResolvedValue(new Blob(['video'])) };
  let checkpoint: MastodonDelivery = { stage: 'new' };
  const save = vi.fn(async (s: MastodonDelivery) => { checkpoint = s; });
  const tick = () => advanceMastodonDelivery(checkpoint, input, client, save);
  return { client, input, save, tick };
}

it('resumes from the attachment, polls when due, and only publishes once', async () => {
  const f = fixture();
  await f.tick();
  await f.tick();
  expect(f.client.ready).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  f.client.ready.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await f.tick();
  expect(f.client.publish).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  await f.tick();
  expect(await f.tick()).toEqual({stage:'published',mediaId:'42',remoteId:'100'});
  expect(f.client.publish.mock.calls).toEqual([['42','Demo','private','stable-job']]);
  expect(f.input.openFile).toHaveBeenCalledTimes(1);
});

it('stops a replay after a lost create-status response', async () => {
  const f = fixture();
  await f.tick();
  vi.advanceTimersByTime(60_000);
  f.client.ready.mockResolvedValue(true);
  f.client.publish.mockRejectedValueOnce(new Error('lost reply'));
  await expect(f.tick()).rejects.toThrow('lost reply');
  await expect(f.tick()).rejects.toMatchObject({uncertain:true,providerCode:'unknown_delivery'});
  expect(f.client.publish).toHaveBeenCalledTimes(1);
});

it('does not send if the pre-publication checkpoint cannot be saved', async () => {
  const f = fixture();
  await f.tick();
  vi.advanceTimersByTime(60_000);
  f.client.ready.mockResolvedValue(true);
  f.save.mockRejectedValueOnce(new Error('lease lost'));
  await expect(f.tick()).rejects.toThrow('lease lost');
  expect(f.client.publish).not.toHaveBeenCalled();
});
