import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { createLogger } from '@/lib/logger';
import { batchAllowance, planLimitError } from './billing/entitlement';
import { fail, ok, readBody } from './http';
import { findVideo, isFileId, mediaUrl, videoFacts } from './media';
import { presentPost } from './present';
import { lockMediaSource } from './release-media';
import { AutopostError, createVideo, findVideoReplay } from './service';
import { TikTokSettings } from './social/api';

const log = createLogger('autopost-posts');

const PostFields = {
  madeForKids: z.boolean().optional(),
  tikTokOptions: TikTokSettings.optional(),
  /** Pinterest: the board the Pin goes to, chosen by the person; a Pinterest post without it is refused (pinterest_board_required). */
  pinterestBoardId: z.string().regex(/^\d{1,30}$/).optional(),
  channelId: z.string().min(1).max(100),
  description: z.string().max(6000).optional(),
  visibility: z.enum(['public', 'unlisted', 'private']).default('public'),
};
const PublishAt = z.union([z.literal('auto'), z.string().datetime({ offset: true })]);
const FileId = z.string().refine(isFileId, 'Unknown file');

const Create = z.object({
  ...PostFields,
  confirmPublication: z.literal(true).optional(),
  title: z.string().max(200),
  fileId: FileId,
  publishAt: PublishAt,
});

/** Most posts one batch call may hold; the plan `batch` limit may allow fewer. */
export const MAX_BATCH_POSTS = 30;

const Batch = z.object({
  fileId: FileId,
  posts: z.array(z.object({
    ...PostFields,
    // An empty title is refused per post for YouTube (title_empty), as on the single route; other networks take posts without one.
    title: z.string().max(200).default(''),
    publishAt: PublishAt.default('auto'),
  })).min(1, 'Add at least one post').max(MAX_BATCH_POSTS, `At most ${MAX_BATCH_POSTS} posts in one call`),
});

type CreateInput = z.infer<typeof Create>;
type Source = { ext: string; size: number; durationSec: number | null; hasThumb: boolean };

const fileMissing = () => new AutopostError(404, 'file_missing', 'The file was not found. Upload it again.');

async function loadSource(userId: string, fileId: string): Promise<Source | null> {
  const file = await findVideo(userId, fileId);
  if (!file) return null;
  const facts = await videoFacts(userId, fileId, file.ext);
  return { ...file, ...facts };
}

/** The one create path of an uploaded file, shared by the single and the batch route. */
async function createFromSource(
  userId: string,
  apiKeyId: string | null,
  input: Omit<CreateInput, 'confirmPublication'>,
  source: Source,
  beforeCreate?: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  const videoUrl = mediaUrl(userId, input.fileId, 'video', source.ext);
  return createVideo(userId, apiKeyId, {
    ...input,
    description: input.description ?? '',
    ext: source.ext,
    size: source.size,
    durationSec: source.durationSec,
    videoUrl,
    thumbnailUrl: source.hasThumb ? mediaUrl(userId, input.fileId, 'thumb') : null,
  }, undefined, {
    beforeCreate: async tx => {
      await beforeCreate?.(tx);
      // The last post of this file may have been published and released it since the file was probed.
      await lockMediaSource(tx, videoUrl);
      if (!await findVideo(userId, input.fileId)) throw fileMissing();
    },
  });
}

export async function createVideoRequest(
  req: Request,
  userId: string,
  apiKeyId: string | null,
  validate?: (input: CreateInput) => Promise<void>,
) {
  const body = await readBody(req, Create);
  if (!body.ok) return body.response;
  const input = body.data;

  try {
    const existing = await findVideoReplay(userId, input);
    if (existing) return ok({ post: presentPost(existing) });
    await validate?.(input);
    const source = await loadSource(userId, input.fileId);
    if (!source) {
      // A simultaneous create may have already published and released the source.
      const replay = await findVideoReplay(userId, input);
      if (replay) return ok({ post: presentPost(replay) });
      throw fileMissing();
    }
    const { post, created } = await createFromSource(userId, apiKeyId, input, source);
    return ok({ post: presentPost(post) }, created ? 201 : 200);
  } catch (error) {
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message, error.extra);
    throw error;
  }
}

type BatchResult =
  | { channelId: string; post: ReturnType<typeof presentPost> }
  | { channelId: string; error: { code: string; message: string } & Record<string, unknown> };

/**
 * One uploaded file to several channels. Every post goes through the single create path in its own transaction
 * (replay, plan queue, X quota, network checks), so some posts may be created while others fail: 207 with one result
 * per post, in the order sent. A repeated call replays the posts it already created.
 */
export async function createVideoBatchRequest(req: Request, userId: string, apiKeyId: string | null) {
  const body = await readBody(req, Batch);
  if (!body.ok) return body.response;
  const { fileId, posts } = body.data;

  const source = await loadSource(userId, fileId);
  const allowance = await batchAllowance(userId);
  // Posts this call returns, created now or by an earlier try of the same call, so a retry gets the same answer.
  let posted = 0;
  const results: BatchResult[] = [];
  for (const item of posts) {
    const input = { ...item, fileId };
    try {
      // A repeated call answers from the queue before any provider check, like the single route.
      const replay = await findVideoReplay(userId, input);
      if (replay) {
        posted++;
        results.push({ channelId: item.channelId, post: presentPost(replay) });
        continue;
      }
      if (!source) throw fileMissing();
      const result = await createFromSource(userId, apiKeyId, input, source, async () => {
        if (allowance && posted >= allowance.allowed) throw planLimitError('batch', allowance.plan, allowance.allowed);
      });
      posted++;
      results.push({ channelId: item.channelId, post: presentPost(result.post) });
    } catch (error) {
      if (error instanceof AutopostError) {
        results.push({ channelId: item.channelId, error: { code: error.code, message: error.message, ...error.extra } });
        continue;
      }
      log.error('Batch post failed', { error: error instanceof Error ? error.message : String(error) });
      results.push({ channelId: item.channelId, error: { code: 'server_error', message: 'Could not create this post. Try again.' } });
    }
  }
  return ok({ results }, 207);
}
