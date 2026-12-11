import { createLogger } from '@/lib/logger';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { AUTOPOST_REF, metaOf } from '../service';
import { releaseCompletedMedia } from '../release-media';
import { SocialApi, SocialApiError } from './api';
import { advanceDelivery, type Delivery } from './delivery';
import { socialGrant } from './tokens';
import { socialCaption } from './caption';
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { localPathFromUrl } from '../media';
import { TelegramBot, telegramBotConfig } from './telegram';
import { openChannel, TELEGRAM_CHANNEL_PROVIDER } from './telegram-store';
import { advanceTelegramDelivery } from './telegram-delivery';
import { advanceGrantDelivery } from './grant-delivery';
import { advanceBlueskyDelivery } from './bluesky-delivery';
import { advanceTumblrDelivery } from './tumblr-delivery';
import { advanceVkDelivery } from './vk-delivery';
import { advanceOkDelivery } from './ok-delivery';
import { advanceDiscordDelivery } from './discord-delivery';
import { advanceXDelivery } from './x-delivery';
import { advanceMisskeyDelivery } from './misskey-delivery';
import { advancePixelfedDelivery } from './pixelfed-delivery';
import { advanceWordpressDelivery } from './wordpress-delivery';
import { advanceViberDelivery } from './viber-delivery';
import { advanceGhostDelivery } from './ghost-delivery';
import { advanceLineDelivery } from './line-delivery';
import { advanceBloggerDelivery } from './blogger-delivery';
import { advanceNostrDelivery } from './nostr-delivery';
import { advancePeertubeDelivery, renewPeertubeSessions } from './peertube-delivery';
import { advanceLemmyDelivery } from './lemmy-delivery';
import { advanceMastodonInstanceDelivery } from './mastodon-instance-delivery';
import { advanceSmugmugDelivery } from './smugmug-delivery';
import { xDeliveryBlock } from '../billing/x-quota';
import { grantChannelPlatform } from './config';
import { recordPushEvent } from '../push/service';

const telegramTypes: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

async function telegramStep(job: { userId: string; channelId: string; videoUrl: string; title: string; description: string | null },
  delivery: Delivery, save: (state: Delivery) => Promise<void>) {
  const config = telegramBotConfig();
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const row = await db.account.findFirst({ where: { userId: job.userId, provider: TELEGRAM_CHANNEL_PROVIDER, providerAccountId: job.channelId },
    select: { providerAccountId: true, access_token: true, session_state: true } });
  const channel = row && row.session_state === config.botId ? openChannel(job.userId, row) : null;
  if (!channel) throw new SocialApiError('auth');
  return advanceTelegramDelivery(delivery, {
    channel, botId: Number(config.botId), caption: socialCaption(job.title, job.description),
    openVideo: async () => {
      const path = localPathFromUrl(job.videoUrl);
      if (!path) return null;
      const ext = path.split('.').pop()?.toLowerCase() ?? 'mp4';
      try {
        const { size } = await stat(path);
        return { size, filename: 'video.' + (telegramTypes[ext] ? ext : 'mp4'), blob: await openAsBlob(path, { type: telegramTypes[ext] ?? 'video/mp4' }) };
      } catch { return null; }
    },
  }, save, new TelegramBot(config.botToken));
}

const log = createLogger('autopost-social-worker');
const MAX_STEPS_PER_TICK = 10;
const TICK_BUDGET_MS = 180_000;

async function* listSocialCandidates(eligible: Prisma.UploadJobWhereInput, deadline: number) {
  let after: { id: string; createdAt: Date } | undefined;
  const pageSize = 40;
  while (Date.now() < deadline) {
    // Seek by stable values, even if an earlier job is rescheduled or removed between pages.
    const where: Prisma.UploadJobWhereInput = after ? { AND: [eligible, { OR: [
      { createdAt: { gt: after.createdAt } },
      { createdAt: after.createdAt, id: { gt: after.id } },
    ] }] } : eligible;
    const rows = await db.uploadJob.findMany({
      where, take: pageSize, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, metadata: true, status: true, startedAt: true, createdAt: true },
    });
    yield* rows;
    if (rows.length < pageSize) return;
    after = rows[rows.length - 1];
  }
}

/** Runs one durable step per job. A lost mutation response is never blindly resent. */
export async function processSocialQueue() {
  const now = new Date();
  // Sessions that would run out before the next post are renewed first; a failure here never stops the queue.
  await renewPeertubeSessions(now.getTime()).catch(() => undefined);
  const stale = new Date(now.getTime() - 120_000);
  const eligible: Prisma.UploadJobWhereInput = {
    targetPlatform: { in: ['INSTAGRAM', 'TIKTOK', 'TELEGRAM', 'FACEBOOK', 'THREADS', 'LINKEDIN', 'PINTEREST', 'BLUESKY', 'TUMBLR', 'VK', 'OK', 'DISCORD', 'X',
      'MISSKEY', 'PIXELFED', 'WORDPRESS', 'VIBER', 'GHOST', 'LINE', 'BLOGGER', 'NOSTR', 'PEERTUBE', 'LEMMY', 'MASTODON', 'SMUGMUG'] },
    consumerRef: AUTOPOST_REF,
    OR: [{ status: 'QUEUED', scheduledAt: { lte: now } }, { status: 'UPLOADING' }],
    AND: [{ OR: [{ lockedAt: null }, { lockedAt: { lt: stale } }] }],
  };
  const deadline = now.getTime() + TICK_BUDGET_MS;
  let processed = 0;
  for await (const candidate of listSocialCandidates(eligible, deadline)) {
    if (processed >= MAX_STEPS_PER_TICK || Date.now() >= deadline) break;
    const checkpoint = (candidate.metadata as Prisma.JsonObject | null)?.social;
    if (!checkpoint || typeof checkpoint !== 'object' || Array.isArray(checkpoint)) continue;
    let delivery = checkpoint as unknown as Delivery;
    if (!['instagram', 'tiktok', 'telegram', 'facebook', 'threads', 'linkedin', 'pinterest', 'bluesky', 'tumblr', 'vk', 'ok', 'discord', 'x',
      'misskey', 'pixelfed', 'wordpress', 'viber', 'ghost', 'line', 'blogger', 'nostr', 'peertube', 'lemmy', 'mastodon', 'smugmug'].includes(delivery.platform)) continue;
    if (delivery.nextCheckAt && Date.parse(delivery.nextCheckAt) > now.getTime()) continue;

    const lock = randomUUID();
    const claimedAt = new Date();
    // A second worker may have already advanced the delivery and released its lease.
    const [job] = await db.uploadJob.updateManyAndReturn({
      where: {
        ...eligible, id: candidate.id, status: candidate.status, startedAt: candidate.startedAt,
        metadata: { path: ['social'], equals: checkpoint },
      },
      data: { status: 'UPLOADING', startedAt: candidate.startedAt ?? claimedAt, lockedBy: lock, lockedAt: claimedAt },
    });
    if (!job) continue;
    const metadata = job.metadata as Prisma.JsonObject;
    processed++;
    const save = async (state: Delivery) => {
      const changed = await db.uploadJob.updateMany({ where: { id: job.id, lockedBy: lock, status: 'UPLOADING' },
        data: { metadata: JSON.parse(JSON.stringify({ ...metadata, social: state })) as Prisma.InputJsonValue } });
      if (changed.count !== 1) throw new Error('Social delivery lease lost');
      delivery = state;
    };
    try {
      let result = delivery;
      const platform = delivery.platform;
      if (delivery.stage !== 'published' && platform === 'telegram') {
        result = await telegramStep(job, delivery, save);
      } else if (delivery.stage !== 'published' && grantChannelPlatform(platform)) {
        result = await advanceGrantDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'bluesky') {
        result = await advanceBlueskyDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'tumblr') {
        result = await advanceTumblrDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'vk') {
        result = await advanceVkDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'ok') {
        result = await advanceOkDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'discord') {
        result = await advanceDiscordDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'viber') {
        result = await advanceViberDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'ghost') {
        result = await advanceGhostDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'line') {
        result = await advanceLineDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'x') {
        // X bills every request: the plan and the monthly quota are checked before any of them. The post fails
        // without marking the channel broken, and the person retries it after upgrading.
        const blocked = await xDeliveryBlock(job, delivery.stage);
        if (blocked) {
          log.info('X delivery held by the plan', { jobId: job.id, reason: blocked });
          throw new SocialApiError('quota', false, false, blocked);
        }
        result = await advanceXDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'misskey') {
        result = await advanceMisskeyDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'pixelfed') {
        result = await advancePixelfedDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'wordpress') {
        result = await advanceWordpressDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'blogger') {
        result = await advanceBloggerDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'nostr') {
        result = await advanceNostrDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'peertube') {
        result = await advancePeertubeDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'lemmy') {
        result = await advanceLemmyDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'mastodon') {
        result = await advanceMastodonInstanceDelivery(delivery, job, save);
      } else if (delivery.stage !== 'published' && platform === 'smugmug') {
        result = await advanceSmugmugDelivery(delivery, { ...job, durationSec: metaOf(job).durationSec ?? null }, save);
      } else if (delivery.stage !== 'published' && platform !== 'telegram' && platform !== 'bluesky' && platform !== 'tumblr'
        && platform !== 'vk' && platform !== 'ok' && platform !== 'discord' && platform !== 'x' && platform !== 'misskey' && platform !== 'pixelfed'
        && platform !== 'wordpress' && platform !== 'viber' && platform !== 'ghost' && platform !== 'line' && platform !== 'blogger'
        && platform !== 'nostr' && platform !== 'peertube' && platform !== 'lemmy' && platform !== 'mastodon' && platform !== 'smugmug'
        && !grantChannelPlatform(platform)) {
        const { token, login } = await socialGrant(job.userId, platform, job.channelId);
        result = await advanceDelivery(delivery, {
          token, accountId: job.channelId.slice(3), caption: socialCaption(job.title, job.description),
          videoUrl: job.videoUrl, durationSec: metaOf(job).durationSec ?? null,
        }, save, new SocialApi(fetch, undefined, login));
      }
      const updated = await db.uploadJob.updateMany({ where: { id: job.id, lockedBy: lock }, data: {
        ...(result.stage === 'published' ? { status: 'COMPLETED', completedAt: new Date(), uploadProgress: 100 } : {}),
        errorMessage: null, lockedBy: null, lockedAt: null,
      } });
      if (result.stage === 'published' && updated.count) {
        await releaseCompletedMedia(job).catch(() => undefined);
        void recordPushEvent(job, 'published');
      }
    } catch (error) {
      if (delivery.stage === 'published') {
        // The saved receipt survives this lease. A later worker only needs to finish the local write.
        log.warn('Will retry recording confirmed publication', { jobId: job.id, platform: delivery.platform });
        continue;
      }
      const uncertain = delivery?.stage === 'initializing' || delivery?.stage === 'publishing';
      const known = error instanceof SocialApiError ? error : new SocialApiError('network', !uncertain, uncertain, uncertain ? 'unknown_delivery' : 'read_failed');
      const retry = known.retryable && !known.uncertain && job.retryCount < 3;
      // A provider that names its reset time (X: x-rate-limit-reset) is not asked again before it, within a day.
      const resetAt = Number((known as { retryAt?: unknown }).retryAt);
      const wait = Math.max(60_000 * 2 ** job.retryCount, Number.isFinite(resetAt) ? Math.min(resetAt - Date.now(), 86_400_000) : 0);
      if (retry && delivery) await save({ ...delivery, nextCheckAt: new Date(Date.now() + wait).toISOString() }).catch(() => undefined);
      const errorMessage = known.uncertain ? 'unknown_delivery: verify the post on the platform before retrying' : known.message;
      const written = await db.uploadJob.updateMany({ where: { id: job.id, lockedBy: lock }, data: {
        status: retry ? 'UPLOADING' : 'FAILED', errorMessage,
        retryCount: { increment: 1 }, lockedBy: null, lockedAt: null,
      } });
      if (!retry && written?.count) void recordPushEvent(job, 'failed', errorMessage);
      if (known.code === 'auth') await db.autopostChannel.updateMany({ where: { channelId: job.channelId }, data: { connectionLostAt: new Date() } });
    }
  }
  return { processed };
}
