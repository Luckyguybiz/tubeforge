import type { UploadJob } from '@prisma/client';
import { db } from '@/server/db';
import { removeMediaByUrl } from './media';

/** Failed jobs can retry and cancelled jobs can be restored using the same source. */
export async function releaseCompletedMedia(job: Pick<UploadJob, 'id' | 'videoUrl'>) {
  const remaining = await db.uploadJob.findFirst({
    where: { id: { not: job.id }, videoUrl: job.videoUrl, status: { not: 'COMPLETED' } },
    select: { id: true },
  });
  if (!remaining) await removeMediaByUrl(job.videoUrl);
}
