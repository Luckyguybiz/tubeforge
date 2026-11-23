import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { AUTOPOST_REF, AutopostError, createVideo } from './service';
import { presentPost } from './present';
import { editorMediaUrl } from './editor-source-url';

export const editorInput = z
  .object({
    projectId: z.string().min(1).max(100),
    sceneId: z.string().min(1).max(100),
    expectedVideoUrl: z.string().min(1).max(4096),
    channelId: z.string().min(1).max(100),
    visibility: z.enum(['private', 'unlisted', 'public']),
    publishAt: z.union([z.literal('now'), z.string().datetime({ offset: true })]),
    madeForKids: z.boolean(),
    confirmed: z.literal(true),
    repeatAfter: z.string().min(1).max(100).optional(),
  })
  .strict();

export function editableEditorProject(userId: string): Prisma.ProjectWhereInput {
  return {
    OR: [
      { userId },
      { team: { ownerId: userId } },
      {
        team: {
          members: {
            some: {
              userId,
              role: { in: ['OWNER', 'ADMIN', 'EDITOR'] },
            },
          },
        },
      },
    ],
  };
}

export async function enqueueEditorClip(userId: string, input: z.infer<typeof editorInput>) {
  const project = await db.project.findFirst({
    where: { id: input.projectId, ...editableEditorProject(userId) },
    select: {
      id: true,
      title: true,
      description: true,
      tags: true,
      scenes: {
        where: { id: input.sceneId, status: 'READY' },
        select: { id: true, videoUrl: true, duration: true },
      },
    },
  });
  const scene = project?.scenes[0];
  if (!project || !scene) throw new AutopostError(404, 'clip_missing', 'Ready scene not found');
  if (scene.videoUrl !== input.expectedVideoUrl)
    throw new AutopostError(
      409,
      'clip_changed',
      'The rendered scene changed. Refresh the preview.',
    );
  const url = editorMediaUrl(scene.videoUrl);
  if (!url)
    throw new AutopostError(
      422,
      'use_file',
      'Choose the finished video file in Auto Post Scheduler',
    );
  if (input.repeatAfter) {
    const previous = await db.uploadJob.findFirst({
      where: {
        id: input.repeatAfter,
        userId,
        consumerRef: AUTOPOST_REF,
        status: { in: ['COMPLETED', 'CANCELLED'] },
        metadata: { path: ['autopost', 'editorClip', 'projectId'], equals: project.id },
      },
      select: { id: true },
    });
    if (!previous)
      throw new AutopostError(
        409,
        'intent_changed',
        'Check the previous publication in the studio',
      );
  }
  const at = input.publishAt === 'now' ? 'now' : new Date(input.publishAt).toISOString();
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        userId,
        project.id,
        scene.id,
        url.href,
        input.channelId,
        project.title,
        project.description,
        project.tags,
        at,
        input.visibility,
        input.madeForKids,
        input.repeatAfter ?? null,
      ]),
    )
    .digest('hex');
  const result = await createVideo(userId, null, {
    channelId: input.channelId,
    title: project.title,
    description: project.description ?? '',
    tags: project.tags,
    fileId: 'editor-' + key,
    publishAt: at,
    visibility: input.visibility,
    madeForKids: input.madeForKids,
    ext: url.pathname.slice(url.pathname.lastIndexOf('.') + 1).toLowerCase(),
    size: null,
    durationSec: scene.duration,
    videoUrl: url.href,
    thumbnailUrl: null,
    editorClip: {
      projectId: project.id,
      sceneId: scene.id,
      ...(scene.videoUrl?.startsWith('/') ? { relativeSource: scene.videoUrl } : {}),
    },
  });
  return { post: presentPost(result.post), created: result.created };
}

export async function latestEditorClip(userId: string, projectId: string) {
  const job = await db.uploadJob.findFirst({
    where: {
      userId,
      consumerRef: AUTOPOST_REF,
      targetPlatform: 'YOUTUBE',
      metadata: { path: ['autopost', 'editorClip', 'projectId'], equals: projectId },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return job ? presentPost(job) : null;
}
