import { editorMediaUrl } from '@/lib/autopost/editor-source-url';
// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GET as tickWorker } from '@/app/api/cron/youtube-upload-processor/route';
import { db } from '@/server/db';
import { editorInput, enqueueEditorClip, latestEditorClip } from '@/lib/autopost/editor-clip';

vi.mock('@/server/routers/webhook', () => ({ deliverWebhooks: vi.fn() }));
vi.mock('@/lib/env', () => ({
  env: { AUTH_SECRET: 'local-test', AUTH_GOOGLE_ID: 'fixture', AUTH_GOOGLE_SECRET: 'fixture' },
}));

describe('ready render sources', () => {
  it('accepts a provider clip or a first-party media path without staging a file', () => {
    expect(editorMediaUrl('/demo/clip.mp4')?.href).toBe('https://tubeforge.co/demo/clip.mp4');
    expect(editorMediaUrl('https://v3b.fal.media/clip.mp4?sig=example')?.search).toBe(
      '?sig=example',
    );
    for (const source of [
      null,
      '//example.org/clip.mp4',
      'https://tubeforge.co/dashboard',
      'https://unknown.example/clip.mp4',
      'https://v3b.fal.media/clip.txt',
    ]) {
      expect(editorMediaUrl(source)).toBeNull();
    }
  });
});

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)(
  'editor publishing through the scheduled video queue',
  () => {
    beforeAll(async () => {
      const [server] = await db.$queryRaw<
        { name: string; dir: string }[]
      >`SELECT current_database() AS name,current_setting('data_directory') AS dir`;
      expect(server).toEqual({
        name: 'autopost_dispatch_test',
        dir: process.env.AUTOPOST_DISPATCH_TEST_DIR,
      });
    });
    afterAll(async () => {
      await db.$disconnect();
    });

    it('queues exactly one owned scene, preserves the selected channel, and waits for the provider', async () => {
      const user = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
      const outsider = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
      const channel = await db.channel.create({
        data: { id: randomUUID(), userId: user.id, title: 'Selected channel' },
      });
      const second = await db.channel.create({
        data: { id: randomUUID(), userId: user.id, title: 'Other channel' },
      });
      const ig = await db.channel.create({
        data: { id: randomUUID(), userId: user.id, title: 'Instagram', platform: 'INSTAGRAM' },
      });
      const project = await db.project.create({
        data: {
          userId: user.id,
          title: 'Demo',
          description: 'Approved clip',
          tags: ['demo'],
          status: 'READY',
          scenes: {
            create: [
              { order: 0, status: 'READY', videoUrl: 'https://v3b.fal.media/first.mp4' },
              { order: 1, status: 'READY', videoUrl: 'https://v3b.fal.media/second.mp4' },
            ],
          },
        },
        include: { scenes: { orderBy: { order: 'asc' } } },
      });
      const clip = project.scenes[1];
      const input = editorInput.parse({
        projectId: project.id,
        sceneId: clip.id,
        expectedVideoUrl: clip.videoUrl,
        channelId: channel.id,
        visibility: 'private',
        madeForKids: false,
        confirmed: true,
        publishAt: 'now',
      });
      expect(editorInput.safeParse({ ...input, confirmed: false }).success).toBe(false);
      expect(editorInput.safeParse({ ...input, madeForKids: undefined }).success).toBe(false);
      await expect(enqueueEditorClip(outsider.id, input)).rejects.toMatchObject({
        code: 'clip_missing',
      });
      await expect(
        enqueueEditorClip(user.id, { ...input, channelId: ig.id }),
      ).rejects.toMatchObject({ code: 'wrong_platform' });
      await expect(
        enqueueEditorClip(user.id, {
          ...input,
          expectedVideoUrl: 'https://v3b.fal.media/first.mp4',
        }),
      ).rejects.toMatchObject({ code: 'clip_changed' });
      const responses = await Promise.all([
        enqueueEditorClip(user.id, input),
        enqueueEditorClip(user.id, input),
      ]);
      expect(responses.map((r) => r.created).sort()).toEqual([false, true]);
      expect(new Set(responses.map((r) => r.post.id)).size).toBe(1);
      const queued = await db.uploadJob.findUniqueOrThrow({ where: { id: responses[0].post.id } });
      expect(queued).toMatchObject({
        videoUrl: clip.videoUrl,
        channelId: channel.id,
        tags: ['demo'],
        status: 'QUEUED',
        privacyStatus: 'private',
        consumerRef: 'autopost-app',
      });
      expect(queued.scheduledAt).toBeInstanceOf(Date);
      expect(await db.uploadJob.count({ where: { channelId: second.id } })).toBe(0);
      expect(await latestEditorClip(outsider.id, project.id)).toBeNull();
      await db.uploadJob.update({
        where: { id: queued.id },
        data: { status: 'UPLOADING', youtubeVideoId: 'AbcDef12345' },
      });
      expect(await latestEditorClip(user.id, project.id)).toMatchObject({
        status: 'processing',
        platformUrl: null,
        youtubeUrl: null,
      });
      expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe(
        'READY',
      );
      await db.uploadJob.update({
        where: { id: queued.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      expect(await latestEditorClip(user.id, project.id)).toMatchObject({
        status: 'published',
        youtubeUrl: 'https://www.youtube.com/watch?v=AbcDef12345',
      });
      const deliberate = await enqueueEditorClip(user.id, { ...input, repeatAfter: queued.id });
      expect(deliberate.created).toBe(true);
      expect(deliberate.post.id).not.toBe(queued.id);
      expect((await enqueueEditorClip(user.id, { ...input, repeatAfter: queued.id })).post.id).toBe(
        deliberate.post.id,
      );
      await expect(
        enqueueEditorClip(user.id, { ...input, repeatAfter: deliberate.post.id }),
      ).rejects.toMatchObject({ code: 'intent_changed' });
      await db.uploadJob.update({
        where: { id: deliberate.post.id },
        data: { status: 'CANCELLED' },
      });
      const at = new Date(Date.now() + 24 * 3600_000).toISOString();
      const scheduled = await enqueueEditorClip(user.id, {
        ...input,
        channelId: second.id,
        publishAt: at,
      });
      expect(scheduled.post).toMatchObject({
        channelId: second.id,
        publishAt: at,
        status: 'scheduled',
      });
    });
    it.each(['matched', 'different channel', 'different visibility', 'changed scene'] as const)(
      'streams the selected source once and reconciles a %s readback',
      async (variation) => {
        const user = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
        const channel = await db.channel.create({
          data: { id: randomUUID(), userId: user.id, title: 'Verified destination' },
        });
        await db.account.create({
          data: {
            userId: user.id,
            type: 'oauth',
            provider: 'google',
            providerAccountId: channel.id,
            access_token: 'test-access',
          },
        });
        const media = 'https://v3b.fal.media/' + randomUUID() + '.mp4';
        const project = await db.project.create({
          data: {
            userId: user.id,
            title: 'Complete render',
            status: 'READY',
            scenes: { create: { status: 'READY', videoUrl: media, order: 0 } },
          },
          include: { scenes: true },
        });
        const result = await enqueueEditorClip(user.id, {
          projectId: project.id,
          sceneId: project.scenes[0].id,
          expectedVideoUrl: media,
          channelId: channel.id,
          visibility: 'private',
          madeForKids: true,
          publishAt: 'now',
          confirmed: true,
        });
        const location = 'https://www.googleapis.com/upload/session';
        let sessions = 0;
        let sends = 0;
        let observations = 0;
        vi.stubEnv('CRON_SECRET', 'fixture-cron');
        const fetcher = vi.fn<typeof fetch>(async (url, init = {}) => {
          const href = String(url),
            headers = new Headers(init.headers);
          if (href === media) {
            expect(headers.has('authorization')).toBe(false);
            expect(init.redirect).toBe('error');
            return new Response(
              init.method === 'GET'
                ? new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0])
                : null,
              {
                headers: { 'Content-Length': '16', 'Content-Type': 'video/mp4' },
              },
            );
          }
          expect(headers.get('authorization')).toBe('Bearer test-access');
          if (init.method === 'POST' && href.includes('uploadType=resumable')) {
            sessions++;
            expect(JSON.parse(String(init.body)).status).toEqual({
              privacyStatus: 'private',
              selfDeclaredMadeForKids: true,
            });
            return new Response(null, { headers: { location } });
          }
          if (init.method === 'PUT' && href === location) {
            sends++;
            expect([...new Uint8Array(await new Response(init.body).arrayBuffer())]).toEqual([
              0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0,
            ]);
            return Response.json({ id: 'AbcDef12345' });
          }
          if (init.method === 'GET' && new URL(href).searchParams.get('id') === 'AbcDef12345') {
            observations++;
            return Response.json({
              items: [
                {
                  id: 'AbcDef12345',
                  snippet: {
                    channelId:
                      variation === 'different channel' ? 'not-the-destination' : channel.id,
                  },
                  status: {
                    uploadStatus: 'processed',
                    privacyStatus: variation === 'different visibility' ? 'public' : 'private',
                  },
                },
              ],
            });
          }
          throw Error('Unexpected service request');
        });
        vi.stubGlobal('fetch', fetcher);
        const tick = () =>
          tickWorker(
            new Request('https://fixture.invalid/api/cron/youtube-upload-processor', {
              headers: { Authorization: 'Bearer fixture-cron' },
            }),
          );
        try {
          await tick();
          expect(await latestEditorClip(user.id, project.id)).toMatchObject({
            status: 'processing',
            youtubeUrl: null,
          });
          if (variation === 'changed scene')
            await db.scene.update({
              where: { id: project.scenes[0].id },
              data: { videoUrl: media + '?new=1' },
            });
          await tick();
          const matches = variation === 'matched' || variation === 'changed scene';
          expect(await latestEditorClip(user.id, project.id)).toMatchObject({
            id: result.post.id,
            status: matches ? 'published' : 'failed',
            youtubeUrl: matches ? 'https://www.youtube.com/watch?v=AbcDef12345' : null,
          });
          expect((await db.project.findUniqueOrThrow({ where: { id: project.id } })).status).toBe(
            variation === 'matched' ? 'PUBLISHED' : 'READY',
          );
          expect([sessions, sends, observations]).toEqual([1, 1, 1]);
        } finally {
          vi.unstubAllGlobals();
          vi.unstubAllEnvs();
        }
      },
    );
  },
);
