/**
 * Scheduled delivery of app posts to Threads, LinkedIn and Pinterest.
 * The app channel shares the studio OAuth grant (one Account row), so access rules are the studio's.
 * Every mutating step is saved first: a lost response is reported as unknown, never resent.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { db } from '@/server/db';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { characters, LINKEDIN_COMMENTARY_LIMIT, PINTEREST_DESCRIPTION_LIMIT, PINTEREST_TITLE_LIMIT, THREADS_TEXT_LIMIT } from './caption';
import { studioGrantConfig, type GrantChannelPlatform } from './config';
import type { Delivery } from './delivery';
import { LinkedInMemberVideo } from './linkedin-video';
import { refreshPinterestToken } from './pinterest-oauth';
import { PinterestApiError, PinterestVideo } from './pinterest-video';
import { openToken, sealToken } from './security';
import { renewThreadsToken, ThreadsTokenRevoked } from './threads-oauth';
import { ThreadsVideo } from './threads-video';

const REQUIRED_SCOPE: Record<GrantChannelPlatform, string> = {
  threads: 'threads_content_publish', linkedin: 'w_member_social', pinterest: 'pins:write',
};
const VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4' };
const MINUTE = 60_000;

export interface GrantJob {
  userId: string; channelId: string; videoUrl: string; title: string; description: string | null;
}

/** Reads the grant, renewing Threads and Pinterest tokens shortly before they expire. */
export async function grantAccess(userId: string, platform: GrantChannelPlatform, channelId: string) {
  const config = studioGrantConfig(platform, userId);
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId, provider: 'autopost_' + platform, providerAccountId: channelId, session_state: config.clientId };
  const now = Math.floor(Date.now() / 1000);
  const row = await db.account.findFirst({
    where: { ...owner, OR: [{ expires_at: null }, { expires_at: { gt: now } }] },
    select: { id: true, access_token: true, refresh_token: true, expires_at: true, scope: true },
  });
  if (!row?.access_token || !row.scope?.split(/[ ,]+/).includes(REQUIRED_SCOPE[platform])) throw new SocialApiError('auth');
  const context = `${userId}:${platform}:${channelId}`;
  let token = openToken(row.access_token, context + ':access');
  let current = { access_token: row.access_token, expires_at: row.expires_at };
  const left = (row.expires_at ?? Infinity) - now;
  try {
    if (platform === 'threads' && left < 7 * 86400) {
      const renewed = await renewThreadsToken(config, token);
      if ('threads:' + renewed.remoteId === channelId && renewed.expiresAt) {
        const sealed = sealToken(renewed.accessToken, context + ':access');
        const changed = await db.account.updateMany({ where: { id: row.id, ...current }, data: { access_token: sealed, expires_at: renewed.expiresAt } });
        if (changed.count === 1) { token = renewed.accessToken; current = { access_token: sealed, expires_at: renewed.expiresAt }; }
      }
    }
    if (platform === 'pinterest' && left < 86400 && row.refresh_token) {
      const renewed = await refreshPinterestToken(config, openToken(row.refresh_token, context + ':refresh'));
      const sealed = sealToken(renewed.accessToken, context + ':access');
      const data = { access_token: sealed, expires_at: renewed.expiresAt,
        ...(renewed.refreshToken ? { refresh_token: sealToken(renewed.refreshToken, context + ':refresh') } : {}) };
      const changed = await db.account.updateMany({ where: { id: row.id, ...current }, data });
      if (changed.count === 1) { token = renewed.accessToken; current = { access_token: sealed, expires_at: renewed.expiresAt }; }
    }
  } catch (error) {
    if (error instanceof ThreadsTokenRevoked) throw new SocialApiError('auth');
    // A failed renewal keeps the still-valid token.
  }
  return {
    token, scope: row.scope,
    /** The grant may have been replaced or removed while the step ran; never post on a stale one. */
    async assertCurrent() {
      if (!studioGrantConfig(platform, userId) || !await db.account.findFirst({ where: { ...owner, id: row.id, ...current }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

export async function openLocalVideo(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? 'mp4';
  try {
    const { size } = await stat(path);
    if (!size) throw new Error('empty');
    return openAsBlob(path, { type: VIDEO_TYPES[ext] ?? 'video/mp4' });
  } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
}

/** Provider helpers throw plain errors: a definite HTTP refusal becomes a rejection, anything else stays a network failure. */
function providerError(error: unknown, uncertain: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  const status = error instanceof PinterestApiError ? error.status : Number(/HTTP (\d{3})/.exec(String((error as Error)?.message))?.[1] ?? 0);
  if (status === 401) return new SocialApiError('auth');
  if (status === 429) return new SocialApiError('quota', !uncertain, uncertain);
  if (status >= 400 && status < 500) return new SocialApiError('rejected', false, uncertain, 'provider_' + status);
  return new SocialApiError('network', !uncertain, uncertain);
}

export async function advanceGrantDelivery(state: Delivery, job: GrantJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const platform = state.platform as GrantChannelPlatform;
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // A publish request without a saved answer may have gone through: the owner checks the profile first.
  if (state.stage === 'initializing' || state.stage === 'publishing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (state.stage !== 'new' && state.startedAt && Date.now() - Date.parse(state.startedAt) > 24 * 3600_000) {
    throw new SocialApiError('rejected', false, true, 'processing_timeout');
  }
  const caption = [job.title.trim(), job.description?.trim()].filter(Boolean).join('\n\n');
  const access = await grantAccess(job.userId, platform, job.channelId);

  if (state.stage === 'new') {
    if (platform === 'threads' && characters(caption) > THREADS_TEXT_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
    if (platform === 'linkedin' && characters(caption) > LINKEDIN_COMMENTARY_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
    if (platform === 'pinterest' && (characters(job.title) > PINTEREST_TITLE_LIMIT || characters(job.description ?? '') > PINTEREST_DESCRIPTION_LIMIT)) {
      throw new SocialApiError('rejected', false, false, 'caption_too_long');
    }
    let target: string | undefined;
    // Pinterest Developer Guidelines: the person chooses each Pin. A post without the board they chose (scheduled before
    // the board became required) fails with a clear reason; no board is ever picked for them.
    if (platform === 'pinterest' && !state.target) throw new SocialApiError('rejected', false, false, 'pinterest_board_required');
    if (platform === 'pinterest' && state.target) {
      // The board chosen in the composer: still there and still public, or the post stops with a clear reason. Boards of
      // personal accounts may not be readable at all (checkBoard answers 'unreadable'); the chosen board is then used as is.
      target = state.target;
      await new PinterestVideo(access.token, access.scope ?? '').checkBoard({ id: target, privacy: 'PUBLIC' }).catch(error => {
        // Checked by field: instanceof is not reliable in the standalone bundle.
        const status = (error as { status?: unknown } | null)?.status;
        throw typeof status === 'number' && status !== 404 ? providerError(error, false) : new SocialApiError('rejected', false, false, 'pinterest_board_unavailable');
      });
    }
    const file = platform === 'threads' ? null : await openLocalVideo(job.videoUrl);
    await persist({ stage: 'initializing', startedAt: new Date().toISOString(), ...(target ? { target } : {}) });
    try {
      // Containers and uploaded media are not visible until the publish step below.
      const providerId = platform === 'threads'
        ? await new ThreadsVideo(access.token).prepare(job.videoUrl, caption)
        : platform === 'linkedin'
          ? await new LinkedInMemberVideo(access.token, job.channelId).upload(file!)
          : await new PinterestVideo(access.token, access.scope ?? '').upload(file!);
      return persist({ stage: 'processing', providerId, nextCheckAt: new Date(Date.now() + MINUTE).toISOString() });
    } catch (error) {
      // Nothing can be public yet, so any failure may safely start over.
      await persist({ stage: 'new' });
      throw providerError(error, false);
    }
  }

  if (!state.providerId) throw new SocialApiError('invalid_response', false, true);
  const providerId = state.providerId;
  const beforePublish = async () => { await access.assertCurrent(); await persist({ stage: 'publishing' }); };
  let remoteId: string | null;
  try {
    remoteId = platform === 'threads'
      ? await new ThreadsVideo(access.token).publishWhenReady(providerId, beforePublish)
      : platform === 'linkedin'
        ? await new LinkedInMemberVideo(access.token, job.channelId).publishWhenReady(providerId, caption, 'PUBLIC', beforePublish)
        : await new PinterestVideo(access.token, access.scope ?? '').createPinWhenReady(providerId,
          { id: state.target ?? '', privacy: 'PUBLIC' }, job.title.trim(), job.description?.trim() ?? '', beforePublish);
  } catch (error) {
    throw providerError(error, (state.stage as Delivery['stage']) === 'publishing');
  }
  if (!remoteId) return persist({ nextCheckAt: new Date(Date.now() + MINUTE).toISOString() });
  await persist({ stage: 'published', remoteId });
  let externalUrl: string | null = null;
  if (platform === 'threads') externalUrl = await new ThreadsVideo(access.token).permalink(remoteId).catch(() => null);
  if (platform === 'linkedin') externalUrl = `https://www.linkedin.com/feed/update/${encodeURIComponent(remoteId)}/`;
  if (platform === 'pinterest') externalUrl = `https://www.pinterest.com/pin/${encodeURIComponent(remoteId)}/`;
  return externalUrl ? persist({ externalUrl }) : state;
}
