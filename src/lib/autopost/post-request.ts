import { z } from 'zod';
import { db } from '@/server/db';
import { fail, ok, readBody } from './http';
import { findVideo, isFileId, mediaUrl, videoFacts } from './media';
import { presentPost } from './present';
import { AutopostError, createVideo } from './service';
import { TikTokSettings } from './social/api';

const Create = z.object({
  madeForKids: z.boolean().optional(),
  confirmPublication: z.literal(true).optional(),
  tikTokOptions: TikTokSettings.optional(),
  channelId: z.string().min(1).max(100),
  title: z.string().max(200),
  description: z.string().max(6000).optional(),
  fileId: z.string().refine(isFileId, 'Unknown file'),
  publishAt: z.union([z.literal('auto'), z.string().datetime({ offset: true })]),
  visibility: z.enum(['public', 'unlisted', 'private']).default('public'),
});

export async function createVideoRequest(
  req: Request,
  userId: string,
  apiKeyId: string | null,
  validate?: (input: z.infer<typeof Create>) => Promise<void>,
) {
  const body = await readBody(req, Create);
  if (!body.ok) return body.response;
  const input = body.data;

  const existing = await db.uploadJob.findFirst({ where: { userId, idempotencyKey: input.fileId } });
  if (existing) return ok({ post: presentPost(existing) });

  try {
    await validate?.(input);
    const file = await findVideo(userId, input.fileId);
    if (!file) return fail(404, 'file_missing', 'The file was not found. Upload it again.');
    const facts = await videoFacts(userId, input.fileId, file.ext);
    const job = await createVideo(userId, apiKeyId, {
      ...input,
      description: input.description ?? '',
      ext: file.ext,
      size: file.size,
      durationSec: facts.durationSec,
      videoUrl: mediaUrl(userId, input.fileId, 'video', file.ext),
      thumbnailUrl: facts.hasThumb ? mediaUrl(userId, input.fileId, 'thumb') : null,
    });
    return ok({ post: presentPost(job) }, 201);
  } catch (error) {
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message);
    throw error;
  }
}
