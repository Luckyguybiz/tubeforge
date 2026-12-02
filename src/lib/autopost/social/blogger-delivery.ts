/**
 * Scheduled delivery of app posts to Blogger: new -> publishing (one request) -> published.
 * Blogger cannot host the video, so the post shows it from where it is already public: the YouTube player of the same
 * file when the owner published it there, otherwise a link to its post on another network. Without either it carries
 * the frame of the video. Our own video link is never used: the file is deleted once every network has it.
 * The step is saved before the request. A definite refusal starts over; a lost answer is reported, never resent.
 */
import { stat } from 'node:fs/promises';
import type { Prisma, UploadJob } from '@prisma/client';
import { db } from '@/server/db';
import { localPathFromUrl } from '../media';
import { AUTOPOST_REF } from '../service';
import { SocialApiError } from './api';
import { bloggerConfig } from './config';
import type { Delivery } from './delivery';
import { openToken, sealToken } from './security';
import { videoAspect } from './bluesky-video';
import { BLOGGER_BLOG_ID, BLOGGER_SCOPE, BloggerApiError, refreshBloggerToken, revokeBloggerToken } from './blogger-oauth';
import { bloggerPostBody, createBloggerPost, type BloggerVideo } from './blogger-post';

export const BLOGGER_PROVIDER = 'autopost_blogger';
/** Google access tokens last an hour; one request needs only a few seconds of it. */
const RENEW_BEFORE = 5 * 60;
/** The same file posted elsewhere at about the same time is waited for, so the blog can show its player or link. */
const COMPANION_WAIT_MS = 2 * 3600_000;
const COMPANION_CHECK_MS = 5 * 60_000;
const COMPANION_SOON_MS = 10 * 60_000;
const COMPANION_LOOKBACK_MS = 30 * 86_400_000;

export type BloggerJob = Pick<UploadJob, 'id' | 'userId' | 'channelId' | 'videoUrl' | 'thumbnailUrl' | 'title' | 'description'
  | 'tags' | 'metadata' | 'createdAt'>;

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; scope: string | null };

/**
 * The channel's tokens, renewed under a row lock when they are about to expire, or when `rejected` (the sealed access
 * token Blogger just refused with 401) is still the stored one.
 */
export async function bloggerAccess(userId: string, channelId: string, rejected?: string) {
  const config = bloggerConfig(userId);
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId, provider: BLOGGER_PROVIDER, providerAccountId: channelId, session_state: config.clientId };
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true } as const;
  const context = `${userId}:blogger:${channelId}`;
  const usable = (r: Row | null): r is Row & { access_token: string; refresh_token: string } =>
    !!r?.access_token && !!r.refresh_token && !!r.scope?.split(/[ ,]+/).includes(BLOGGER_SCOPE);
  const due = (r: Row) => (r.expires_at ?? 0) - Math.floor(Date.now() / 1000) < RENEW_BEFORE || (!!rejected && r.access_token === rejected);
  const row: Row | null = await db.account.findFirst({ where: owner, select });
  if (!usable(row)) throw new SocialApiError('auth');
  let current: Row = row;
  if (due(row)) {
    current = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${row.id} FOR UPDATE`;
      const locked: Row | null = await tx.account.findFirst({ where: { ...owner, id: row.id }, select });
      if (!usable(locked)) throw new SocialApiError('auth');
      if (!due(locked)) return locked;
      let token;
      try {
        token = await refreshBloggerToken(config, openToken(locked.refresh_token, context + ':refresh'));
      } catch (error) {
        // 400 invalid_grant or 401: the grant was revoked or expired, so the person has to connect again.
        if (error instanceof BloggerApiError && (error.status === 400 || error.status === 401)) throw new SocialApiError('auth');
        if (error instanceof SocialApiError && error.code === 'auth') throw new SocialApiError('auth');
        throw new SocialApiError('network', true);
      }
      const data = {
        access_token: sealToken(token.accessToken, context + ':access'),
        ...(token.refreshToken ? { refresh_token: sealToken(token.refreshToken, context + ':refresh') } : {}),
        expires_at: token.expiresAt, scope: token.scope,
      };
      await tx.account.update({ where: { id: locked.id }, data });
      return { ...locked, ...data };
    }, { timeout: 30_000, maxWait: 10_000 });
  }
  return {
    token: openToken(current.access_token!, context + ':access'), sealed: current.access_token!,
    /** The channel may have been disconnected or the client changed while the step ran; never post then. */
    async assertCurrent() {
      if (!bloggerConfig(userId) || !await db.account.findFirst({ where: { ...owner, id: current.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/**
 * Maps a Blogger answer (Google errors carry a reason identifier). A definite 4xx means nothing was posted; a 5xx or a
 * lost answer may have created the post, so it is reported instead of being sent again.
 */
export function bloggerError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof BloggerApiError) {
    const { status, reason } = error;
    if (status === 401) return new SocialApiError('auth');
    if (status === 429 || (status === 403 && (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded'))) {
      return new SocialApiError('quota', true, false, 'blogger_rate_limit');
    }
    if (status === 403 && (reason === 'dailyLimitExceeded' || reason === 'quotaExceeded')) {
      return new SocialApiError('rejected', false, false, 'blogger_daily_limit');
    }
    // The grant no longer covers Blogger: only a new consent helps.
    if (status === 403 && (reason === 'insufficientPermissions' || reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT')) return new SocialApiError('auth');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `blogger_${status}${reason ? '_' + reason : ''}`);
  }
  return new SocialApiError('network', false, true, 'unknown_delivery');
}

/** Where the same video is public: a YouTube video id or the address of a published post. */
export type BloggerSource = { kind: 'youtube'; videoId: string } | { kind: 'link'; url: string };

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Size and container of the uploaded file: identical bytes mark the same video uploaded for another network. */
function fileOf(metadata: Prisma.JsonValue | null) {
  const meta = isRecord(metadata) && isRecord(metadata.autopost) ? metadata.autopost : {};
  return typeof meta.size === 'number' && meta.size > 0 && typeof meta.ext === 'string' ? { size: meta.size, ext: meta.ext } : null;
}

/**
 * Where the same file is public already: a YouTube video (public or unlisted) first, then the published post of another
 * network. `pending` tells that a post of the same file is due now and may still give one.
 */
export async function bloggerCompanion(job: BloggerJob, now = new Date()): Promise<{ video: BloggerSource | null; pending: boolean }> {
  const file = fileOf(job.metadata);
  if (!file) return { video: null, pending: false };
  const rows = await db.uploadJob.findMany({
    where: {
      userId: job.userId, consumerRef: AUTOPOST_REF, id: { not: job.id }, targetPlatform: { not: 'BLOGGER' },
      createdAt: { gte: new Date(job.createdAt.getTime() - COMPANION_LOOKBACK_MS) },
      AND: [{ metadata: { path: ['autopost', 'size'], equals: file.size } }, { metadata: { path: ['autopost', 'ext'], equals: file.ext } }],
    },
    select: { status: true, targetPlatform: true, youtubeVideoId: true, privacyStatus: true, metadata: true, scheduledAt: true },
    orderBy: [{ completedAt: 'asc' }, { createdAt: 'asc' }], take: 20,
  });
  const done = rows.filter(r => r.status === 'COMPLETED');
  const youtube = done.find(r => r.targetPlatform === 'YOUTUBE' && !!r.youtubeVideoId && /^[A-Za-z0-9_-]{11}$/.test(r.youtubeVideoId)
    && (r.privacyStatus === 'public' || r.privacyStatus === 'unlisted'));
  if (youtube) return { video: { kind: 'youtube', videoId: youtube.youtubeVideoId! }, pending: false };
  for (const r of done) {
    const social = isRecord(r.metadata) ? r.metadata.social : null;
    const url = isRecord(social) && social.stage === 'published' ? social.externalUrl : null;
    if (typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(url)) return { video: { kind: 'link', url }, pending: false };
  }
  const pending = rows.some(r => r.status === 'UPLOADING'
    || (r.status === 'QUEUED' && !!r.scheduledAt && r.scheduledAt.getTime() <= now.getTime() + COMPANION_SOON_MS));
  return { video: null, pending };
}

async function portrait(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  if (!path) return false;
  try { await stat(path); } catch { return false; }
  const size = await videoAspect(path).catch(() => null);
  return !!size && size.height > size.width;
}

export async function advanceBloggerDelivery(state: Delivery, job: BloggerJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The create request was sent and its answer lost: the owner checks the blog before retrying.
  if (state.stage !== 'new') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const blogId = job.channelId.startsWith('blogger:') ? job.channelId.slice('blogger:'.length) : '';
  if (!BLOGGER_BLOG_ID.test(blogId)) throw new SocialApiError('rejected', false, false, 'invalid_blog');
  let access = await bloggerAccess(job.userId, job.channelId);

  const now = new Date();
  const companion = await bloggerCompanion(job, now);
  const waitingSince = state.waitingSince ? Date.parse(state.waitingSince) : now.getTime();
  if (!companion.video && companion.pending && now.getTime() - waitingSince < COMPANION_WAIT_MS) {
    // Comes back in a few minutes; after two hours it posts with the frame instead.
    return persist({ waitingSince: new Date(waitingSince).toISOString(), nextCheckAt: new Date(now.getTime() + COMPANION_CHECK_MS).toISOString() });
  }
  const video: BloggerVideo | null = companion.video?.kind === 'youtube'
    ? { kind: 'youtube', videoId: companion.video.videoId, portrait: await portrait(job.videoUrl) }
    : companion.video?.kind === 'link' ? { kind: 'link', url: companion.video.url } : null;
  const body = bloggerPostBody({ title: job.title, description: job.description, tags: job.tags ?? [], video, thumbnailUrl: job.thumbnailUrl });

  await access.assertCurrent();
  await persist({ stage: 'publishing', startedAt: new Date().toISOString(), nextCheckAt: undefined });
  for (let attempt = 0; ; attempt++) {
    try {
      const post = await createBloggerPost(access.token, blogId, body);
      return persist({ stage: 'published', remoteId: post.id, externalUrl: post.url });
    } catch (error) {
      const known = bloggerError(error);
      if (known.uncertain) throw known;
      // A definite answer: nothing was posted, so the step may start over.
      await persist({ stage: 'new' });
      // An access token refused before its expiry is renewed once; a second refusal needs the person to reconnect.
      if (attempt === 0 && known.code === 'auth' && error instanceof BloggerApiError && error.status === 401) {
        access = await bloggerAccess(job.userId, job.channelId, access.sealed);
        await access.assertCurrent();
        await persist({ stage: 'publishing' });
        continue;
      }
      throw known;
    }
  }
}

/**
 * One consent covers every blog of the Google account, so the blogs share one grant. It is revoked at Google only when
 * the last blog connected with it goes; until then only this channel's tokens are removed.
 */
export async function revokeBloggerGrant(userId: string, channelId: string, account: { refresh_token: string | null }): Promise<boolean> {
  if (!account.refresh_token) return false;
  let token: string;
  try { token = openToken(account.refresh_token, `${userId}:blogger:${channelId}:refresh`); } catch { return false; }
  const others = await db.account.findMany({
    where: { userId, provider: BLOGGER_PROVIDER, providerAccountId: { not: channelId } },
    select: { providerAccountId: true, refresh_token: true },
  });
  const shared = others.some(other => {
    if (!other.refresh_token) return false;
    try { return openToken(other.refresh_token, `${userId}:blogger:${other.providerAccountId}:refresh`) === token; }
    catch { return false; }
  });
  return shared ? false : revokeBloggerToken(token);
}
