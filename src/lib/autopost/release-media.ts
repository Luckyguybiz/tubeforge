/**
 * An uploaded file can back several posts: one per channel it is sent to. Each network reads the stored file on its
 * own, and the file goes only when no post can still need it. A completed post no longer needs it; a failed one can
 * retry and a cancelled one can be restored, so both keep it.
 *
 * Creating a post for a file and releasing that file take the same lock, so a new post never points at a file that
 * is being deleted: either the release sees the new post and keeps the file, or the create sees the file gone.
 */
import type { ChannelPlatform, Prisma, UploadJob } from '@prisma/client';
import { db } from '@/server/db';
import { removeMediaByUrl } from './media';

/**
 * Viber channel posts and LINE broadcasts carry our signed link instead of the file: their apps play the video from
 * it. A published post there keeps the file for as long as the post exists (until the channel is disconnected).
 */
export const LINKED_MEDIA_PLATFORMS: ChannelPlatform[] = ['VIBER', 'LINE'];

export async function lockMediaSource(tx: Pick<Prisma.TransactionClient, '$queryRaw'>, videoUrl: string) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'autopost:media-ref:' + videoUrl}, 0))`;
}

/**
 * After a post is published: the file goes once every other post of it has been published too, and no published
 * Viber or LINE post links to it.
 */
export async function releaseCompletedMedia(job: Pick<UploadJob, 'id' | 'videoUrl'> & { targetPlatform?: ChannelPlatform }) {
  if (job.targetPlatform && LINKED_MEDIA_PLATFORMS.includes(job.targetPlatform)) return;
  await db.$transaction(async tx => {
    await lockMediaSource(tx, job.videoUrl);
    const remaining = await tx.uploadJob.findFirst({
      where: { id: { not: job.id }, videoUrl: job.videoUrl,
        OR: [{ status: { not: 'COMPLETED' } }, { targetPlatform: { in: LINKED_MEDIA_PLATFORMS } }] },
      select: { id: true },
    });
    if (!remaining) await removeMediaByUrl(job.videoUrl);
  });
}

/**
 * Before a channel and its posts are deleted: a video goes only when no post of another channel still needs it (a
 * Viber or LINE post needs it while it exists), and its frame only when no post of another channel shows it.
 */
export async function releaseChannelMedia(channelId: string, jobs: Pick<UploadJob, 'videoUrl' | 'thumbnailUrl'>[]) {
  for (const videoUrl of new Set(jobs.map(job => job.videoUrl))) {
    await db.$transaction(async tx => {
      await lockMediaSource(tx, videoUrl);
      const others = await tx.uploadJob.findMany({
        where: { channelId: { not: channelId }, videoUrl },
        select: { status: true, thumbnailUrl: true, targetPlatform: true },
      });
      const needed = others.some(other => other.status !== 'COMPLETED' || LINKED_MEDIA_PLATFORMS.includes(other.targetPlatform));
      if (!needed) await removeMediaByUrl(videoUrl);
      const thumbs = new Set(jobs.filter(job => job.videoUrl === videoUrl).map(job => job.thumbnailUrl));
      for (const thumbUrl of thumbs) {
        if (thumbUrl && !others.some(other => other.thumbnailUrl === thumbUrl)) await removeMediaByUrl(null, { thumbUrl });
      }
    });
  }
}
