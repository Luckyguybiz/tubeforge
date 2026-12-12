/**
 * Scheduled delivery to a Lemmy community: new (upload the video to pict-rs) -> processing (its link saved) ->
 * publishing (create the post) -> published.
 *
 * An upload creates no post, so a refused or lost upload is simply repeated. The link is saved before the post is
 * created; a post request whose answer is lost is reported and never resent (Lemmy has no idempotency key).
 */
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { postHeadline } from './caption';
import { openNetworkEnabled } from './config';
import type { Delivery } from './delivery';
import { InstanceHttpError, withInstanceBudget } from './instance-net';
import { localVideo } from './instance-profile';
import type { InstanceJob } from './misskey-delivery';
import { LEMMY_PROVIDER, lemmyCall, lemmyCreatePost, lemmyText, lemmyUpload } from './lemmy-api';
import { openToken, sealToken } from './security';

/** The session and the community, sealed in the Account row (access_token). The password is not here. */
export const LemmyGrant = z.object({
  host: z.string().min(1).max(253), jwt: z.string().min(20).max(2000),
  personId: z.number().int().positive(), communityId: z.number().int().positive(),
}).strict();
export type LemmyGrant = z.infer<typeof LemmyGrant>;

const context = (userId: string, channelId: string) => `${userId}:lemmy:${channelId}:session`;
export function sealLemmyGrant(userId: string, channelId: string, grant: LemmyGrant): string {
  return sealToken(JSON.stringify(LemmyGrant.parse(grant)), context(userId, channelId));
}
export function openLemmyGrant(userId: string, channelId: string, sealed: string): LemmyGrant {
  return LemmyGrant.parse(JSON.parse(openToken(sealed, context(userId, channelId))));
}

const CHANNEL = /^lemmy:(\d{1,15})@([a-z0-9.-]{3,253})\/(\d{1,15})$/;

/**
 * Maps a Lemmy answer. `creating` marks the post request. Lemmy names its refusals: not_logged_in and incorrect_login
 * (the session ended), rate_limit_error, banned_from_community, site_ban, only_mods_can_post_in_community.
 */
export function lemmyError(error: unknown, creating: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof InstanceHttpError) {
    const { status, code } = error;
    if (status === 401 || ['not_logged_in', 'incorrect_login', 'deleted', 'password_reset_limit_reached'].includes(code)) return new SocialApiError('auth');
    if (status === 429 || code === 'rate_limit_error') return new SocialApiError('quota', true, false, 'lemmy_rate_limit');
    if (['banned_from_community', 'site_ban', 'person_is_banned_from_site', 'person_is_banned_from_community'].includes(code)) {
      return new SocialApiError('rejected', false, false, 'lemmy_banned');
    }
    if (code === 'only_mods_can_post_in_community' || code === 'only_admins_can_create_communities') {
      return new SocialApiError('rejected', false, false, 'lemmy_community_restricted');
    }
    if (code === 'couldnt_find_community' || code === 'community_not_found') return new SocialApiError('rejected', false, false, 'lemmy_community_gone');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `lemmy_${code || status}`.slice(0, 80));
  }
  return creating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true);
}

/**
 * The upload's refusal: 413 is a file over the server's limit; any other 4xx means the server's pict-rs does not take
 * this video (video uploads are off on many servers).
 */
function uploadError(error: unknown): SocialApiError {
  if (error instanceof InstanceHttpError && (error.status === 401 || error.code === 'not_logged_in')) return new SocialApiError('auth');
  if (error instanceof InstanceHttpError && error.status === 413) return new SocialApiError('rejected', false, false, 'lemmy_video_too_large');
  if (error instanceof InstanceHttpError && error.status === 429) return new SocialApiError('quota', true, false, 'lemmy_rate_limit');
  if (error instanceof InstanceHttpError && error.status >= 400 && error.status < 500) {
    return new SocialApiError('rejected', false, false, 'lemmy_video_not_accepted');
  }
  // A 200 answer without a file is pict-rs refusing the format.
  if (error instanceof z.ZodError) return new SocialApiError('rejected', false, false, 'lemmy_video_not_accepted');
  return new SocialApiError('network', true);
}

export async function advanceLemmyDelivery(state: Delivery, job: InstanceJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The post was requested and the answer lost: the owner checks the community before retrying.
  if (state.stage !== 'new' && state.stage !== 'processing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (!openNetworkEnabled('lemmy', job.userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const where = { userId: job.userId, provider: LEMMY_PROVIDER, providerAccountId: job.channelId };
  const row = await db.account.findFirst({ where, select: { access_token: true } });
  if (!row?.access_token) throw new SocialApiError('auth');
  let grant: LemmyGrant;
  try { grant = openLemmyGrant(job.userId, job.channelId, row.access_token); } catch { throw new SocialApiError('auth'); }
  const parts = CHANNEL.exec(job.channelId);
  if (!parts || Number(parts[1]) !== grant.personId || parts[2] !== grant.host || Number(parts[3]) !== grant.communityId) {
    throw new SocialApiError('auth');
  }
  // Without a title, the first line of the description is the post title.
  const headline = postHeadline(job.title, job.description);
  const text = lemmyText(headline.title, headline.description);
  if (Array.from(text.name).length < 3) throw new SocialApiError('rejected', false, false, 'title_short');
  const assertCurrent = async () => {
    if (!openNetworkEnabled('lemmy', job.userId) || !await db.account.findFirst({ where, select: { id: true } })) throw new SocialApiError('auth');
  };

  if (state.stage === 'new' || !state.uploaded) {
    const file = await localVideo(job.videoUrl);
    await assertCurrent();
    let url: string;
    try { url = await lemmyUpload(grant.host, grant.jwt, file); }
    catch (error) { throw uploadError(error); }
    await persist({ stage: 'processing', startedAt: new Date().toISOString(), uploaded: { url, thumbnail: null } });
  }

  await assertCurrent();
  await persist({ stage: 'publishing' });
  try {
    const id = await lemmyCreatePost(grant.host, grant.jwt, { name: text.name, communityId: grant.communityId, url: state.uploaded!.url, body: text.body });
    return await persist({ stage: 'published', remoteId: String(id), externalUrl: `https://${grant.host}/post/${id}` });
  } catch (error) {
    const known = lemmyError(error, true);
    if (known.uncertain) throw known;
    // A definite refusal: nothing was posted, the uploaded file is kept for the next attempt.
    await persist({ stage: 'processing' });
    throw known;
  }
}

/** Disconnect: POST /api/v3/user/logout ends this session on the server (best effort, ten seconds at most). */
export async function revokeLemmyGrant(userId: string, channelId: string, account: { access_token: string | null }): Promise<boolean> {
  if (!account.access_token) return false;
  let grant: LemmyGrant;
  try { grant = openLemmyGrant(userId, channelId, account.access_token); } catch { return false; }
  try {
    await withInstanceBudget(10_000, () => lemmyCall(grant.host, '/api/v3/user/logout', '/api/v3/user/logout', { token: grant.jwt, json: {} }));
    return true;
  } catch { return false; }
}
