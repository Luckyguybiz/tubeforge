/**
 * Scheduled delivery of app posts to Tumblr: new -> publishing (one multipart request) -> published.
 * The step is saved before the request. A definite refusal starts over; a lost answer is reported, never resent.
 * Tumblr transcodes the video after answering with the post id, so the post counts as published at that point.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { db } from '@/server/db';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { tumblrTextProblem } from './caption';
import { tumblrConfig } from './config';
import type { Delivery } from './delivery';
import { openToken, sealToken } from './security';
import { videoAspect } from './bluesky-video';
import { refreshTumblrToken, TumblrApiError } from './tumblr-oauth';
import { createTumblrVideoPost, TUMBLR_VIDEO_BYTES, TUMBLR_VIDEO_TYPES, tumblrPostBody, tumblrPostUrl } from './tumblr-post';

export const TUMBLR_PROVIDER = 'autopost_tumblr';
/** Access tokens last about 42 minutes; renew early enough for a large upload to finish on the same token. */
const RENEW_BEFORE = 15 * 60;

export interface TumblrJob {
  userId: string; channelId: string; videoUrl: string; title: string; description: string | null; tags?: string[];
}

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; scope: string | null };

/**
 * The channel's tokens, renewed under a row lock when they are about to expire, or when `rejected` (the sealed access
 * token Tumblr just refused with 401) is still the stored one. Refresh tokens are single use, hence the lock.
 */
export async function tumblrAccess(userId: string, channelId: string, rejected?: string) {
  const config = tumblrConfig(userId);
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId, provider: TUMBLR_PROVIDER, providerAccountId: channelId, session_state: config.clientId };
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true } as const;
  const context = `${userId}:tumblr:${channelId}`;
  const usable = (r: Row | null): r is Row & { access_token: string; refresh_token: string } =>
    !!r?.access_token && !!r.refresh_token && !!r.scope?.split(/[ ,]+/).includes('write');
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
        token = await refreshTumblrToken(config, openToken(locked.refresh_token, context + ':refresh'));
      } catch (error) {
        // 400 or 401: the refresh token was refused (expired or revoked), so the person has to connect again.
        if (error instanceof TumblrApiError && (error.status === 400 || error.status === 401)) throw new SocialApiError('auth');
        if (error instanceof SocialApiError && error.code === 'auth') throw new SocialApiError('auth');
        throw new SocialApiError('network', true);
      }
      const data = {
        access_token: sealToken(token.accessToken, context + ':access'),
        refresh_token: sealToken(token.refreshToken, context + ':refresh'),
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
      if (!tumblrConfig(userId) || !await db.account.findFirst({ where: { ...owner, id: current.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/**
 * Maps a Tumblr answer. Subcodes from the NPF create route: 403.8004 and 403.8011 (no uploads left today),
 * 403.8023 (daily posting limit), 403.8010 (another video is still transcoding).
 * A definite answer means nothing was posted; anything else may have gone through.
 */
export function tumblrError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof TumblrApiError) {
    const { status, subcode } = error;
    if (status === 401) return new SocialApiError('auth');
    if (status === 429) return new SocialApiError('quota', true, false, 'tumblr_rate_limit');
    if (status === 403 && (subcode === 8004 || subcode === 8011 || subcode === 8023)) {
      return new SocialApiError('rejected', false, false, 'tumblr_daily_limit');
    }
    if (status === 403 && subcode === 8010) return new SocialApiError('quota', true, false, 'tumblr_video_busy');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `tumblr_${status}${subcode ? '_' + subcode : ''}`);
    // 503: posting is switched off; 500.8006 and 500.8009: the upload failed. None of them created a post.
    if (status === 503 || (status === 500 && (subcode === 8006 || subcode === 8009))) return new SocialApiError('network', true);
  }
  return new SocialApiError('network', false, true, 'unknown_delivery');
}

async function localVideo(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const type = TUMBLR_VIDEO_TYPES[ext] ?? 'video/mp4';
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  if (size > TUMBLR_VIDEO_BYTES) throw new SocialApiError('rejected', false, false, 'tumblr_too_large');
  return { path, type, filename: 'video.' + (TUMBLR_VIDEO_TYPES[ext] ? ext : 'mp4'), blob: await openAsBlob(path, { type }) };
}

export async function advanceTumblrDelivery(state: Delivery, job: TumblrJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The create request was sent and its answer lost: the owner checks the blog before retrying.
  if (state.stage !== 'new') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (tumblrTextProblem(job.title, job.description)) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  const blog = job.channelId.startsWith('tumblr:') ? job.channelId.slice('tumblr:'.length) : '';
  if (!/^t:[A-Za-z0-9_-]{8,64}$/.test(blog)) throw new SocialApiError('rejected', false, false, 'invalid_blog');
  const file = await localVideo(job.videoUrl);
  let access = await tumblrAccess(job.userId, job.channelId);
  const body = tumblrPostBody({ title: job.title, description: job.description, tags: job.tags ?? [],
    mimeType: file.type, size: await videoAspect(file.path) });
  const channel = await db.channel.findUnique({ where: { id: job.channelId }, select: { title: true } });

  await access.assertCurrent();
  await persist({ stage: 'publishing', startedAt: new Date().toISOString() });
  for (let attempt = 0; ; attempt++) {
    try {
      const postId = await createTumblrVideoPost(access.token, blog, body, file.blob, file.filename);
      return persist({ stage: 'published', remoteId: postId, externalUrl: tumblrPostUrl(channel?.title, postId) });
    } catch (error) {
      const known = tumblrError(error);
      if (known.uncertain) throw known;
      // A definite answer: nothing was posted, so the step may start over.
      await persist({ stage: 'new' });
      // An access token refused before its expiry is renewed once; a second refusal needs the person to reconnect.
      if (attempt === 0 && known.code === 'auth' && error instanceof TumblrApiError) {
        access = await tumblrAccess(job.userId, job.channelId, access.sealed);
        await access.assertCurrent();
        await persist({ stage: 'publishing' });
        continue;
      }
      throw known;
    }
  }
}
