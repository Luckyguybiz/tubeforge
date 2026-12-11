/**
 * Scheduled delivery of app posts to OK: new -> video.getUploadUrl -> publishing (file upload) -> processing
 * (video.update) -> published. A reserved or uploaded video stays visible to its owner only until video.update, so an
 * interrupted upload is removed and started over, and a lost video.update answer is simply repeated.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { db } from '@/server/db';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { okConfig } from './config';
import type { Delivery } from './delivery';
import { OkApiError, OkAuthError, refreshOkToken } from './ok-oauth';
import { OK_MAX_BYTES, OK_MIN_BYTES, OK_VIDEO_TYPES, okDeleteVideo, okPublishVideo, okReserveVideo, okTextProblem,
  okUploadUrlAllowed, okUploadVideo, okVideoUrl } from './ok-video';
import { openToken, sealToken } from './security';

export const OK_PROVIDER = 'autopost_ok';
/** Renew a day ahead: OK extends a long token on use, so a regular channel rarely needs it. */
const RENEW_BEFORE = 24 * 3600;

export interface OkJob { userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null };

/**
 * The channel's tokens, renewed under a row lock when they are about to expire or when `rejected` (the sealed access
 * token OK just refused) is still the stored one.
 */
export async function okAccess(userId: string, channelId: string, rejected?: string) {
  const config = okConfig(userId);
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId, provider: OK_PROVIDER, providerAccountId: channelId, session_state: config.clientId };
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true } as const;
  const context = `${userId}:ok:${channelId}`;
  const usable = (r: Row | null): r is Row & { access_token: string; refresh_token: string } => !!r?.access_token && !!r.refresh_token;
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
        token = await refreshOkToken(config, openToken(locked.refresh_token, context + ':refresh'));
      } catch (error) {
        // An expired or withdrawn refresh token needs the person to connect again.
        if (error instanceof OkAuthError && (error.status === 400 || error.status === 401
          || ['invalid_grant', 'invalid_token', 'invalid_request', 'access_denied', 'invalid_client', 'unauthorized_client'].includes(error.error ?? ''))) {
          throw new SocialApiError('auth');
        }
        throw new SocialApiError('network', true);
      }
      const data = {
        access_token: sealToken(token.accessToken, context + ':access'),
        refresh_token: sealToken(token.refreshToken, context + ':refresh'),
        expires_at: token.expiresAt,
      };
      await tx.account.update({ where: { id: locked.id }, data });
      return { ...locked, ...data };
    }, { timeout: 30_000, maxWait: 10_000 });
  }
  return {
    config, token: openToken(current.access_token!, context + ':access'), sealed: current.access_token!,
    /** The channel may have been disconnected or the client changed while the step ran; never upload then. */
    async assertCurrent() {
      if (!okConfig(userId) || !await db.account.findFirst({ where: { ...owner, id: current.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/**
 * Maps an OK answer (apiok.ru/dev/errors). 102 and 103: the session expired or is unknown; 10 and 200: the grant lacks
 * a right; 8 and 11: too many calls; 7, 22, 401 to 403 and 514: the person has to act in OK (blocked action,
 * activation, sign-in check, verification); 454: OK's filter refused the text; 101, 104 and 210: our application key,
 * signature or application itself is refused. Errors of video.getUploadUrl never published anything.
 */
export function okError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof OkApiError && error.code !== null) {
    const code = error.code;
    // 453 SESSION_REQUIRED: the call came without a live session, the same as an expired one.
    if (code === 102 || code === 103 || code === 453) return new SocialApiError('auth');
    if (code === 10 || code === 200) return new SocialApiError('auth', false, false, 'ok_scope_missing');
    // 9 IP_BLOCKED: OK stopped calls from our server for a while; like FLOOD_BLOCKED (8), it passes later.
    if (code === 8 || code === 9 || code === 11) return new SocialApiError('quota', true, false, 'ok_rate_limit');
    // 511 IDS_BLOCKED: the profile is blocked at OK; only the person can sort it out there.
    if (code === 7 || code === 22 || code === 401 || code === 402 || code === 403 || code === 511 || code === 514) {
      return new SocialApiError('rejected', false, false, 'ok_user_action');
    }
    if (code === 454) return new SocialApiError('rejected', false, false, 'ok_text_refused');
    if (code === 101 || code === 104 || code === 210) return new SocialApiError('rejected', false, false, 'ok_app_refused');
    if (code === 1 || code === 2 || code === 9999) return new SocialApiError('network', true);
    return new SocialApiError('rejected', false, false, `ok_${code}`);
  }
  return new SocialApiError('network', true);
}

/** The file upload: a 4xx means the file was not stored; anything else may have been. */
export function okUploadError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof OkApiError && error.code === null && error.status === 413) return new SocialApiError('rejected', false, false, 'ok_too_large');
  // OK's upload guide asks to repeat after 416; the reserved video is removed and the upload starts over.
  if (error instanceof OkApiError && error.code === null && error.status === 416) return new SocialApiError('network', true);
  if (error instanceof OkApiError && error.code === null && error.status >= 400 && error.status < 500) {
    return new SocialApiError('rejected', false, false, `ok_upload_${error.status}`);
  }
  return new SocialApiError('network', true);
}

async function localVideo(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const type = OK_VIDEO_TYPES[ext] ?? 'video/mp4';
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  if (size < OK_MIN_BYTES) throw new SocialApiError('rejected', false, false, 'ok_too_small');
  if (size > OK_MAX_BYTES) throw new SocialApiError('rejected', false, false, 'ok_too_large');
  return { filename: 'video.' + (OK_VIDEO_TYPES[ext] ? ext : 'mp4'), size, blob: await openAsBlob(path, { type }) };
}

/** Calls `step` with a fresh token; a token refused before its expiry is renewed once. */
async function withAccess<T>(job: OkJob, access: Awaited<ReturnType<typeof okAccess>>,
  step: (a: Awaited<ReturnType<typeof okAccess>>) => Promise<T>): Promise<{ value: T; access: Awaited<ReturnType<typeof okAccess>> }> {
  for (let attempt = 0; ; attempt++) {
    try {
      return { value: await step(access), access };
    } catch (error) {
      const known = okError(error);
      if (attempt === 0 && known.code === 'auth' && !known.providerCode && error instanceof OkApiError) {
        access = await okAccess(job.userId, job.channelId, access.sealed);
        continue;
      }
      throw known;
    }
  }
}

export async function advanceOkDelivery(state: Delivery, job: OkJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  if (okTextProblem(job.title, job.description)) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  const owner = job.channelId.startsWith('ok:') ? job.channelId.slice(3) : '';
  if (!/^[1-9]\d{0,19}$/.test(owner)) throw new SocialApiError('rejected', false, false, 'invalid_channel');
  let access = await okAccess(job.userId, job.channelId);
  const text = { title: job.title.trim(), description: job.description?.trim() || null };

  // The file is stored: only video.update is left, and repeating it is safe.
  if (state.stage === 'processing' && state.remoteId) {
    await access.assertCurrent();
    await withAccess(job, access, a => okPublishVideo(a.config, a.token, { videoId: state.remoteId!, ...text }));
    return persist({ stage: 'published', externalUrl: okVideoUrl(state.remoteId) });
  }
  // An upload that stopped without an answer left at most a private video: it is removed and the post starts over.
  if (state.stage !== 'new') {
    if (state.remoteId) await okDeleteVideo(access.config, access.token, state.remoteId).catch(() => undefined);
    await persist({ stage: 'new', remoteId: null });
  }

  const file = await localVideo(job.videoUrl);
  const reserved = await withAccess(job, access, a => okReserveVideo(a.config, a.token, { fileName: file.filename, fileSize: file.size }));
  access = reserved.access;
  const videoId = reserved.value.videoId;
  if (!okUploadUrlAllowed(reserved.value.uploadUrl)) {
    await okDeleteVideo(access.config, access.token, videoId).catch(() => undefined);
    throw new SocialApiError('rejected', false, false, 'ok_upload_host');
  }

  await access.assertCurrent();
  await persist({ stage: 'publishing', startedAt: new Date().toISOString(), remoteId: videoId });
  try {
    await okUploadVideo(reserved.value.uploadUrl, file.blob, file.filename);
  } catch (error) {
    // Nothing is public before video.update, so any failed upload is removed and may start over.
    const known = okUploadError(error);
    await persist({ stage: 'new', remoteId: null });
    await okDeleteVideo(access.config, access.token, videoId).catch(() => undefined);
    throw known;
  }
  await persist({ stage: 'processing' });
  await access.assertCurrent();
  await withAccess(job, access, a => okPublishVideo(a.config, a.token, { videoId, ...text }));
  return persist({ stage: 'published', externalUrl: okVideoUrl(videoId) });
}
