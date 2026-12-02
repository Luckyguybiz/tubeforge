import type { ChannelPlatform, UploadJob } from '@prisma/client';
import { db } from '@/server/db';
import { removeMediaByUrl } from './media';

/**
 * Viber channel posts and LINE broadcasts carry our signed link instead of the file: their apps play the video from
 * it. A published post there keeps the file for as long as the post exists (until the channel is disconnected).
 */
export const LINKED_MEDIA_PLATFORMS: ChannelPlatform[] = ['VIBER', 'LINE'];

/** Failed jobs can retry and cancelled jobs can be restored using the same source. */
export async function releaseCompletedMedia(job: Pick<UploadJob, 'id' | 'videoUrl'> & { targetPlatform?: ChannelPlatform }) {
  if (job.targetPlatform && LINKED_MEDIA_PLATFORMS.includes(job.targetPlatform)) return;
  const remaining = await db.uploadJob.findFirst({
    where: { id: { not: job.id }, videoUrl: job.videoUrl,
      OR: [{ status: { not: 'COMPLETED' } }, { targetPlatform: { in: LINKED_MEDIA_PLATFORMS } }] },
    select: { id: true },
  });
  if (!remaining) await removeMediaByUrl(job.videoUrl);
}
