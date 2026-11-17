import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { AUTOPOST_REF, metaOf } from '../service';
import { removeMediaByUrl } from '../media';
import { SocialApi, SocialApiError } from './api';
import { advanceDelivery, type Delivery } from './delivery';
import { socialToken } from './tokens';

/** Runs one durable step per job. A lost mutation response is never blindly resent. */
export async function processSocialQueue() {
  const now = new Date();
  const stale = new Date(now.getTime() - 120_000);
  const candidates = await db.uploadJob.findMany({
    where: {
      targetPlatform: { in: ['INSTAGRAM', 'TIKTOK'] }, consumerRef: AUTOPOST_REF,
      OR: [{ status: 'QUEUED', scheduledAt: { lte: now } }, { status: 'UPLOADING' }],
      AND: [{ OR: [{ lockedAt: null }, { lockedAt: { lt: stale } }] }],
    }, take: 10, orderBy: { createdAt: 'asc' },
  });
  let processed = 0;
  for (const job of candidates) {
    if (Date.now() - now.getTime() > 180_000) break;
    const metadata = (job.metadata && typeof job.metadata === 'object' && !Array.isArray(job.metadata) ? job.metadata : {}) as Record<string, unknown>;
    let delivery = metadata.social as Delivery | undefined;
    if (!delivery || !['instagram', 'tiktok'].includes(delivery.platform)) continue;
    if (delivery.nextCheckAt && Date.parse(delivery.nextCheckAt) > now.getTime()) continue;
    const lock = randomUUID();
    const claim = await db.uploadJob.updateMany({ where: { id: job.id, status: { in: ['QUEUED', 'UPLOADING'] }, OR: [{ lockedAt: null }, { lockedAt: { lt: stale } }] },
      data: { status: 'UPLOADING', startedAt: job.startedAt ?? now, lockedBy: lock, lockedAt: now } });
    if (claim.count !== 1) continue;
    processed++;
    const save = async (state: Delivery) => {
      const changed = await db.uploadJob.updateMany({ where: { id: job.id, lockedBy: lock, status: 'UPLOADING' },
        data: { metadata: JSON.parse(JSON.stringify({ ...metadata, social: state })) as Prisma.InputJsonValue } });
      if (changed.count !== 1) throw new Error('Social delivery lease lost');
      delivery = state;
    };
    try {
      const token = await socialToken(job.userId, delivery.platform, job.channelId);
      const result = await advanceDelivery(delivery, {
        token, accountId: job.channelId.slice(3), caption: [job.title, job.description].filter(Boolean).join('\n\n'),
        videoUrl: job.videoUrl, durationSec: metaOf(job).durationSec ?? null,
      }, save, new SocialApi());
      await db.uploadJob.updateMany({ where: { id: job.id, lockedBy: lock }, data: {
        ...(result.stage === 'published' ? { status: 'COMPLETED', completedAt: new Date(), uploadProgress: 100 } : {}),
        errorMessage: null, lockedBy: null, lockedAt: null,
      } });
      if (result.stage === 'published') {
        const references = await db.uploadJob.count({ where: { id: { not: job.id }, videoUrl: job.videoUrl, status: { in: ['QUEUED', 'UPLOADING', 'FAILED'] } } });
        if (!references) await removeMediaByUrl(job.videoUrl).catch(() => undefined);
      }
    } catch (error) {
      const uncertain = delivery?.stage === 'initializing' || delivery?.stage === 'publishing';
      const known = error instanceof SocialApiError ? error : new SocialApiError('network', !uncertain, uncertain, uncertain ? 'unknown_delivery' : 'read_failed');
      const retry = known.retryable && !known.uncertain && job.retryCount < 3;
      if (retry && delivery) await save({ ...delivery, nextCheckAt: new Date(Date.now() + 60_000 * 2 ** job.retryCount).toISOString() }).catch(() => undefined);
      await db.uploadJob.updateMany({ where: { id: job.id, lockedBy: lock }, data: {
        status: retry ? 'UPLOADING' : 'FAILED', errorMessage: known.uncertain ? 'unknown_delivery: verify the post on the platform before retrying' : known.message,
        retryCount: { increment: 1 }, lockedBy: null, lockedAt: null,
      } });
      if (known.code === 'auth') await db.autopostChannel.updateMany({ where: { channelId: job.channelId }, data: { connectionLostAt: new Date() } });
    }
  }
  return { processed };
}
