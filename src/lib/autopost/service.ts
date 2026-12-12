/**
 * Autopost mobile app: channel rules, stock and schedule on top of UploadJob.
 *
 * A video of the app is an UploadJob with consumerRef = AUTOPOST_REF:
 *   QUEUED + scheduledAt = NULL  -> «в запасе» (stock), the worker skips it
 *   QUEUED + scheduledAt         -> scheduled into a slot, uploaded at that time
 *   UPLOADING / COMPLETED / FAILED / CANCELLED as for any job
 * Per-video extras live in UploadJob.metadata.autopost.
 */
import { fitsLinkedInFile } from './social/linkedin-media-limits';
import { pinterestMediaType } from './social/pinterest-pin-input';
import { channelGrantFromOtherApp } from './social/grant-client';
import { createHash } from 'node:crypto';
import type { AutopostChannel, ChannelPlatform, Prisma, UploadJob } from '@prisma/client';
import { db } from '@/server/db';
import { assertPlanRoom } from './billing/entitlement';
import { assertXRoom, xPostUnits } from './billing/x-quota';
import { DAY, MINUTE, localDayStart, safeTimeZone } from './time';
import { checkManualTime, nextFreeSlots, usedOnDay, rulesKey, type ManualTimeProblem, type Rules, type SlotContext, type SlotReason } from './slots';
import { TIKTOK_PRIVATE_ONLY, TIKTOK_PRIVATE_ONLY_MESSAGE, TikTokSettings, type TikTokPostSettings } from './social/api';
import { prepareSocialPost } from './social/new-post';
import { blueskyTextProblem, characters, graphemes, LINKEDIN_COMMENTARY_LIMIT, PINTEREST_DESCRIPTION_LIMIT, PINTEREST_TITLE_LIMIT, postHeadline, SOCIAL_CAPTION_LIMIT,
  socialCaption, THREADS_TEXT_LIMIT, TUMBLR_TEXT_BLOCK_LIMIT, tumblrTextProblem } from './social/caption';
import { BLUESKY_VIDEO_BYTES, BLUESKY_VIDEO_SECONDS } from './social/bluesky-video';
import { TUMBLR_VIDEO_BYTES, TUMBLR_VIDEO_SECONDS } from './social/tumblr-post';
import { VK_DESCRIPTION_LIMIT, VK_TITLE_LIMIT, vkTextProblem } from './social/vk-video';
import { OK_DESCRIPTION_LIMIT, OK_MAX_BYTES, OK_TITLE_LIMIT, okTextProblem } from './social/ok-video';
import { DISCORD_CONTENT_LIMIT } from './social/discord-webhook';
import { discordPlan, DISCORD_TRANSCODE_SECONDS } from './social/discord-video';
import { X_TEXT_LIMIT, X_VIDEO_MIN_SECONDS, X_VIDEO_SECONDS, xPostText, xTextProblem } from './social/x-post';
import { TELEGRAM_CAPTION_LIMIT, TELEGRAM_VIDEO_LIMIT } from './social/telegram';
import { channelLimits } from './social/instance-limits';
import { typeAllowed, VIDEO_TYPES } from './social/instance-profile';
import { tokenFileProblem, tokenTextProblem } from './social/token-limits';
import { smugmugFileProblem, smugmugTextProblem } from './social/smugmug-limits';

export const AUTOPOST_REF = 'autopost-app';
// v1 clients only understand these channel and post types. Filter before Prisma decodes rows.
export const mobileV1Platforms: ChannelPlatform[] = ['YOUTUBE', 'INSTAGRAM', 'TIKTOK', 'TELEGRAM', 'FACEBOOK', 'THREADS', 'LINKEDIN', 'PINTEREST', 'BLUESKY', 'TUMBLR',
  'VK', 'OK', 'DISCORD', 'X', 'MISSKEY', 'PIXELFED', 'WORDPRESS', 'VIBER', 'GHOST', 'LINE', 'BLOGGER',
  'NOSTR', 'PEERTUBE', 'LEMMY', 'MASTODON', 'SMUGMUG'];
/** Networks published by the social worker rather than the YouTube uploader. */
export const socialTargets: ChannelPlatform[] = ['INSTAGRAM', 'TIKTOK', 'TELEGRAM', 'FACEBOOK', 'THREADS', 'LINKEDIN', 'PINTEREST', 'BLUESKY', 'TUMBLR',
  'VK', 'OK', 'DISCORD', 'X', 'MISSKEY', 'PIXELFED', 'WORDPRESS', 'VIBER', 'GHOST', 'LINE', 'BLOGGER',
  'NOSTR', 'PEERTUBE', 'LEMMY', 'MASTODON', 'SMUGMUG'];
/** Protection ceiling per channel and day. The rules may ask for less. */
export const DAILY_CAP = 10;
export const MAX_POSTS_PER_DAY = 10;
export const MAX_SLOTS = 12;

export class AutopostError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Extra fields for the client, e.g. { platform, max } of a caption limit. */
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AutopostError';
  }
}

// ───────── metadata ─────────

export interface AutopostMeta {
  editorClip?: { projectId: string; sceneId: string; relativeSource?: string };
  madeForKids?: boolean;
  requestHash?: string;
  fileId?: string;
  ext?: string;
  size?: number;
  durationSec?: number | null;
  slotReason?: SlotReason | 'manual' | 'now' | 'quota_moved' | null;
}

export function metaOf(job: Pick<UploadJob, 'metadata'>): AutopostMeta {
  const m = job.metadata as Record<string, unknown> | null;
  const a = m && typeof m === 'object' ? (m.autopost as AutopostMeta | undefined) : undefined;
  return a && typeof a === 'object' ? a : {};
}

function withMeta(job: Pick<UploadJob, 'metadata'>, patch: AutopostMeta): Prisma.InputJsonValue {
  const m = (job.metadata && typeof job.metadata === 'object' ? job.metadata : {}) as Record<string, unknown>;
  return { ...m, autopost: { ...metaOf(job), ...patch } } as Prisma.InputJsonValue;
}

// ───────── settings ─────────

export function rulesOf(s: AutopostChannel): Rules {
  return {
    slotTimes: [...s.slotTimes].sort(),
    weekdays: [...s.weekdays].sort((a, b) => a - b),
    postsPerDay: s.postsPerDay,
    minGapMinutes: s.minGapMinutes,
    timezone: safeTimeZone(s.timezone),
  };
}

export async function ensureSettings(channelId: string, timezone?: string | null, client: Pick<Prisma.TransactionClient, 'autopostChannel'> = db): Promise<AutopostChannel> {
  return client.autopostChannel.upsert({
    where: { channelId },
    create: { channelId, timezone: safeTimeZone(timezone) },
    update: {},
  });
}

export async function ownedChannel(userId: string, channelId: string, client: Pick<Prisma.TransactionClient, 'channel'> = db) {
  const channel = await client.channel.findFirst({ where: { id: channelId, userId, platform: { in: mobileV1Platforms } } });
  if (!channel) throw new AutopostError(404, 'channel_not_found', 'Channel not found');
  return channel;
}

export async function ownedJob(userId: string, jobId: string): Promise<UploadJob> {
  const job = await db.uploadJob.findFirst({ where: { id: jobId, userId, targetPlatform: { in: mobileV1Platforms } } });
  if (!job) throw new AutopostError(404, 'post_not_found', 'Video not found');
  return job;
}

// ───────── occupancy and slot context ─────────

/** Times this channel already uses (recent and planned). */
type JobReader = Pick<Prisma.TransactionClient, 'uploadJob'>;

async function occupied(channelId: string, now: Date, exceptIds: string[], client: JobReader): Promise<Date[]> {
  const since = new Date(now.getTime() - 2 * DAY);
  const jobs = await client.uploadJob.findMany({
    where: {
      channelId,
      ...(exceptIds.length ? { id: { notIn: exceptIds } } : {}),
      OR: [
        { status: { in: ['QUEUED', 'UPLOADING', 'COMPLETED'] }, scheduledAt: { gte: since } },
        { status: 'COMPLETED', scheduledAt: null, completedAt: { gte: since } },
        { status: 'UPLOADING', scheduledAt: null },
      ],
    },
    select: { scheduledAt: true, completedAt: true, startedAt: true },
  });
  return jobs
    .map((j) => j.scheduledAt ?? j.completedAt ?? j.startedAt)
    .filter((d): d is Date => d instanceof Date);
}

export async function slotContext(s: AutopostChannel, now: Date, exceptIds: string[] = [], client: JobReader = db): Promise<SlotContext> {
  return {
    rules: rulesOf(s),
    dailyCap: DAILY_CAP,
    occupied: await occupied(s.channelId, now, exceptIds, client),
    pausedUntil: s.pausedUntil && s.pausedUntil.getTime() > now.getTime() ? s.pausedUntil : null,
  };
}

// ───────── planning ─────────

type Placeable = Pick<UploadJob, 'id' | 'metadata'> & Partial<Pick<UploadJob, 'scheduledAt'>>;

async function lockSchedule(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'autopost:create:' + userId}, 0))`;
}

async function writePlan(writes: Prisma.PrismaPromise<{ count: number }>[], tx?: Prisma.TransactionClient) {
  const changes = tx ? await Promise.all(writes) : await db.$transaction(writes);
  if (tx && changes.some(change => change.count === 0)) {
    throw new AutopostError(409, 'queue_changed', 'The queue changed during scheduling. Please try again.');
  }
}

/**
 * Puts jobs into the nearest free slots one after another, in the given
 * order. Jobs without a slot go to the stock. Returns how many were placed.
 */
async function placeInOrder(s: AutopostChannel, jobs: Placeable[], now: Date, tx?: Prisma.TransactionClient): Promise<number> {
  if (jobs.length === 0) return 0;
  const ctx = await slotContext(s, now, jobs.map((j) => j.id), tx);
  let placed = 0;
  let slotsRemain = s.autopostEnabled;
  const writes: Prisma.PrismaPromise<{ count: number }>[] = [];
  for (const job of jobs) {
    const [slot] = slotsRemain ? nextFreeSlots(ctx, now, 1) : [];
    if (slot) {
      ctx.occupied.push(slot.at);
      placed++;
    } else {
      slotsRemain = false;
    }
    writes.push(
      (tx ?? db).uploadJob.updateMany({
        where: { id: job.id, status: 'QUEUED', scheduledAt: job.scheduledAt },
        data: { scheduledAt: slot ? slot.at : null, metadata: withMeta(job, { slotReason: slot ? slot.reason : null }) },
      }),
    );
  }
  await writePlan(writes, tx);
  return placed;
}

const stockWhere = (channelId: string): Prisma.UploadJobWhereInput => ({
  channelId,
  consumerRef: AUTOPOST_REF,
  status: 'QUEUED',
  scheduledAt: null,
});

/** Unclaimed jobs in the caller's scheduling window, earliest first. */
async function plannedJobs(channelId: string, scheduledAt: Prisma.DateTimeNullableFilter<'UploadJob'>, tx?: Prisma.TransactionClient) {
  return (tx ?? db).uploadJob.findMany({
    where: {
      channelId,
      consumerRef: AUTOPOST_REF,
      status: 'QUEUED',
      scheduledAt,
    },
    orderBy: { scheduledAt: 'asc' },
    select: { id: true, metadata: true, scheduledAt: true },
  });
}

/** Moves stock into free slots while the channel publishes. */
export async function fillStock(s: AutopostChannel, now = new Date(), tx?: Prisma.TransactionClient): Promise<number> {
  if (!s.autopostEnabled) return 0;
  const stock = await (tx ?? db).uploadJob.findMany({
    where: stockWhere(s.channelId),
    orderBy: { createdAt: 'asc' },
    select: { id: true, metadata: true, scheduledAt: true },
    take: 500,
  });
  return placeInOrder(s, stock, now, tx);
}

/** New rules: the whole future plan is laid out again, order kept. */
export async function replan(s: AutopostChannel, now = new Date(), tx?: Prisma.TransactionClient): Promise<void> {
  const plan = await plannedJobs(s.channelId, { gt: new Date(now.getTime() + MINUTE) }, tx);
  const stock = await (tx ?? db).uploadJob.findMany({
    where: stockWhere(s.channelId),
    orderBy: { createdAt: 'asc' },
    select: { id: true, metadata: true, scheduledAt: true },
    take: 500,
  });
  await placeInOrder(s, [...plan, ...stock], now, tx);
}

/** Disabling the schedule also releases due jobs still waiting for a worker. */
async function releasePlan(s: AutopostChannel, tx: Prisma.TransactionClient): Promise<void> {
  const plan = await plannedJobs(s.channelId, { not: null }, tx);
  if (plan.length === 0) return;
  await writePlan(
    plan.map((job) =>
      tx.uploadJob.updateMany({
        where: { id: job.id, status: 'QUEUED', scheduledAt: job.scheduledAt },
        data: { scheduledAt: null, metadata: withMeta(job, { slotReason: null }) },
      }),
    ), tx,
  );
}

/** Pause: everything planned inside the pause moves to slots after it. */
export async function shiftOutOfPause(s: AutopostChannel, now = new Date(), tx?: Prisma.TransactionClient): Promise<void> {
  if (!s.pausedUntil || s.pausedUntil.getTime() <= now.getTime()) return;
  const inside = await plannedJobs(s.channelId, { lt: s.pausedUntil }, tx);
  await placeInOrder(s, inside, now, tx);
}

const lastMaintain = new Map<string, number>();

/** Cheap catch-up on reads: stock flows into slots that opened with time. */
export async function maintain(userId: string, now = new Date()): Promise<void> {
  const last = lastMaintain.get(userId) ?? 0;
  if (now.getTime() - last < 30_000) return;
  lastMaintain.set(userId, now.getTime());
  if (lastMaintain.size > 5000) lastMaintain.clear();
  const settings = await db.autopostChannel.findMany({
    where: { autopostEnabled: true, channel: { userId, platform: { in: mobileV1Platforms } } },
  });
  for (const s of settings) {
    const has = await db.uploadJob.count({ where: stockWhere(s.channelId) });
    if (has > 0) {
      await db.$transaction(async tx => {
        await lockSchedule(tx, userId);
        const latest = await tx.autopostChannel.findFirst({ where: { channelId: s.channelId, channel: { userId } } });
        if (latest) await fillStock(latest, now, tx);
      }, { timeout: 30000 });
    }
  }
}

// ───────── rules ─────────

export interface RulesPatch {
  slotTimes?: string[];
  weekdays?: number[];
  postsPerDay?: number;
  minGapMinutes?: number;
  timezone?: string;
}

type SettingsPatch = { rules?: RulesPatch; autopostEnabled?: boolean; pausedUntil?: string | null; expectedPausedUntil?: string | null };

export function activePauseUntil(until: Date | null, now = new Date()) {
  return until && until > now ? until.toISOString() : null;
}

function settingsChanges(patch: SettingsPatch, now: Date) {
  const data: Prisma.AutopostChannelUpdateInput = {};
  const r = patch.rules;
  if (r) {
    if (r.slotTimes) {
      const slots = [...new Set(r.slotTimes)].sort();
      if (slots.length === 0) throw new AutopostError(400, 'no_slots', 'At least one slot is required');
      if (slots.length > MAX_SLOTS) throw new AutopostError(400, 'too_many_slots', `At most ${MAX_SLOTS} slots`);
      data.slotTimes = slots;
    }
    if (r.weekdays) {
      const days = [...new Set(r.weekdays)].sort((a, b) => a - b);
      if (days.length === 0) throw new AutopostError(400, 'no_weekdays', 'At least one weekday is required');
      data.weekdays = days;
    }
    if (r.postsPerDay != null) data.postsPerDay = Math.max(1, Math.min(MAX_POSTS_PER_DAY, Math.round(r.postsPerDay)));
    if (r.minGapMinutes != null) data.minGapMinutes = Math.max(0, Math.min(24 * 60, Math.round(r.minGapMinutes)));
    if (r.timezone != null) data.timezone = safeTimeZone(r.timezone);
  }
  if (patch.autopostEnabled != null) data.autopostEnabled = patch.autopostEnabled;
  if (patch.pausedUntil !== undefined) {
    if (patch.pausedUntil === null) data.pausedUntil = null;
    else {
      const until = new Date(patch.pausedUntil);
      if (Number.isNaN(until.getTime()) || until.getTime() <= now.getTime()) {
        throw new AutopostError(400, 'invalid_pause', 'The pause must end in the future');
      }
      if (until.getTime() > now.getTime() + 366 * DAY) throw new AutopostError(400, 'invalid_pause', 'The pause is too long');
      data.pausedUntil = until;
    }
  }

  return data;
}

export async function updateSettings(userId: string, channelId: string, patch: SettingsPatch, expected?: Rules, now = new Date()) {
  const data = settingsChanges(patch, now);
  return db.$transaction(async tx => {
    await lockSchedule(tx, userId);
    await ownedChannel(userId, channelId, tx);
    const current = await ensureSettings(channelId, null, tx);
    const rules = rulesOf(current);
    const changed = !!patch.rules && rulesKey(rules) !== rulesKey({ ...rules, ...patch.rules });
    if (changed && expected && rulesKey(expected) !== rulesKey(rules)) {
      throw new AutopostError(409, 'rules_changed', 'The channel schedule changed on another device.');
    }
    const shouldReplan = !!patch.rules && (changed || !expected);
    const currentPause = activePauseUntil(current.pausedUntil, now);
    const changePause = patch.pausedUntil !== undefined &&
      (patch.expectedPausedUntil === undefined || patch.pausedUntil !== currentPause);
    if (changePause && patch.expectedPausedUntil !== undefined && patch.expectedPausedUntil !== currentPause) {
      throw new AutopostError(409, 'pause_changed', 'The channel pause changed on another device.');
    }
    if (!shouldReplan && patch.autopostEnabled === undefined && !changePause) return current;
    const next = await tx.autopostChannel.update({ where: { channelId }, data });
    if (shouldReplan) await replan(next, now, tx);
    if (patch.autopostEnabled === false && current.autopostEnabled) await releasePlan(next, tx);
    if (patch.autopostEnabled === true) await fillStock(next, now, tx);
    if (changePause && patch.pausedUntil) await shiftOutOfPause(next, now, tx);
    if (changePause && patch.pausedUntil === null) await fillStock(next, now, tx);
    return next;
  }, { timeout: 30000, isolationLevel: 'ReadCommitted' });
}

// ───────── videos ─────────

const TITLE_MAX = 100;
const DESCRIPTION_MAX = 5000;

/**
 * YouTube needs a title of 1 to 100 characters. Posts for other networks may come without one: the studio does not prefill
 * the title, because Meta, LinkedIn, X and TikTok forbid prefilled captions. Each delivery copes with an empty title.
 */
export function checkTitle(raw: string, required = true): string {
  const title = raw.trim();
  if (!title && required) throw new AutopostError(400, 'title_empty', 'Add a title');
  if (title.length > TITLE_MAX) throw new AutopostError(400, 'title_long', 'The title is over 100 characters');
  if (/[<>]/.test(title)) throw new AutopostError(400, 'title_symbols', 'YouTube does not allow < and > in titles');
  return title;
}

export function checkDescription(raw: string): string {
  const d = raw.trim();
  if (d.length > DESCRIPTION_MAX) throw new AutopostError(400, 'description_long', 'The description is over 5000 characters');
  if (/[<>]/.test(d)) throw new AutopostError(400, 'description_symbols', 'YouTube does not allow < and > in descriptions');
  return d;
}

function checkSocialCaption(title: string, description: string | null, platform = 'instagram') {
  if (socialCaption(title, description).length > SOCIAL_CAPTION_LIMIT) {
    throw new AutopostError(400, 'caption_too_long', 'The title and description together exceed 2200 characters', { platform, max: SOCIAL_CAPTION_LIMIT });
  }
}

/** Threads API video specifications: 1 GB at most (THREADS_UPLOAD_BYTES of the studio). */
export const THREADS_VIDEO_BYTES = 1_000_000_000;

/** Each network's own caption limits, checked before the post is queued. */
function checkNetworkPost(platform: ChannelPlatform, title: string, description: string | null, size?: number | null) {
  const caption = socialCaption(title, description);
  if (platform === 'INSTAGRAM' || platform === 'TIKTOK' || platform === 'FACEBOOK') checkSocialCaption(title, description, platform.toLowerCase());
  if (platform === 'TELEGRAM') checkTelegramPost(title, description, size);
  if (platform === 'THREADS' && characters(caption) > THREADS_TEXT_LIMIT) {
    throw new AutopostError(400, 'caption_too_long', 'The title and description together exceed 500 characters', { platform: 'threads', max: THREADS_TEXT_LIMIT });
  }
  if (platform === 'THREADS' && typeof size === 'number' && size > THREADS_VIDEO_BYTES) {
    throw new AutopostError(400, 'threads_video_too_large', 'Threads accepts videos up to 1 GB');
  }
  if (platform === 'LINKEDIN' && characters(caption) > LINKEDIN_COMMENTARY_LIMIT) {
    throw new AutopostError(400, 'caption_too_long', 'The title and description together exceed 3000 characters', { platform: 'linkedin', max: LINKEDIN_COMMENTARY_LIMIT });
  }
  if (platform === 'PINTEREST' && characters(title) > PINTEREST_TITLE_LIMIT) {
    throw new AutopostError(400, 'title_long', 'The title is over 100 characters');
  }
  if (platform === 'PINTEREST' && characters(description ?? '') > PINTEREST_DESCRIPTION_LIMIT) {
    throw new AutopostError(400, 'description_long', 'Pinterest descriptions are limited to 500 characters', { platform: 'pinterest', max: PINTEREST_DESCRIPTION_LIMIT });
  }
  // Bluesky counts graphemes: an emoji with skin tone or a flag is one character.
  if (platform === 'BLUESKY' && blueskyTextProblem(caption)) {
    throw new AutopostError(400, 'caption_too_long', 'The title and description together exceed 300 characters', { platform: 'bluesky', max: 300 });
  }
  if (platform === 'BLUESKY' && typeof size === 'number' && size > BLUESKY_VIDEO_BYTES) {
    throw new AutopostError(400, 'bluesky_video_too_large', 'Bluesky accepts videos up to 300 MB');
  }
  // Tumblr limits each paragraph (an NPF text block), not the caption as a whole.
  if (platform === 'TUMBLR' && tumblrTextProblem(title, description)) {
    throw new AutopostError(400, 'caption_too_long', 'Each paragraph of the title and description must stay within 4096 characters',
      { platform: 'tumblr', max: TUMBLR_TEXT_BLOCK_LIMIT });
  }
  if (platform === 'TUMBLR' && typeof size === 'number' && size > TUMBLR_VIDEO_BYTES) {
    throw new AutopostError(400, 'tumblr_video_too_large', 'Tumblr accepts videos up to 500 MB');
  }
  // VK limits the video name and description separately (video.save).
  const vk = platform === 'VK' ? vkTextProblem(title, description) : null;
  if (vk === 'title') {
    throw new AutopostError(400, 'caption_too_long', 'VK video titles are limited to 128 characters', { platform: 'vk', max: VK_TITLE_LIMIT });
  }
  if (vk === 'description') {
    throw new AutopostError(400, 'caption_too_long', 'VK video descriptions are limited to 5000 characters', { platform: 'vk', max: VK_DESCRIPTION_LIMIT });
  }
  // OK limits the video title (video.update, 1000 characters); descriptions are kept to the same length as VK's.
  const ok = platform === 'OK' ? okTextProblem(title, description) : null;
  if (ok === 'title') {
    throw new AutopostError(400, 'caption_too_long', 'OK video titles are limited to 1000 characters', { platform: 'ok', max: OK_TITLE_LIMIT });
  }
  if (ok === 'description') {
    throw new AutopostError(400, 'caption_too_long', 'OK video descriptions are limited to 5000 characters', { platform: 'ok', max: OK_DESCRIPTION_LIMIT });
  }
  if (platform === 'OK' && typeof size === 'number' && size > OK_MAX_BYTES) {
    throw new AutopostError(400, 'ok_video_too_large', 'OK accepts videos up to 1 GB');
  }
  // A Discord message holds the title and description together.
  if (platform === 'DISCORD' && characters(caption) > DISCORD_CONTENT_LIMIT) {
    throw new AutopostError(400, 'caption_too_long', 'The title and description together exceed 2000 characters', { platform: 'discord', max: DISCORD_CONTENT_LIMIT });
  }
  // X weighs the post text: links count 23, emoji and CJK characters count 2.
  if (platform === 'X' && xTextProblem(title, description)) {
    throw new AutopostError(400, 'caption_too_long', 'The title and description together exceed 280 characters as X counts them', { platform: 'x', max: X_TEXT_LIMIT });
  }
  // Viber and LINE send the caption as its own text message after the video.
  const text = tokenTextProblem(platform, title, description);
  if (text) throw new AutopostError(400, text.code, text.message, text.extra);
  // SmugMug takes the description as the caption of the image, in a request header.
  const smugmugText = smugmugTextProblem(platform, description);
  if (smugmugText) throw new AutopostError(400, smugmugText.code, smugmugText.message, smugmugText.extra);
  // PeerTube video names and Lemmy post titles need at least 3 characters; longer ones are cut when posted. Without a
  // title, the first line of the description is the name (postHeadline, as the deliveries do).
  if ((platform === 'PEERTUBE' || platform === 'LEMMY') && characters(postHeadline(title, description).title) < 3) {
    throw new AutopostError(400, 'title_short', `${platform === 'PEERTUBE' ? 'PeerTube' : 'Lemmy'} needs a title of at least 3 characters`,
      { platform: platform.toLowerCase(), min: 3 });
  }
  // A Ghost post needs a title: the post title or the first line of the description.
  if (platform === 'GHOST' && !postHeadline(title, description).title) {
    throw new AutopostError(400, 'title_empty', 'Add a title or a description for Ghost', { platform: 'ghost' });
  }
}

const LIMIT_NAMES = { misskey: 'Misskey', pixelfed: 'Pixelfed', mastodon: 'Mastodon', wordpress: 'WordPress.com' } as const;

/**
 * Misskey, Pixelfed and Mastodon servers announce their own text and upload limits, a WordPress.com site its upload
 * limit; the channel keeps the values it was connected with. A Mastodon server also names the video types it takes.
 */
async function checkChannelPost(userId: string, channelId: string, platform: ChannelPlatform, title: string, description: string | null,
  size?: number | null, ext?: string) {
  const limits = await channelLimits(userId, channelId, platform);
  if (!limits) return;
  const name = LIMIT_NAMES[limits.network];
  const caption = socialCaption(title, description);
  if (limits.textMax !== null && (limits.graphemes ? graphemes(caption) : characters(caption)) > limits.textMax) {
    throw new AutopostError(400, 'caption_too_long', `The title and description together exceed ${limits.textMax} characters on this ${name} server`,
      { platform: limits.network, max: limits.textMax });
  }
  if (limits.fileBytes !== null && typeof size === 'number' && size > limits.fileBytes) {
    const mb = Math.floor(limits.fileBytes / 1_000_000);
    throw new AutopostError(400, `${limits.network}_video_too_large`,
      limits.network === 'wordpress' ? `This WordPress.com site accepts files up to ${mb} MB` : `This ${name} server accepts videos up to ${mb} MB`,
      { platform: limits.network, maxBytes: limits.fileBytes });
  }
  const type = ext ? VIDEO_TYPES[ext.toLowerCase()] : undefined;
  if (limits.network === 'mastodon' && ext && !(type && typeAllowed(type, limits.types))) {
    throw new AutopostError(400, 'mastodon_video_format', 'This Mastodon server does not accept this video format', { platform: 'mastodon' });
  }
}

/** Discord webhooks take files up to 20 MB; a larger video is re-encoded only when it lasts up to 3 minutes. */
function checkDiscordFile(platform: ChannelPlatform, size?: number | null, seconds?: number | null) {
  if (platform !== 'DISCORD' || typeof size !== 'number' || typeof seconds !== 'number') return;
  if (discordPlan(size, seconds).action === 'too_large') {
    throw new AutopostError(400, 'discord_file_too_large',
      `Discord accepts files up to 20 MB. Longer videos must last ${DISCORD_TRANSCODE_SECONDS / 60} minutes or less to be compressed.`);
  }
}

/**
 * Facebook Reels accept 3 to 90 seconds, LinkedIn up to 30 minutes, Pinterest 4 seconds to 15 minutes, Bluesky and Tumblr up to
 * 10 minutes, X 0.5 seconds to 20 minutes (accounts without X Premium).
 */
function checkNetworkDuration(platform: ChannelPlatform, seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds)) return;
  const range: Partial<Record<ChannelPlatform, [number, number, string]>> = {
    FACEBOOK: [3, 90, 'Facebook Reels must be between 3 and 90 seconds long'],
    LINKEDIN: [3, 1800, 'LinkedIn accepts videos from 3 seconds to 30 minutes'],
    PINTEREST: [4, 900, 'Pinterest accepts videos from 4 seconds to 15 minutes'],
    BLUESKY: [0, BLUESKY_VIDEO_SECONDS, 'Bluesky accepts videos up to 10 minutes'],
    TUMBLR: [0, TUMBLR_VIDEO_SECONDS, 'Tumblr accepts videos up to 10 minutes'],
    X: [X_VIDEO_MIN_SECONDS, X_VIDEO_SECONDS, 'X accepts videos from 0.5 seconds to 20 minutes'],
  };
  const rule = range[platform];
  if (rule && (seconds < rule[0] || seconds > rule[1])) throw new AutopostError(400, 'video_duration', rule[2]);
}

/** Bot API limits: the caption is the title and description, the file is sent by the bot itself. */
function checkTelegramPost(title: string, description: string | null, size?: number | null) {
  if (Array.from(socialCaption(title, description)).length > TELEGRAM_CAPTION_LIMIT) {
    throw new AutopostError(400, 'caption_too_long', 'The title and description together exceed 1024 characters', { platform: 'telegram', max: TELEGRAM_CAPTION_LIMIT });
  }
  if (typeof size === 'number' && size > TELEGRAM_VIDEO_LIMIT) {
    throw new AutopostError(400, 'telegram_video_too_large', 'Telegram accepts videos up to 50 MB');
  }
}

/** Published X posts this recent count as taken text for the person's other X accounts. */
export const X_DUPLICATE_DAYS = 30;

/** Case, spacing and Unicode width do not make two X texts different. */
function xTextKey(title: string, description: string | null) {
  return xPostText(title, description).normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/g, ' ').trim();
}

/**
 * X Developer Policy and X Rules: never post identical or substantially similar content across multiple accounts. A post
 * for one X account is refused while another of the person's X accounts has the same text waiting, running or published
 * in the last X_DUPLICATE_DAYS days. Call under the owner's schedule lock, before any write.
 */
async function assertXTextUnique(userId: string, post: { id?: string; channelId: string; title: string; description: string | null },
  client: JobReader, now: Date) {
  const key = xTextKey(post.title, post.description);
  // A video post without any text has no text to repeat.
  if (!key) return;
  const since = new Date(now.getTime() - X_DUPLICATE_DAYS * DAY);
  const others = await client.uploadJob.findMany({
    where: {
      userId, consumerRef: AUTOPOST_REF, targetPlatform: 'X', channelId: { not: post.channelId },
      ...(post.id ? { id: { not: post.id } } : {}),
      OR: [{ status: { in: ['QUEUED', 'UPLOADING'] } }, { status: 'COMPLETED', completedAt: { gte: since } }],
    },
    select: { title: true, description: true },
  });
  if (others.some(other => xTextKey(other.title, other.description) === key)) {
    throw new AutopostError(409, 'x_duplicate_text',
      'Another of your X accounts already has a post with this text. X does not allow the same text on several accounts: change the text for this account.',
      { platform: 'x' });
  }
}

function timeError(problem: ManualTimeProblem): AutopostError {
  const messages: Record<ManualTimeProblem, string> = {
    past: 'That time has passed',
    too_soon: 'Too soon: at least 15 minutes are needed',
    gap: 'Too close to another video of this channel',
    cap: 'The daily limit of the channel is already used that day',
    paused: 'The channel is paused at that time',
    horizon: 'That time is too far ahead',
  };
  return new AutopostError(409, problem, messages[problem]);
}

interface PublishIntent {
  channelId: string;
  title: string;
  description?: string;
  fileId: string;
  publishAt: string;
  visibility: 'public' | 'unlisted' | 'private';
  madeForKids?: boolean;
  tikTokOptions?: TikTokPostSettings;
  pinterestBoardId?: string;
}

export interface NewVideo extends PublishIntent {
  editorClip?: AutopostMeta['editorClip'];
  tags?: string[];
  description: string;
  ext: string;
  size: number | null;
  durationSec: number | null;
  videoUrl: string;
  thumbnailUrl: string | null;
}

function intentHash(input: PublishIntent) {
  const at = input.publishAt === 'auto' || input.publishAt === 'now' ? input.publishAt : new Date(input.publishAt).toISOString();
  const options = input.tikTokOptions ? TikTokSettings.parse(input.tikTokOptions) : null;
  return createHash('sha256').update(JSON.stringify([
    input.channelId, input.title.trim(), (input.description ?? '').trim(), at,
    input.visibility, input.madeForKids ?? null, options,
    // Appended only when set, so posts created before the board choice keep their hash.
    ...(input.pinterestBoardId ? [input.pinterestBoardId] : []),
  ])).digest('hex');
}

// Older jobs have no original request hash. Match the settings we can establish
// from the stored job; a changed post must be checked in the queue.
function legacyIntentMatches(job: UploadJob, input: PublishIntent) {
  const meta = metaOf(job);
  if (job.channelId !== input.channelId || job.title !== input.title.trim()
    || (job.description ?? '') !== (input.description ?? '').trim()
    || meta.madeForKids !== input.madeForKids) return false;
  if (input.publishAt === 'auto' ? meta.slotReason === 'manual'
    : meta.slotReason !== 'manual' || job.scheduledAt?.getTime() !== Date.parse(input.publishAt)) return false;
  if (job.targetPlatform !== 'TIKTOK') return job.privacyStatus === input.visibility && !input.tikTokOptions;
  const stored = (job.metadata as { social?: { options?: unknown } } | null)?.social?.options;
  const options = TikTokSettings.safeParse(stored);
  return options.success && Boolean(input.tikTokOptions)
    && JSON.stringify(options.data) === JSON.stringify(TikTokSettings.parse(input.tikTokOptions));
}

/**
 * A post is keyed by its uploaded file and its channel: the same file for the same channel replays the first post,
 * the same file for another channel is a new post that shares the stored video.
 */
export async function findVideoReplay(userId: string, input: PublishIntent, client: JobReader = db) {
  const job = await client.uploadJob.findFirst({
    where: { userId, consumerRef: AUTOPOST_REF, idempotencyKey: input.fileId, channelId: input.channelId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  if (!job) return null;
  const original = metaOf(job).requestHash;
  if (original ? original === intentHash(input) : legacyIntentMatches(job, input)) return job;
  throw new AutopostError(409, 'post_already_created', 'This upload already has a post for this channel with different settings. Check your publishing queue.');
}

export interface CreateHooks {
  /**
   * Runs inside the create transaction after the replay check, so a replay is never refused by it. A batch uses it
   * for its own limits, an upload to hold its stored file until the new post is committed.
   */
  beforeCreate?: (tx: Prisma.TransactionClient) => Promise<void>;
}

export async function createVideo(userId: string, apiKeyId: string | null, input: NewVideo, now = new Date(), hooks: CreateHooks = {}) {
  const channel = await ownedChannel(userId, input.channelId);
  // A grant from another app would fail at publishing time: say so now, as the channel list does.
  if (await channelGrantFromOtherApp(userId, channel)) throw new AutopostError(409, 'channel_lost', 'Reconnect the channel first');
  if (input.editorClip && channel.platform !== 'YOUTUBE') {
    throw new AutopostError(400, 'wrong_platform', 'Choose a YouTube channel');
  }
  const title = checkTitle(input.title, channel.platform === 'YOUTUBE');
  const description = checkDescription(input.description);
  checkNetworkPost(channel.platform, title, description, input.size);
  await checkChannelPost(userId, channel.id, channel.platform, title, description, input.size, input.ext);
  checkNetworkDuration(channel.platform, input.durationSec ?? null);
  checkDiscordFile(channel.platform, input.size, input.durationSec);
  if (input.pinterestBoardId && channel.platform !== 'PINTEREST') throw new AutopostError(400, 'invalid_input', 'A board applies to Pinterest only');
  // Pinterest Developer Guidelines: the person chooses where each Pin goes. No board is ever picked for them.
  if (channel.platform === 'PINTEREST' && !input.pinterestBoardId) {
    throw new AutopostError(400, 'pinterest_board_required',
      'Choose a Pinterest board for this post. If the app does not offer a board choice yet, schedule Pinterest posts in the web studio.',
      { platform: 'pinterest' });
  }
  if (channel.platform === 'PINTEREST' && input.ext !== undefined && !pinterestMediaType(input.ext)) {
    throw new AutopostError(400, 'pinterest_video_format', 'Pinterest accepts MP4, MOV and M4V videos');
  }
  if (channel.platform === 'LINKEDIN' && input.ext !== undefined && typeof input.size === 'number' && !fitsLinkedInFile(input.ext, input.size)) {
    throw new AutopostError(400, 'linkedin_video_spec', 'LinkedIn accepts MP4 videos from 75 KB to 500 MB');
  }
  const file = tokenFileProblem(channel.platform, input.ext, input.size, input.durationSec)
    ?? smugmugFileProblem(channel.platform, input.ext, input.size, input.durationSec);
  if (file) throw new AutopostError(400, file.code, file.message, file.extra);
  let social;
  try { social = await prepareSocialPost(userId, channel, input); }
  catch (error) {
    // Checked by field: instanceof is not reliable in the standalone bundle.
    if ((error as { providerCode?: unknown } | null)?.providerCode === TIKTOK_PRIVATE_ONLY) {
      throw new AutopostError(400, TIKTOK_PRIVATE_ONLY, TIKTOK_PRIVATE_ONLY_MESSAGE);
    }
    throw new AutopostError(400, 'social_settings', 'Review this network publishing settings and try again');
  }
  const tikTokVisibility: Record<string, string> = { SELF_ONLY: 'private', PUBLIC_TO_EVERYONE: 'public', MUTUAL_FOLLOW_FRIENDS: 'friends', FOLLOWER_OF_CREATOR: 'followers' };
  const privacyStatus = social?.platform === 'tiktok' ? tikTokVisibility[social.options!.privacyLevel] : input.visibility;
  if (!privacyStatus) throw new AutopostError(400, 'social_settings', 'This privacy option is not supported yet');

  const result = await db.$transaction(async tx => {
    // All app and browser creates for this owner share a short critical section.
    // Provider calls and media probing have already finished.
    await lockSchedule(tx, userId);
    const existing = await findVideoReplay(userId, input, tx);
    if (existing) return { post: existing, created: false };
    await hooks.beforeCreate?.(tx);
    await assertPlanRoom(userId, 'queue', 1, tx, now);
    const s = await ensureSettings(channel.id, null, tx);
    const ctx = await slotContext(s, now, [], tx);
    let scheduledAt: Date | null = null;
    let slotReason: AutopostMeta['slotReason'] = null;
    if (input.publishAt === 'now' && input.editorClip) {
      assertCanPublishNow(s, ctx, now);
      scheduledAt = now;
      slotReason = 'now';
    } else if (input.publishAt === 'auto') {
      if (s.autopostEnabled) {
        const [slot] = nextFreeSlots(ctx, now, 1);
        if (slot) {
          scheduledAt = slot.at;
          slotReason = slot.reason;
        }
      }
    } else {
      const at = new Date(input.publishAt);
      const problem = checkManualTime(ctx, at, now);
      if (problem) throw timeError(problem);
      scheduledAt = at;
      slotReason = 'manual';
    }
    if (channel.platform === 'X') {
      await assertXTextUnique(userId, { channelId: channel.id, title, description: description || null }, tx, now);
      // X is paid per post: the post must fit the plan's X quota for its month (402 plan_limit, limit 'x_posts').
      await assertXRoom(userId, { title, description: description || null, scheduledAt }, { client: tx, now });
    }

    const job = await tx.uploadJob.create({
      data: {
        userId,
        apiKeyId,
        source: apiKeyId ? 'API' : 'WEB_UI',
        consumerRef: AUTOPOST_REF,
        // One post per uploaded file and channel: a repeated create returns the same job (see findVideoReplay).
        idempotencyKey: input.fileId,
        ...(input.tags ? { tags: input.tags } : {}),
        channelId: channel.id,
        targetPlatform: channel.platform,
        videoUrl: input.videoUrl,
        thumbnailUrl: input.thumbnailUrl,
        title,
        description: description || null,
        privacyStatus,
        scheduledAt,
        status: 'QUEUED',
        metadata: {
          ...(social ? { social: JSON.parse(JSON.stringify(social)) as Prisma.InputJsonValue } : {}),
          autopost: {
            ...(typeof input.madeForKids === 'boolean' ? { madeForKids: input.madeForKids } : {}),
            requestHash: intentHash(input),
            fileId: input.fileId,
            ext: input.ext,
            ...(input.size === null ? {} : {size: input.size}),
            ...(input.editorClip ? {editorClip: input.editorClip} : {}),
            durationSec: input.durationSec,
            slotReason,
          },
        },
      },
    });
    return { post: job, created: true };
  }, { isolationLevel: 'ReadCommitted' });
  if (result.created && apiKeyId) {
    await db.apiKey.update({ where: { id: apiKeyId }, data: { monthlyUsage: { increment: 1 } } }).catch(() => undefined);
  }
  return result;
}

function isApp(job: UploadJob) {
  return job.consumerRef === AUTOPOST_REF;
}

/**
 * A failed or cancelled app post does not count toward the plan queue (usage counts QUEUED and UPLOADING), so putting
 * it back into the queue needs room like a new post. Call inside the transaction that holds lockSchedule.
 */
async function assertQueueRoom(job: UploadJob, tx: Prisma.TransactionClient, now: Date) {
  if (isApp(job)) await assertPlanRoom(job.userId, 'queue', 1, tx, now);
}

function assertCanSendAgain(job: UploadJob) {
  if (job.errorMessage?.startsWith('unknown_delivery:') || (isApp(job) && job.targetPlatform === 'YOUTUBE' && job.youtubeVideoId)) {
    throw new AutopostError(409, 'unknown_delivery', 'Check the platform before creating another post; this video may already be published');
  }
}

export async function retryVideo(job: UploadJob, now = new Date()): Promise<UploadJob> {
  assertCanSendAgain(job);
  if (job.status !== 'FAILED') throw new AutopostError(409, 'invalid_state', 'Only a failed video can be retried');
  return db.$transaction(async tx => {
    await lockSchedule(tx, job.userId);
    const settings = await ensureSettings(job.channelId, null, tx);
    if (settings.connectionLostAt) throw new AutopostError(409, 'channel_lost', 'Reconnect the channel first');
    await assertQueueRoom(job, tx, now);
    if (job.targetPlatform === 'X') await assertXTextUnique(job.userId, job, tx, now);
    const [queued] = await tx.uploadJob.updateManyAndReturn({
      where: { id: job.id, status: 'FAILED', startedAt: job.startedAt, errorMessage: job.errorMessage, youtubeVideoId: job.youtubeVideoId },
      data: { status: 'QUEUED', retryCount: 0, errorMessage: null, startedAt: null, completedAt: null, uploadProgress: 0, scheduledAt: null },
    });
    if (!queued) throw new AutopostError(409, 'invalid_state', 'The video has already changed');
    await placeInOrder(settings, [queued], now, tx);
    const placed = await tx.uploadJob.findUniqueOrThrow({ where: { id: queued.id } });
    if (placed.targetPlatform === 'X') await assertXRoom(job.userId, placed, { client: tx, now, exceptId: placed.id });
    return placed;
  });
}

export async function rescheduleVideo(job: UploadJob, at: string | 'auto', now = new Date()): Promise<UploadJob> {
  assertCanSendAgain(job);
  if (job.status !== 'QUEUED' && job.status !== 'FAILED') {
    throw new AutopostError(409, 'invalid_state', 'This video can no longer be moved');
  }
  return db.$transaction(async tx => {
    await lockSchedule(tx, job.userId);
    // Moving a failed post puts it back into the queue; a waiting one already counts.
    if (job.status === 'FAILED') await assertQueueRoom(job, tx, now);
    if (job.status === 'FAILED' && job.targetPlatform === 'X') await assertXTextUnique(job.userId, job, tx, now);
    const s = await ensureSettings(job.channelId, null, tx);
    const ctx = await slotContext(s, now, [job.id], tx);
    let scheduledAt: Date;
    let slotReason: AutopostMeta['slotReason'];
    if (at === 'auto') {
      // Its own current slot counts as taken: «move» means the next free one.
      if (job.scheduledAt) ctx.occupied.push(job.scheduledAt);
      const [slot] = nextFreeSlots(ctx, now, 1);
      if (!slot) throw new AutopostError(409, 'no_free_slots', 'No free slots: check the channel slots and weekdays');
      scheduledAt = slot.at;
      slotReason = slot.reason;
    } else {
      const when = new Date(at);
      const problem = checkManualTime(ctx, when, now);
      if (problem) throw timeError(problem);
      scheduledAt = when;
      slotReason = 'manual';
    }
    if (job.targetPlatform === 'X') await assertXRoom(job.userId, { ...job, scheduledAt }, { client: tx, now, exceptId: job.id });
    const updated = await tx.uploadJob.updateMany({
      where: { id: job.id, status: job.status, scheduledAt: job.scheduledAt, youtubeVideoId: job.youtubeVideoId },
      data: {
        status: 'QUEUED',
        scheduledAt,
        errorMessage: null,
        retryCount: 0,
        startedAt: null,
        completedAt: null,
        metadata: withMeta(job, { slotReason }),
      },
    });
    if (!updated.count) throw new AutopostError(409, 'invalid_state', 'The video has already changed');
    return tx.uploadJob.findUniqueOrThrow({ where: { id: job.id } });
  });
}

export async function cancelVideo(job: UploadJob, now = new Date()): Promise<UploadJob> {
  if (job.status !== 'QUEUED' && job.status !== 'FAILED') {
    throw new AutopostError(409, 'invalid_state', `Cannot cancel a video that is ${job.status.toLowerCase()}`);
  }
  const res = await db.uploadJob.updateMany({
    where: { id: job.id, status: job.status, scheduledAt: job.scheduledAt },
    data: { status: 'CANCELLED', completedAt: now, scheduledAt: null, metadata: withMeta(job, { slotReason: null }) },
  });
  if (res.count === 0) throw new AutopostError(409, 'invalid_state', 'The upload has already started');
  return db.uploadJob.findUniqueOrThrow({ where: { id: job.id } });
}

export async function restoreVideo(job: UploadJob, fileExists: boolean, now = new Date()): Promise<UploadJob> {
  assertCanSendAgain(job);
  if (job.status !== 'CANCELLED' || !isApp(job)) throw new AutopostError(409, 'invalid_state', 'Only a cancelled video can be restored');
  if (!fileExists) throw new AutopostError(409, 'file_missing', 'The video file is gone, upload it again');
  await db.$transaction(async tx => {
    await lockSchedule(tx, job.userId);
    await assertQueueRoom(job, tx, now);
    if (job.targetPlatform === 'X') await assertXTextUnique(job.userId, job, tx, now);
    if (job.targetPlatform === 'X') await assertXRoom(job.userId, { ...job, scheduledAt: null }, { client: tx, now, exceptId: job.id });
    const restored = await tx.uploadJob.updateMany({
      where: { id: job.id, status: 'CANCELLED' },
      data: { status: 'QUEUED', scheduledAt: null, completedAt: null, errorMessage: null, retryCount: 0, startedAt: null },
    });
    if (!restored.count) throw new AutopostError(409, 'invalid_state', 'The video has already changed');
  });
  const s = await ensureSettings(job.channelId);
  await fillStock(s, now);
  return db.uploadJob.findUniqueOrThrow({ where: { id: job.id } });
}

function assertCanPublishNow(s: AutopostChannel, ctx: SlotContext, now: Date) {
  if (s.connectionLostAt) throw new AutopostError(409, 'channel_lost', 'Reconnect the channel first');
  if (s.pausedUntil && s.pausedUntil.getTime() > now.getTime()) throw new AutopostError(409, 'paused', 'The channel is paused');
  const used = usedOnDay(
    ctx.occupied.filter((d) => d.getTime() <= now.getTime()),
    now,
    ctx.rules.timezone,
  );
  if (used >= DAILY_CAP) throw new AutopostError(409, 'cap', 'The daily limit of the channel is used up');
}

export async function publishVideoNow(job: UploadJob, now = new Date()): Promise<UploadJob> {
  assertCanSendAgain(job);
  if (job.status !== 'QUEUED') throw new AutopostError(409, 'invalid_state', 'Only a waiting video can go out now');
  // Under the owner's schedule lock, like a new post: two concurrent requests cannot both pass the daily cap or the X quota.
  return db.$transaction(async tx => {
    await lockSchedule(tx, job.userId);
    const s = await ensureSettings(job.channelId, null, tx);
    const ctx = await slotContext(s, now, [job.id], tx);
    assertCanPublishNow(s, ctx, now);
    if (job.targetPlatform === 'X') await assertXRoom(job.userId, { ...job, scheduledAt: now }, { client: tx, now, exceptId: job.id });
    const moved = await tx.uploadJob.updateMany({
      where: { id: job.id, status: 'QUEUED', scheduledAt: job.scheduledAt },
      data: { scheduledAt: now, metadata: withMeta(job, { slotReason: 'now' }) },
    });
    if (!moved.count) throw new AutopostError(409, 'invalid_state', 'The video has already changed');
    return tx.uploadJob.findUniqueOrThrow({ where: { id: job.id } });
  });
}

export async function editVideo(job: UploadJob, patch: { title?: string; description?: string }): Promise<UploadJob> {
  if (job.status !== 'QUEUED' && job.status !== 'FAILED' && job.status !== 'CANCELLED') {
    throw new AutopostError(409, 'invalid_state', 'The video is already on YouTube');
  }
  const data: { title?: string; description?: string | null } = {};
  if (patch.title != null) data.title = checkTitle(patch.title, !socialTargets.includes(job.targetPlatform));
  if (patch.description != null) data.description = checkDescription(patch.description) || null;
  const where: Prisma.UploadJobWhereInput = { id: job.id, status: job.status };
  const social = socialTargets.includes(job.targetPlatform);
  let xGrowth: { title: string; description: string | null } | null = null;
  let xText: { title: string; description: string | null } | null = null;
  if (social) {
    const title = data.title ?? job.title;
    const description = data.description === undefined ? job.description : data.description;
    checkNetworkPost(job.targetPlatform, title, description);
    await checkChannelPost(job.userId, job.channelId, job.targetPlatform, title, description);
    // A link makes an X post cost 5 units instead of 1, so a waiting post that grows must still fit its month.
    if (job.targetPlatform === 'X' && job.status === 'QUEUED' && xPostUnits(title, description) > xPostUnits(job.title, job.description)) {
      xGrowth = { title, description };
    }
    // A waiting X post must not take the text of a post of another X account (failed and cancelled ones are checked when they return).
    if (job.targetPlatform === 'X' && job.status === 'QUEUED') xText = { title, description };
    // A concurrent partial edit must not combine two individually valid changes into an oversized caption.
    where.title = job.title;
    where.description = job.description;
  }
  const growth = xGrowth;
  const text = xText;
  // The X checks and the write share the owner's schedule lock, so two posts cannot both take the last room or the same text.
  const res = growth || text
    ? await db.$transaction(async tx => {
      await lockSchedule(tx, job.userId);
      if (text) await assertXTextUnique(job.userId, { id: job.id, channelId: job.channelId, ...text }, tx, new Date());
      if (growth) await assertXRoom(job.userId, { ...growth, scheduledAt: job.scheduledAt }, { client: tx, exceptId: job.id });
      return tx.uploadJob.updateMany({ where: { ...where, scheduledAt: job.scheduledAt }, data });
    })
    : await db.uploadJob.updateMany({ where, data });
  if (res.count === 0 && social) throw new AutopostError(409, 'invalid_state', 'The post has changed. Refresh it before editing.');
  if (res.count === 0) throw new AutopostError(409, 'invalid_state', 'The upload has already started');
  return db.uploadJob.findUniqueOrThrow({ where: { id: job.id } });
}

export async function suggestSlots(channelId: string, count: number, now = new Date()) {
  const s = await ensureSettings(channelId);
  return nextFreeSlots(await slotContext(s, now), now, Math.max(1, Math.min(10, count)));
}

/** After a reconnect, videos that failed because of the token get new slots. */
export async function afterReconnect(channelId: string, now = new Date()): Promise<void> {
  await db.$transaction(async tx => {
    const channel = await tx.channel.findUniqueOrThrow({ where: { id: channelId }, select: { userId: true } });
    await lockSchedule(tx, channel.userId);
    const settings = await tx.autopostChannel.update({ where: { channelId }, data: { connectionLostAt: null } });
    const failed = await tx.uploadJob.findMany({
      where: { channelId, consumerRef: AUTOPOST_REF, status: 'FAILED' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, errorMessage: true },
    });
    const auth = failed.filter(job => job.errorMessage && classifyError(job.errorMessage) === 'auth');
    if (!auth.length) return;
    const queued = await tx.uploadJob.updateManyAndReturn({
      where: {
        channelId, consumerRef: AUTOPOST_REF, status: 'FAILED',
        OR: auth.map(({ id, errorMessage }) => ({ id, errorMessage })),
      },
      data: { status: 'QUEUED', scheduledAt: null, errorMessage: null, retryCount: 0, completedAt: null, startedAt: null },
      select: { id: true, scheduledAt: true, metadata: true, createdAt: true },
    });
    // UPDATE RETURNING does not guarantee the original queue order.
    queued.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    await placeInOrder(settings, queued, now, tx);
  });
}

// ───────── YouTube daily limit ─────────

/** YouTube API quotas reset at midnight Pacific Time. */
export const QUOTA_TIMEZONE = 'America/Los_Angeles';
/** After this many deferrals the video is marked failed instead of moved again. */
export const MAX_QUOTA_DEFERRALS = 10;

/** The daily project or channel limit, as opposed to a short burst limit (429). */
export function isDailyQuotaError(message: string | null | undefined): boolean {
  return /quotaExceeded|dailyLimitExceeded|uploadLimitExceeded/i.test(message ?? '');
}

export function nextQuotaReset(now = new Date()): Date {
  return localDayStart(now, QUOTA_TIMEZONE, 1).start;
}

/**
 * The upload hit the YouTube daily limit: the video of the app moves to the
 * first free slot after the limit resets instead of failing, so «загрузится
 * сам» in the app stays true. Returns false when the job is not ours or was
 * deferred too many times (the caller then fails it as usual).
 */
export async function deferForQuota(job: UploadJob, error: string, now = new Date()): Promise<boolean> {
  if (job.consumerRef !== AUTOPOST_REF || job.retryCount >= MAX_QUOTA_DEFERRALS) return false;
  return db.$transaction(async tx => {
    await lockSchedule(tx, job.userId);
    const s = await ensureSettings(job.channelId, null, tx);
    const ctx = await slotContext(s, now, [job.id], tx);
    const earliestAfterQuota = new Date(Math.max(nextQuotaReset(now).getTime(), ctx.pausedUntil?.getTime() ?? 0));
    const [slot] = s.autopostEnabled ? nextFreeSlots({ ...ctx, pausedUntil: earliestAfterQuota }, now, 1) : [];
    const changed = await tx.uploadJob.updateMany({
      where: { id: job.id, status: 'UPLOADING', lockedBy: job.lockedBy, retryCount: job.retryCount, youtubeVideoId: null },
      data: {
        status: 'QUEUED',
        scheduledAt: slot ? slot.at : null,
        errorMessage: error.slice(0, 1000),
        retryCount: job.retryCount + 1,
        uploadProgress: 0,
        startedAt: null,
        completedAt: null,
        lockedBy: null,
        lockedAt: null,
        metadata: withMeta(job, { slotReason: 'quota_moved' }),
      },
    });
    return changed.count === 1;
  });
}

// ───────── errors ─────────

export type ErrorCode = 'quota' | 'auth' | 'file_missing' | 'duplicate' | 'network' | 'rejected' | 'unknown' | 'unknown_delivery' | 'social_quota' | 'social_network';

/** Maps a worker error message to a code the app explains to people. */
export function classifyError(message: string | null | undefined): ErrorCode {
  const m = message ?? '';
  if (!m) return 'unknown';
  if (/^unknown_delivery:/i.test(m)) return 'unknown_delivery';
  if (/Social API quota/i.test(m)) return 'social_quota';
  if (/Social API auth/i.test(m)) return 'auth';
  if (/Social API network/i.test(m)) return 'social_network';
  if (/quotaExceeded|uploadLimitExceeded|rateLimitExceeded|dailyLimitExceeded|HTTP 429/i.test(m)) return 'quota';
  if (/not connected|Token refresh failed|invalid_grant|HTTP 401|unauthorized|youtubeSignupRequired|forbidden.*channel/i.test(m)) return 'auth';
  if (/Source video fetch failed|media file is missing|ENOENT|has no body/i.test(m)) return 'file_missing';
  if (/duplicate/i.test(m)) return 'duplicate';
  if (/aborted|ECONNRESET|ETIMEDOUT|timeout|stalled|fetch failed|socket/i.test(m)) return 'network';
  if (/HTTP 400|HTTP 403|invalid|rejected/i.test(m)) return 'rejected';
  return 'unknown';
}
