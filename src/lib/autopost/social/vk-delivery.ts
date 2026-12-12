/**
 * Scheduled delivery of app posts to VK: new -> video.save -> publishing (file upload) -> published.
 * video.save only creates an empty, unpublished entry, so it may be repeated. The step is saved before the file is
 * sent; a definite refusal starts over, a lost answer is reported and never resent.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { db } from '@/server/db';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { postHeadline } from './caption';
import { vkConfig } from './config';
import type { Delivery } from './delivery';
import { openToken, sealToken } from './security';
import { refreshVkToken, revokeVkToken, VkIdError } from './vk-oauth';
import { VK_TITLE_LIMIT, VK_VIDEO_TYPES, VkApiError, vkDeleteVideo, vkSaveVideo, vkTextProblem, vkUploadUrlAllowed, vkUploadVideo,
  vkVideoUrl } from './vk-video';

export const VK_PROVIDER = 'autopost_vk';
/** Access tokens last one hour; renew early enough for a large upload to start on a fresh token. */
const RENEW_BEFORE = 15 * 60;

export interface VkJob { userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; id_token: string | null };

/**
 * The channel's tokens, renewed under a row lock when they are about to expire or when `rejected` (the sealed access
 * token VK just refused) is still the stored one. A refresh invalidates the previous pair, hence the lock.
 * The device_id from the sign-in is sealed in id_token: VK ID needs it for every renewal.
 */
export async function vkAccess(userId: string, channelId: string, rejected?: string) {
  const config = vkConfig(userId);
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId, provider: VK_PROVIDER, providerAccountId: channelId, session_state: config.clientId };
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true, id_token: true } as const;
  const context = `${userId}:vk:${channelId}`;
  const usable = (r: Row | null): r is Row & { access_token: string; refresh_token: string; id_token: string } =>
    !!r?.access_token && !!r.refresh_token && !!r.id_token;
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
        token = await refreshVkToken(config, openToken(locked.refresh_token, context + ':refresh'),
          openToken(locked.id_token, context + ':device'));
      } catch (error) {
        // A refused refresh token (expired, revoked or already used) needs the person to connect again.
        if (error instanceof VkIdError && (error.status === 400 || error.status === 401
          || ['invalid_grant', 'invalid_token', 'invalid_request', 'access_denied', 'invalid_client'].includes(error.error ?? ''))) {
          throw new SocialApiError('auth');
        }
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
    /** The channel may have been disconnected or the client changed while the step ran; never upload then. */
    async assertCurrent() {
      if (!vkConfig(userId) || !await db.account.findFirst({ where: { ...owner, id: current.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/**
 * Maps a VK answer (https://dev.vk.com/ru/reference/errors). 5: the token was refused; 6, 9 and 29: too many
 * requests or the daily limit of the method; 7, 15 and 204: the grant lacks video access; 14, 17, 24 and 704: the
 * person has to act in VK (captcha, validation, confirmation, two-factor); 13000: strikes block uploads.
 * Errors of video.save never published anything.
 */
export function vkError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof VkApiError && error.code !== null) {
    const code = error.code;
    if (code === 5) return new SocialApiError('auth');
    // 807: the daily video upload limit of the app (5000 per day for video.save); the next day it passes.
    if (code === 6 || code === 9 || code === 29 || code === 807) return new SocialApiError('quota', true, false, 'vk_rate_limit');
    if (code === 7 || code === 15 || code === 204) return new SocialApiError('auth', false, false, 'vk_scope_missing');
    if (code === 14 || code === 17 || code === 24 || code === 704) return new SocialApiError('rejected', false, false, 'vk_user_action');
    if (code === 13000) return new SocialApiError('rejected', false, false, 'vk_strikes');
    if (code === 1 || code === 10 || code === 22) return new SocialApiError('network', true);
    return new SocialApiError('rejected', false, false, `vk_${code}`);
  }
  if (error instanceof VkApiError) return new SocialApiError('network', true);
  return new SocialApiError('network', true);
}

/** The file upload: a 4xx means the file was not stored; anything else may have been. */
export function vkUploadError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof VkApiError && error.status === 413) return new SocialApiError('rejected', false, false, 'vk_too_large');
  if (error instanceof VkApiError && error.status >= 400 && error.status < 500) {
    return new SocialApiError('rejected', false, false, `vk_upload_${error.status}`);
  }
  return new SocialApiError('network', false, true, 'unknown_delivery');
}

async function localVideo(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const type = VK_VIDEO_TYPES[ext] ?? 'video/mp4';
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  return { filename: 'video.' + (VK_VIDEO_TYPES[ext] ? ext : 'mp4'), blob: await openAsBlob(path, { type }) };
}

/** The video name and description: without a title, the first line of the description (at most 128 characters) names it. */
export function vkVideoText(job: { title: string; description: string | null }) {
  return postHeadline(job.title, job.description, VK_TITLE_LIMIT);
}

export async function advanceVkDelivery(state: Delivery, job: VkJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The file was sent and the answer lost: the owner checks the VK video list before retrying.
  if (state.stage !== 'new') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (vkTextProblem(job.title, job.description)) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  const owner = job.channelId.startsWith('vk:') ? job.channelId.slice(3) : '';
  if (!/^[1-9]\d{0,19}$/.test(owner)) throw new SocialApiError('rejected', false, false, 'invalid_channel');
  const file = await localVideo(job.videoUrl);
  let access = await vkAccess(job.userId, job.channelId);

  let saved: Awaited<ReturnType<typeof vkSaveVideo>>;
  for (let attempt = 0; ; attempt++) {
    try {
      saved = await vkSaveVideo(access.token, vkVideoText(job));
      break;
    } catch (error) {
      const known = vkError(error);
      // A token refused before its expiry is renewed once; a second refusal needs the person to reconnect.
      if (attempt === 0 && known.code === 'auth' && !known.providerCode && error instanceof VkApiError) {
        access = await vkAccess(job.userId, job.channelId, access.sealed);
        continue;
      }
      throw known;
    }
  }
  // The token belongs to another profile than the channel: never upload there.
  if (saved.ownerId !== owner) {
    await vkDeleteVideo(access.token, saved.ownerId, saved.videoId).catch(() => undefined);
    throw new SocialApiError('auth', false, false, 'vk_other_account');
  }
  if (!vkUploadUrlAllowed(saved.uploadUrl)) {
    await vkDeleteVideo(access.token, saved.ownerId, saved.videoId).catch(() => undefined);
    throw new SocialApiError('rejected', false, false, 'vk_upload_host');
  }

  await access.assertCurrent();
  await persist({ stage: 'publishing', startedAt: new Date().toISOString(), remoteId: `${saved.ownerId}_${saved.videoId}` });
  try {
    const uploaded = await vkUploadVideo(saved.uploadUrl, file.blob, file.filename);
    // The stored file belongs to the entry video.save created; another id means the answer cannot be trusted.
    if (uploaded.videoId !== saved.videoId || uploaded.ownerId !== saved.ownerId) {
      throw new SocialApiError('invalid_response', false, true, 'unknown_delivery');
    }
    return persist({ stage: 'published', externalUrl: vkVideoUrl(saved.ownerId, saved.videoId) });
  } catch (error) {
    const known = vkUploadError(error);
    if (known.uncertain) throw known;
    // A definite refusal: nothing was published, so the step may start over without the empty entry.
    await persist({ stage: 'new', remoteId: null });
    await vkDeleteVideo(access.token, saved.ownerId, saved.videoId).catch(() => undefined);
    throw known;
  }
}

/** Disconnect: the grant serves this one VK profile, so the permissions are withdrawn at VK ID too. */
export async function revokeVkGrant(userId: string, channelId: string, account: { access_token: string | null }) {
  const config = vkConfig(userId);
  if (!config || !account.access_token) return false;
  try {
    return await revokeVkToken(config.clientId, openToken(account.access_token, `${userId}:vk:${channelId}:access`));
  } catch { return false; }
}
