/**
 * Scheduled delivery of app posts to X:
 * new -> upload (initialize, append, finalize) -> processing (status, no sooner than check_after_secs) ->
 * publishing (POST /2/tweets, saved before it is sent) -> published.
 * Upload and status requests publish nothing, so a failure there may start over. A refused post goes back to
 * processing with its uploaded media; a post whose answer was lost is reported and never sent again.
 * Every billable request is counted and logged per step and per delivery, because the app pays X per request.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { xConfig } from './config';
import type { Delivery } from './delivery';
import { openToken, sealToken } from './security';
import { refreshXToken, revokeXToken, XOAuthError } from './x-oauth';
import { newMeter, XApiError, xCreatePost, xHasLink, xMediaStatus, xPostText, xPostUrl, xTextProblem, xUploadVideo,
  X_VIDEO_BYTES, X_VIDEO_TYPES, type XMeter, type XSession } from './x-post';

export const X_PROVIDER = 'autopost_x';
/** Access tokens last 2 hours; renew early enough for a long upload to finish on the same token. */
const RENEW_BEFORE = 30 * 60;
/** Leave this much of the media lifetime for the post itself. */
const MEDIA_MARGIN_MS = 10 * 60_000;
const log = createLogger('autopost-x');

export interface XJob { id?: string; userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; scope: string | null };

/** A refusal that names when X allows the next request (x-rate-limit-reset). The worker waits at least until then. */
export class XRetryLater extends SocialApiError {
  constructor(readonly retryAt: number) {
    super('quota', true, false, 'x_rate_limit');
  }
}

/**
 * The channel's tokens, renewed under a row lock when they are about to expire, or when `rejected` (the sealed access
 * token X just refused with 401) is still the stored one. Refresh tokens are single use, hence the lock.
 */
export async function xAccess(userId: string, channelId: string, rejected?: string) {
  const config = xConfig(userId);
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId, provider: X_PROVIDER, providerAccountId: channelId, session_state: config.clientId };
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true } as const;
  const context = `${userId}:x:${channelId}`;
  const usable = (r: Row | null): r is Row & { access_token: string; refresh_token: string } => {
    const scope = r?.scope?.split(/[ ,]+/) ?? [];
    return !!r?.access_token && !!r.refresh_token && scope.includes('tweet.write') && scope.includes('media.write');
  };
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
        token = await refreshXToken(config, openToken(locked.refresh_token, context + ':refresh'));
      } catch (error) {
        // A refused refresh token (expired, revoked or already used) needs the person to connect again.
        if (error instanceof XOAuthError && (error.status === 400 || error.status === 401)) throw new SocialApiError('auth');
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
      if (!xConfig(userId) || !await db.account.findFirst({ where: { ...owner, id: current.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/**
 * Maps an X answer for one phase. `create` is the post itself: only a definite refusal (an HTTP 4xx) proves nothing
 * was published; a 5xx, a lost or unreadable answer may hide a published post.
 * - 401 after the one renewal: the person reconnects.
 * - x_credits_exhausted: the app account has no credits or is not on a paid package. The channel stays connected.
 * - 429: retry after x-rate-limit-reset. 403 duplicate content: x_duplicate. 403 video too long: x_video_too_long.
 */
export function xError(error: unknown, phase: 'upload' | 'status' | 'create'): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof XApiError && error.status >= 400) {
    const { status, refusal } = error;
    if (refusal === 'credits') return new SocialApiError('quota', false, false, 'x_credits_exhausted');
    if (status === 401) return new SocialApiError('auth');
    if (refusal === 'rate_limit' || status === 429) return new XRetryLater(error.retryAt ?? Date.now() + 15 * 60_000);
    if (refusal === 'duplicate') return new SocialApiError('rejected', false, false, 'x_duplicate');
    if (refusal === 'video_too_long') return new SocialApiError('rejected', false, false, 'x_video_too_long');
    if (status < 500) return new SocialApiError('rejected', false, false, `x_${status}`);
  }
  if (phase === 'create') return new SocialApiError('network', false, true, 'unknown_delivery');
  return new SocialApiError('network', true);
}

async function localVideo(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const type = X_VIDEO_TYPES[ext] ?? 'video/mp4';
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  if (size > X_VIDEO_BYTES) throw new SocialApiError('rejected', false, false, 'x_too_large');
  return { type, blob: await openAsBlob(path, { type }) };
}

const sum = (a: XMeter | undefined, b: XMeter): XMeter =>
  ({ media: (a?.media ?? 0) + b.media, create: (a?.create ?? 0) + b.create, read: (a?.read ?? 0) + b.read });

export async function advanceXDelivery(state: Delivery, job: XJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const meter = newMeter();
  const before = state.xCalls;
  // Every saved step carries the running count of billable requests of this delivery.
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch, xCalls: sum(before, meter) }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The post was sent and its answer lost: the owner checks the profile before retrying.
  if (state.stage === 'publishing' || state.stage === 'initializing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const text = xPostText(job.title, job.description);
  if (xTextProblem(job.title, job.description)) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  if (!/^x:[1-9][0-9]{0,18}$/.test(job.channelId)) throw new SocialApiError('rejected', false, false, 'invalid_channel');
  const startStage = state.stage;
  let phase: 'upload' | 'status' | 'create' = 'upload';
  try {
    const access = await xAccess(job.userId, job.channelId);
    let sealed = access.sealed;
    const session: XSession = {
      token: access.token, meter,
      // One renewal per step when X refuses a token before its expiry; a second 401 asks for a reconnect.
      renew: async () => {
        const renewed = await xAccess(job.userId, job.channelId, sealed);
        sealed = renewed.sealed;
        return renewed.token;
      },
    };
    // The media id lives for expires_after_secs; an expired one is uploaded again.
    if (state.stage === 'processing' && (!state.providerId || Date.parse(state.mediaExpiresAt ?? '') - MEDIA_MARGIN_MS < Date.now())) {
      await persist({ stage: 'new', providerId: undefined, mediaExpiresAt: undefined, mediaReady: undefined, nextCheckAt: undefined });
    }
    if (state.stage === 'new') {
      const file = await localVideo(job.videoUrl);
      const upload = await xUploadVideo(session, file.blob, file.type);
      const ready = !upload.processing || upload.processing.state === 'succeeded';
      if (upload.processing?.state === 'failed') throw new SocialApiError('rejected', false, false, 'x_media_failed');
      await persist({ stage: 'processing', startedAt: state.startedAt ?? new Date().toISOString(), providerId: upload.mediaId,
        mediaExpiresAt: new Date(upload.expiresAt).toISOString(), mediaReady: ready,
        nextCheckAt: ready ? undefined : new Date(Date.now() + upload.processing!.checkAfterSecs * 1000).toISOString() });
      if (!ready) return state;
    }
    if (!state.mediaReady) {
      phase = 'status';
      const status = await xMediaStatus(session, state.providerId!);
      if (status.state === 'failed') {
        // X could not process the file: nothing was posted, and a retry uploads it again.
        await persist({ stage: 'new', providerId: undefined, mediaExpiresAt: undefined, mediaReady: undefined, nextCheckAt: undefined });
        throw new SocialApiError('rejected', false, false, 'x_media_failed');
      }
      if (status.state !== 'succeeded') {
        return await persist({ nextCheckAt: new Date(Date.now() + status.checkAfterSecs * 1000).toISOString() });
      }
      await persist({ mediaReady: true, nextCheckAt: undefined });
    }

    await access.assertCurrent();
    await persist({ stage: 'publishing', nextCheckAt: undefined });
    phase = 'create';
    let postId: string;
    try {
      postId = await xCreatePost(session, text, state.providerId!);
    } catch (error) {
      const known = xError(error, 'create');
      if (known.uncertain) throw known;
      // A definite refusal: nothing was posted. The uploaded media stays for the next attempt.
      await persist({ stage: 'processing', mediaReady: true });
      throw known;
    }
    const channel = await db.channel.findUnique({ where: { id: job.channelId }, select: { title: true } }).catch(() => null);
    return await persist({ stage: 'published', remoteId: postId, externalUrl: xPostUrl(channel?.title, postId) });
  } catch (error) {
    throw xError(error, phase);
  } finally {
    // Spend audit: requests sent in this step and in the whole delivery. A post with a link is billed higher.
    const total = sum(before, meter);
    if (meter.media || meter.create || meter.read) {
      log.info('X billable requests', { jobId: job.id, channelId: job.channelId, from: startStage, to: state.stage,
        media: meter.media, create: meter.create, deliveryMedia: total.media, deliveryCreate: total.create,
        withLink: meter.create > 0 && xHasLink(text) });
    }
  }
}

/** Disconnect: the grant serves this one X account, so its tokens are revoked at X too. */
export async function revokeXGrant(userId: string, channelId: string, account: { access_token: string | null; refresh_token: string | null }) {
  const config = xConfig(userId);
  if (!config) return false;
  const context = `${userId}:x:${channelId}`;
  let revoked = false;
  for (const [sealed, kind] of [[account.refresh_token, 'refresh'], [account.access_token, 'access']] as const) {
    if (!sealed) continue;
    try { revoked = (await revokeXToken(config, openToken(sealed, `${context}:${kind}`))) || revoked; } catch { /* best effort */ }
  }
  return revoked;
}
