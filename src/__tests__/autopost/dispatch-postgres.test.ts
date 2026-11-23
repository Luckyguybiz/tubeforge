// @vitest-environment node
import { randomUUID } from 'node:crypto';
import type { ChannelPlatform, Prisma } from '@prisma/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { GET } from '@/app/api/cron/youtube-upload-processor/route';
import { afterReconnect, deferForQuota, editVideo, rescheduleVideo, retryVideo, updateSettings } from '@/lib/autopost/service';
import { processSocialQueue } from '@/lib/autopost/social/worker';
import { presentPost } from '@/lib/autopost/present';
import { SocialApi, SocialApiError } from '@/lib/autopost/social/api';

const hooks = vi.hoisted(() => ({
  failCompletionFor: '',
  grant: vi.fn(async () => ({ token: 'fixture-token', login: 'facebook' })),
  afterList: undefined as undefined | ((ids: string[]) => Promise<void>),
}));
vi.mock('@/server/db', async () => {
  const { PrismaClient } = await import('@prisma/client');
  const client = new PrismaClient().$extends({ query: { uploadJob: {
    async updateMany({ args, query }) {
      if (hooks.failCompletionFor && args.where?.id === hooks.failCompletionFor && args.data.status === 'COMPLETED') {
        hooks.failCompletionFor = '';
        throw new Error('Temporary completion write failure');
      }
      return query(args);
    },
    async findMany({ args, query }) {
      const jobs = await query(args);
      if (jobs.length && hooks.afterList) await hooks.afterList(jobs.map(job => job.id).filter((id): id is string => typeof id === 'string'));
      return jobs;
    },
  } } });
  return { db: client };
});
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/server/routers/webhook', () => ({ deliverWebhooks: vi.fn() }));
vi.mock('@/lib/autopost/social/tokens', () => ({ socialGrant: hooks.grant }));

// scripts/test-autopost-dispatch.sh provisions a private socket and disposable database.
describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('PostgreSQL dispatch boundaries', () => {
  let owner: string;
  let channel: string;
  const now = new Date();
  const future = new Date(now.getTime() + 3_600_000);
  const due = new Date(now.getTime() - 5_000);
  const make = (data: Partial<Prisma.UploadJobUncheckedCreateInput> = {}) => db.uploadJob.create({
    data: { userId: owner, channelId: channel, title: 'Original', videoUrl: 'https://example.invalid/demo.mp4',
      consumerRef: 'autopost-app', scheduledAt: due, ...data },
  });
  const read = (id: string) => db.uploadJob.findUniqueOrThrow({ where: { id } });
  it.each(['INSTAGRAM', 'TIKTOK'] as const)('keeps an editable %s caption within the provider limit across partial edits', async targetPlatform => {
    const original = await make({ targetPlatform, title: 'A', description: 'b'.repeat(2196) });
    const titleEdit = await editVideo(original, { title: 'AB' });
    expect(titleEdit.description).toBe(original.description);
    await expect(editVideo(titleEdit, { description: 'b'.repeat(2197) })).rejects.toMatchObject({ code: 'caption_too_long' });
    await expect(editVideo(original, { description: 'b'.repeat(2197) })).rejects.toMatchObject({ status: 409 });
    const stored = await read(original.id);
    expect([stored.title, stored.description]).toEqual(['AB', original.description]);
  });
  const moveAfterList = (id: string, update: Prisma.UploadJobUpdateInput) => {
    hooks.afterList = async ids => {
      if (!ids.includes(id)) return;
      hooks.afterList = undefined;
      await db.uploadJob.update({ where: { id }, data: update });
    };
  };
  const tick = async () => {
    const response = await GET(new Request('http://localhost/api/cron/youtube-upload-processor', {
      headers: { authorization: 'Bearer fixture' },
    }));
    expect(response.status).toBe(200);
    return response.json();
  };
  beforeAll(async () => {
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity.name).toBe('autopost_dispatch_test');
    expect(identity.dir).toBe(process.env.AUTOPOST_DISPATCH_TEST_DIR);
  });
  beforeEach(async () => {
    owner = randomUUID();
    channel = 'ig_' + owner;
    await db.user.create({ data: { id: owner, email: owner + '@example.invalid' } });
    await db.channel.create({ data: { id: channel, userId: owner, title: 'Fixture' } });
    vi.stubEnv('CRON_SECRET', 'fixture');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No live transport in this fixture')));
  });
  afterEach(async () => {
    hooks.afterList = undefined;
    hooks.failCompletionFor = '';
    hooks.grant.mockClear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (owner) await db.user.delete({ where: { id: owner } });
  });
  afterAll(() => db.$disconnect());

  it('only moves one of two different videos into the same manual slot even with no configured gap', async () => {
    await db.autopostChannel.create({data:{channelId:channel, minGapMinutes:0}});
    const jobs = await Promise.all([make({scheduledAt:null}),make({scheduledAt:null})]);
    const results = await Promise.allSettled(jobs.map(job=>rescheduleVideo(job,future.toISOString(),now)));
    expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1);
    expect(results.find(result=>result.status==='rejected')).toMatchObject({reason:{code:'gap'}});
    expect(await db.uploadJob.count({where:{channelId:channel,scheduledAt:future}})).toBe(1);
    expect(await db.uploadJob.count({where:{channelId:channel,scheduledAt:null}})).toBe(1);
  });

  it.each(['INSTAGRAM', 'TIKTOK'] as const)('reschedules only the rejected %s destination on a repeated retry', async targetPlatform => {
    const youtube = await db.channel.create({ data: { id: randomUUID(), userId: owner, title: 'YouTube demo' } });
    const published = await make({ channelId: youtube.id, status: 'COMPLETED', youtubeVideoId: 'abc123xyz09', completedAt: now });
    await db.channel.update({ where: { id: channel }, data: { platform: targetPlatform } });
    await db.autopostChannel.create({ data: { channelId: channel, autopostEnabled: true } });
    const failed = await make({ targetPlatform, status: 'FAILED', startedAt: due, errorMessage: 'Social API rejected',
      metadata: { social: { platform: targetPlatform.toLowerCase(), stage: 'new' } } });
    expect(presentPost(failed).retryRevision).toBe(due.toISOString());
    const results = await Promise.allSettled([retryVideo(failed, now), retryVideo(failed, now)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: { code: 'invalid_state' } });
    const retried = await read(failed.id);
    expect(retried.status).toBe('QUEUED');
    expect(retried.scheduledAt?.getTime() ?? 0).toBeGreaterThan(now.getTime());
    expect(await read(published.id)).toEqual(published);
    expect(await db.uploadJob.count({ where: { userId: owner } })).toBe(2);
  });

  it('delivers a previously rejected Instagram post once while retaining the completed YouTube receipt', async () => {
    const youtube = await db.channel.create({ data: { id: randomUUID(), userId: owner, title: 'YouTube demo' } });
    const published = await make({ channelId: youtube.id, status: 'COMPLETED', youtubeVideoId: 'abc123xyz09', completedAt: now });
    await db.channel.update({ where: { id: channel }, data: { platform: 'INSTAGRAM' } });
    const ig = await make({ targetPlatform: 'INSTAGRAM', metadata: { social: { platform: 'instagram', stage: 'new' } } });
    const start = vi.spyOn(SocialApi.prototype, 'startInstagram')
      .mockRejectedValueOnce(new SocialApiError('rejected'))
      .mockResolvedValueOnce('container-1');
    vi.spyOn(SocialApi.prototype, 'pollInstagram').mockResolvedValue({ ready: true, published: false });
    const publish = vi.spyOn(SocialApi.prototype, 'publishInstagram').mockResolvedValue('post-1');
    const permalink = 'https://www.instagram.com/reel/test-fixture/';
    vi.spyOn(SocialApi.prototype, 'instagramPermalink').mockResolvedValue(permalink);
    await processSocialQueue();
    const rejected = await read(ig.id);
    expect(presentPost(rejected)).toMatchObject({ status: 'failed', platformUrl: null, retryRevision: expect.any(String) });
    expect(presentPost(published).youtubeUrl).toContain('abc123xyz09');
    const tomorrow = new Date(now.getTime() + 25 * 3_600_000);
    const queued = await retryVideo(rejected, tomorrow);
    expect(queued.scheduledAt).not.toBeNull();
    try {
      vi.setSystemTime(new Date(queued.scheduledAt!.getTime() + 1));
      await processSocialQueue();
      expect(presentPost(await read(ig.id))).toMatchObject({ status: 'processing', platformUrl: null });
      vi.setSystemTime(new Date(queued.scheduledAt!.getTime() + 61_000));
      await processSocialQueue();
      await processSocialQueue();
      expect(presentPost(await read(ig.id))).toMatchObject({ status: 'published', platformUrl: permalink });
      expect(start).toHaveBeenCalledTimes(2);
      expect(publish).toHaveBeenCalledOnce();
      expect(await read(published.id)).toEqual(published);
    } finally { vi.useRealTimers(); }
  });

  it('finishes three independently scheduled destinations from one source using only server ticks', async () => {
    const source = 'https://example.invalid/one-source.mp4';
    const session = 'https://www.googleapis.com/upload/fixture-session';
    const videoId = 'Qwerty12345';
    const yt = await db.channel.create({ data: { id: randomUUID(), userId: owner, title: 'YT' } });
    const tt = await db.channel.create({ data: { id: 'tt:' + randomUUID(), userId: owner, title: 'TT', platform: 'TIKTOK' } });
    await db.channel.update({ where: { id: channel }, data: { platform: 'INSTAGRAM' } });
    await db.account.create({ data: { userId: owner, type: 'oauth', provider: 'google', providerAccountId: yt.id, access_token: 'fixture' } });
    const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
    const y = await make({ channelId: yt.id, videoUrl: source, scheduledAt: at(1), privacyStatus: 'unlisted', metadata: { autopost: { madeForKids: false } } });
    const g = await make({ targetPlatform: 'INSTAGRAM', videoUrl: source, scheduledAt: at(4), privacyStatus: 'public', metadata: { social: { platform: 'instagram', stage: 'new' } } });
    const options = { privacyLevel: 'SELF_ONLY', allowComments: false, allowDuet: false, allowStitch: false, brandOrganic: false, brandedContent: false, consent: true };
    const t = await make({ channelId: tt.id, targetPlatform: 'TIKTOK', videoUrl: source, scheduledAt: at(7), privacyStatus: 'private',
      metadata: { autopost: { durationSec: 6 }, social: { platform: 'tiktok', stage: 'new', options } } });
    const permalink = 'https://www.instagram.com/reel/fixture/';
    const youtubeSends = vi.fn();
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (url, init) => {
      const target = new URL(String(url));
      if (target.href === source) return new Response(init?.method === 'HEAD' ? null : new Uint8Array([1, 2, 3]), { headers: { 'Content-Length':'3', 'Content-Type':'video/mp4' } });
      if (target.searchParams.has('uploadType') && init?.method === 'POST') {
        expect(JSON.parse(String(init.body)).status.privacyStatus).toBe('unlisted');
        return new Response(null, {headers:{location:session}});
      }
      if (target.href === session && init?.method === 'PUT') {
        youtubeSends();
        expect([...new Uint8Array(await new Response(init.body).arrayBuffer())]).toEqual([1, 2, 3]);
        return Response.json({id:videoId});
      }
      if (target.searchParams.get('id') === videoId) return Response.json({items:[{id:videoId,snippet:{channelId:yt.id},status:{uploadStatus:'processed',privacyStatus:'unlisted'}}]});
      throw new Error('Unexpected external request in queue fixture');
    }));
    const igStart = vi.spyOn(SocialApi.prototype, 'startInstagram').mockResolvedValue('ig-container');
    vi.spyOn(SocialApi.prototype, 'pollInstagram').mockResolvedValue({ready:true,published:false});
    const igPublish = vi.spyOn(SocialApi.prototype, 'publishInstagram').mockResolvedValue('ig-post');
    vi.spyOn(SocialApi.prototype, 'instagramPermalink').mockResolvedValue(permalink);
    vi.spyOn(SocialApi.prototype, 'creatorInfo').mockResolvedValue({creator_nickname:'Demo',creator_username:'demo',privacy_level_options:['SELF_ONLY'],comment_disabled:false,duet_disabled:false,stitch_disabled:false,max_video_post_duration_sec:60});
    const ttStart = vi.spyOn(SocialApi.prototype, 'startTikTok').mockResolvedValue('tt-upload');
    vi.spyOn(SocialApi.prototype, 'pollTikTok').mockResolvedValue({published:true,remoteId:'1234'});
    const current = async () => Promise.all([y,g,t].map(async j => presentPost(await read(j.id))));
    async function step(minute: number) {
      vi.setSystemTime(at(minute));
      await tick();
      return current();
    }
    try {
      expect((await step(0)).map(p=>p.status)).toEqual(['scheduled','scheduled','scheduled']);
      await step(1);
      expect((await step(3)).map(p=>p.status)).toEqual(['published','scheduled','scheduled']);
      expect((await step(4)).map(p=>p.platformUrl)).toEqual(['https://www.youtube.com/watch?v='+videoId,null,null]);
      expect((await step(6)).map(p=>p.status)).toEqual(['published','published','scheduled']);
      expect((await step(7))[2].platformUrl).toBeNull();
      await step(9);
      const final = await step(10);
      expect(final.map(p=>[p.status,p.visibility,p.platformUrl])).toEqual([
        ['published','unlisted','https://www.youtube.com/watch?v='+videoId],
        ['published','public',permalink],['published','private','https://www.tiktok.com/@demo/video/1234'],
      ]);
      expect(igStart.mock.calls[0]?.[3]).toBe(source);
      expect(ttStart.mock.calls[0]?.slice(2)).toEqual([source,options]);
      for (const send of [youtubeSends,igStart,igPublish,ttStart]) expect(send).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  it.each([true, false])('restores only expired-access deliveries following reconnect (automatic slots: %s)', async autopostEnabled => {
    await db.autopostChannel.create({ data: { channelId: channel, autopostEnabled, connectionLostAt: due } });
    const other = await db.channel.create({ data: { id: randomUUID(), userId: owner, title: 'Other' } });
    const first = await make({ status: 'FAILED', errorMessage: 'Social API auth', createdAt: due });
    const second = await make({ status: 'FAILED', errorMessage: 'invalid_grant', createdAt: now });
    const untouched = await make({ status: 'FAILED', errorMessage: 'unknown_delivery: confirm the post first' });
    const sibling = await make({ channelId: other.id, status: 'FAILED', errorMessage: 'invalid_grant' });
    await Promise.all([afterReconnect(channel, now), afterReconnect(channel, now)]);
    const jobs = await Promise.all([read(first.id), read(second.id)]);
    expect(jobs.map(j => [j.status, j.errorMessage])).toEqual([['QUEUED', null], ['QUEUED', null]]);
    if (autopostEnabled) {
      expect(jobs[0].scheduledAt?.getTime() ?? 0).toBeGreaterThan(now.getTime());
      expect(jobs[1].scheduledAt?.getTime() ?? 0).toBeGreaterThan(jobs[0].scheduledAt!.getTime());
    } else {
      expect(jobs.map(j => j.scheduledAt)).toEqual([null, null]);
    }
    expect((await db.autopostChannel.findUniqueOrThrow({where:{channelId:channel}})).connectionLostAt).toBeNull();
    expect(await read(untouched.id)).toEqual(untouched);
    expect(await read(sibling.id)).toEqual(sibling);
    await afterReconnect(channel, now);
    expect(await Promise.all([read(first.id), read(second.id)])).toEqual(jobs);
  });

  it('reserves separate slots for concurrent quota deferrals and ignores a stale worker', async () => {
    const [first,second] = await Promise.all(['worker1','worker2'].map(lockedBy => make({status:'UPLOADING',lockedBy})));
    expect(await Promise.all([first,second].map(job=>deferForQuota(job,'quotaExceeded',now)))).toEqual([true,true]);
    const records = await Promise.all([read(first.id),read(second.id)]);
    expect(records.every(job=>job.status==='QUEUED' && job.scheduledAt && job.retryCount===1)).toBe(true);
    expect(new Set(records.map(job=>job.scheduledAt?.getTime())).size).toBe(2);
    expect(await deferForQuota(first,'quotaExceeded',now)).toBe(false);
    expect((await read(first.id)).scheduledAt).toEqual(records[0].scheduledAt);
  });

  it.each(['pause', 'disable'] as const)('%s includes overdue and imminent queued jobs', async action => {
    const times = [due, now, new Date(+now + 30_000), new Date(+now + 120_000)];
    const queued = await Promise.all(times.map(scheduledAt => make({ scheduledAt })));
    const boundary = await make({ scheduledAt: future });
    const stock = await make({ scheduledAt: null });
    const underway = await make({ status: 'UPLOADING' });
    const external = await make({ consumerRef: 'other' });
    const completed = await make({ status: 'COMPLETED' });
    const patch = action === 'pause' ? { pausedUntil: future.toISOString() } : { autopostEnabled: false };
    await updateSettings(owner, channel, patch, undefined, now);
    for (const job of queued) {
      const { scheduledAt } = await read(job.id);
      if (action === 'pause') expect(scheduledAt?.getTime()).toBeGreaterThanOrEqual(+future);
      else expect(scheduledAt).toBeNull();
    }
    expect((await read(boundary.id)).scheduledAt).toEqual(action === 'pause' ? future : null);
    expect((await read(stock.id)).scheduledAt).toBeNull();
    for (const job of [underway, external, completed]) expect((await read(job.id)).scheduledAt).toEqual(due);
  });

  it('keeps imminent posts in place when only ordinary scheduling rules change', async () => {
    const imminent = await make({ scheduledAt: new Date(+now + 30_000) });
    const waiting = await make({ scheduledAt: future });
    await updateSettings(owner, channel, { rules: { slotTimes: ['18:45'] } }, undefined, now);
    expect((await read(imminent.id)).scheduledAt).toEqual(imminent.scheduledAt);
    expect((await read(waiting.id)).scheduledAt).not.toEqual(future);
  });

  it('keeps a newer phone pause intact and rolls back rules from a conflicting browser save', async () => {
    const planned = await make();
    const later = new Date(+future + 86400000).toISOString();
    const pause = { pausedUntil: future.toISOString(), expectedPausedUntil: null };
    await updateSettings(owner, channel, pause, undefined, now);
    const scheduled = (await read(planned.id)).scheduledAt;
    await updateSettings(owner, channel, pause, undefined, now);
    expect((await read(planned.id)).scheduledAt).toEqual(scheduled);
    const phone = await updateSettings(owner, channel, { pausedUntil: later }, undefined, now);
    await expect(updateSettings(owner, channel, { pausedUntil: null, expectedPausedUntil: pause.pausedUntil,
      rules: { minGapMinutes: phone.minGapMinutes + 1 } }, undefined, now)).rejects.toMatchObject({ status: 409, code: 'pause_changed' });
    expect(await db.autopostChannel.findUniqueOrThrow({ where: { channelId: channel } })).toMatchObject({
      pausedUntil: new Date(later), minGapMinutes: phone.minGapMinutes,
    });
    await updateSettings(owner, channel, { pausedUntil: null, expectedPausedUntil: later }, undefined, now);
    const current = await db.autopostChannel.findUniqueOrThrow({ where: { channelId: channel } });
    expect(current.pausedUntil).toBeNull();
  });

  it.each<ChannelPlatform>(['YOUTUBE', 'TIKTOK', 'INSTAGRAM'])('%s skips posts moved after the initial queue read', async targetPlatform => {
    for (const scheduledAt of [null, future]) {
      const job = await make({ targetPlatform, metadata: { social: { platform: targetPlatform.toLowerCase(), stage: 'new' } } });
      moveAfterList(job.id, { scheduledAt });
      const result = await tick();
      expect(hooks.afterList).toBeUndefined();
      expect(result.processed).toBe(0);
      expect(result.social.processed).toBe(0);
      expect(await read(job.id)).toMatchObject({ scheduledAt, status: 'QUEUED', startedAt: null, lockedAt: null });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it('dispatches ten ready social deliveries behind deferred checks and old incomplete rows', async () => {
    const queued = { platform: 'instagram', stage: 'new' };
    const delayed = { platform: 'instagram', stage: 'processing', providerId: 'wait', nextCheckAt: future.toISOString() };
    const older = new Date(+due - 60_000);
    await db.uploadJob.createMany({ data: Array.from({ length: 50 }, (_, index) => ({
      userId: owner, channelId: channel, targetPlatform: 'INSTAGRAM' as const, title: 'Waiting', videoUrl: 'https://example.invalid/clip.mp4',
      consumerRef: 'autopost-app', status: 'UPLOADING' as const, createdAt: older,
      metadata: index % 2 === 0 ? { social: delayed } : {},
    })) });
    await Promise.all(Array.from({ length: 12 }, () => make({ targetPlatform: 'INSTAGRAM', metadata: { social: queued } })));
    const start = vi.spyOn(SocialApi.prototype, 'startInstagram').mockResolvedValue('fixture-media');
    const poll = vi.spyOn(SocialApi.prototype, 'pollInstagram');
    expect((await processSocialQueue()).processed).toBe(10);
    expect(start).toHaveBeenCalledTimes(10);
    expect(await db.uploadJob.count({ where: { userId: owner, status: 'QUEUED' } })).toBe(2);
    expect((await processSocialQueue()).processed).toBe(2);
    expect(start).toHaveBeenCalledTimes(12);
    expect(poll).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['INSTAGRAM', 'TIKTOK'] as const)('completes confirmed %s delivery after a restart without channel access', async targetPlatform => {
    const social = { platform: targetPlatform.toLowerCase(), stage: 'published', remoteId: '12345', providerId: 'receipt' };
    const job = await make({ targetPlatform, status: 'UPLOADING', metadata: { social } });
    hooks.grant.mockImplementationOnce(async () => { throw new SocialApiError('auth'); });
    try {
      expect((await processSocialQueue()).processed).toBe(1);
      expect(await read(job.id)).toMatchObject({ status: 'COMPLETED', uploadProgress: 100, metadata: { social }, errorMessage: null });
      expect(hooks.grant).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    } finally { hooks.grant.mockReset(); }
  });

  it('preserves a confirmed post when the final database update fails', async () => {
    const social = { platform: 'instagram', stage: 'published', remoteId: '67890' };
    const job = await make({ targetPlatform: 'INSTAGRAM', status: 'UPLOADING', retryCount: 3, metadata: { social } });
    hooks.failCompletionFor = job.id;
    await processSocialQueue();
    expect(await read(job.id)).toMatchObject({ status: 'UPLOADING', retryCount: 3, metadata: { social } });
    await db.uploadJob.update({ where: { id: job.id }, data: { lockedAt: new Date(0) } });
    await processSocialQueue();
    expect(await read(job.id)).toMatchObject({ status: 'COMPLETED', metadata: { social } });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses the latest caption and continues only the saved Instagram delivery', async () => {
    const start = vi.spyOn(SocialApi.prototype, 'startInstagram').mockResolvedValue('media-id');
    const poll = vi.spyOn(SocialApi.prototype, 'pollInstagram').mockResolvedValue({ ready: false, published: false });
    const social = { platform: 'instagram', stage: 'new' };
    const job = await make({ targetPlatform: 'INSTAGRAM', metadata: { social } });
    moveAfterList(job.id, { title: 'Latest caption' });
    expect((await processSocialQueue()).processed).toBe(1);
    expect(start).toHaveBeenCalledWith('fixture-token', owner, 'Latest caption', job.videoUrl);
    await db.uploadJob.update({ where: { id: job.id }, data: {
      metadata: { social: { ...social, stage: 'processing', providerId: 'media-id' } }, scheduledAt: null,
    } });
    moveAfterList(job.id, { metadata: { social: { ...social, stage: 'processing', providerId: 'media-id', nextCheckAt: future.toISOString() } } });
    expect((await processSocialQueue()).processed).toBe(0);
    expect(poll).not.toHaveBeenCalled();
    await db.uploadJob.update({ where: { id: job.id }, data: {
      metadata: { social: { ...social, stage: 'processing', providerId: 'media-id' } },
    } });
    expect((await processSocialQueue()).processed).toBe(1);
    expect(poll).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });
});
