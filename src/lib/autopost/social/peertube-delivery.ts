/**
 * Scheduled delivery to PeerTube: new (start a resumable upload) -> processing (chunks; the upload id is saved) ->
 * publishing (the last chunk is on its way) -> published.
 *
 * The upload id is saved before any byte is sent, and the server is asked how much it already holds before the chunks
 * continue, so a failed attempt resumes instead of starting over. A finished upload creates the video, so the step is
 * saved as publishing before the last chunk. A lost answer to it is asked again with an empty status request: PeerTube
 * answers 200 with the video for an upload it finished, anything else is reported and never resent.
 */
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { postHeadline } from './caption';
import { openNetworkEnabled } from './config';
import type { Delivery } from './delivery';
import { InstanceHttpError, instanceJson, uploadDeadlineMs, withInstanceBudget, type InstanceResponse } from './instance-net';
import { localVideo } from './instance-profile';
import type { InstanceJob } from './misskey-delivery';
import { PEERTUBE_PROVIDER, peertubeCall, peertubeRefresh, peertubeText, peertubeUploadId, receivedBytes, uploadPath,
  VideoUploaded } from './peertube-api';
import { openToken, sealToken } from './security';

/** Everything the channel needs, sealed in the Account row (access_token). The password is not here. */
export const PeertubeGrant = z.object({
  host: z.string().min(1).max(253),
  clientId: z.string().max(64), clientSecret: z.string().max(64),
  accessToken: z.string().max(512), refreshToken: z.string().max(512),
  /** Unix seconds. */
  expiresAt: z.number().int(), refreshExpiresAt: z.number().int(),
  /** The video channel the videos go to. */
  videoChannelId: z.number().int().positive(),
  extensions: z.array(z.string().max(20)).max(500).nullable(),
  chunkBytes: z.number().int().positive(),
}).strict();
export type PeertubeGrant = z.infer<typeof PeertubeGrant>;

const context = (userId: string, channelId: string) => `${userId}:peertube:${channelId}:grant`;
export function sealPeertubeGrant(userId: string, channelId: string, grant: PeertubeGrant): string {
  return sealToken(JSON.stringify(PeertubeGrant.parse(grant)), context(userId, channelId));
}
export function openPeertubeGrant(userId: string, channelId: string, sealed: string): PeertubeGrant {
  return PeertubeGrant.parse(JSON.parse(openToken(sealed, context(userId, channelId))));
}

export function peertubeHostOf(channelId: string): string | null {
  return /^peertube:\d{1,15}@([a-z0-9.-]{3,253})$/.exec(channelId)?.[1] ?? null;
}

/** Renew a day-long access token well before it ends. */
const RENEW_BEFORE = 3600;

/**
 * The channel's grant, renewed under a row lock when the access token is about to expire, when `rejected` (the access
 * token the server just refused) is still the stored one, or always with `true`. PeerTube rotates refresh tokens, hence
 * the lock. The row's expires_at follows the refresh token, so sessions can be renewed before it runs out.
 */
export async function peertubeAccess(userId: string, channelId: string, rejected?: string | true): Promise<PeertubeGrant> {
  if (!openNetworkEnabled('peertube', userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const where = { userId, provider: PEERTUBE_PROVIDER, providerAccountId: channelId };
  const row = await db.account.findFirst({ where, select: { id: true, access_token: true } });
  if (!row?.access_token) throw new SocialApiError('auth');
  const open = (sealed: string) => {
    try { return openPeertubeGrant(userId, channelId, sealed); } catch { throw new SocialApiError('auth'); }
  };
  const grant = open(row.access_token);
  if (grant.host !== peertubeHostOf(channelId)) throw new SocialApiError('auth');
  const due = (g: PeertubeGrant) => rejected === true || g.expiresAt - Math.floor(Date.now() / 1000) < RENEW_BEFORE
    || (!!rejected && g.accessToken === rejected);
  if (!due(grant)) return grant;
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${row.id} FOR UPDATE`;
    const locked = await tx.account.findFirst({ where: { ...where, id: row.id }, select: { access_token: true } });
    if (!locked?.access_token) throw new SocialApiError('auth');
    const current = open(locked.access_token);
    // A forced renewal that another worker just made is not repeated.
    if (rejected === true ? current.accessToken !== grant.accessToken : !due(current)) return current;
    // An expired refresh token (two weeks without a post, by default) needs a new sign-in.
    if (current.refreshExpiresAt <= Math.floor(Date.now() / 1000)) throw new SocialApiError('auth', false, false, 'peertube_session_expired');
    let renewed;
    try { renewed = await peertubeRefresh(current.host, { clientId: current.clientId, clientSecret: current.clientSecret }, current.refreshToken); }
    catch (error) {
      if (error instanceof InstanceHttpError && (error.status === 400 || error.status === 401)) {
        throw new SocialApiError('auth', false, false, 'peertube_session_expired');
      }
      throw new SocialApiError('network', true);
    }
    const next = { ...current, ...renewed };
    await tx.account.update({ where: { id: row.id }, data: { access_token: sealPeertubeGrant(userId, channelId, next), expires_at: next.refreshExpiresAt } });
    return next;
  }, { timeout: 30_000, maxWait: 10_000 });
}

/**
 * Maps a PeerTube answer. `finishing` marks the last chunk, after which a lost answer may mean a created video.
 * 413 quota_reached: the account's total or daily quota; max_file_size_reached: the server's file limit; 415 and
 * 422: a format the server does not take; 403: the server's upload filter refused the video; 429: try later.
 */
export function peertubeError(error: unknown, finishing: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof InstanceHttpError) {
    const { status, code } = error;
    if (status === 401) return new SocialApiError('auth');
    if (code === 'quota_reached') return new SocialApiError('rejected', false, false, 'peertube_quota_reached');
    if (status === 413 || code === 'max_file_size_reached') return new SocialApiError('rejected', false, false, 'peertube_video_too_large');
    if (status === 415 || status === 422) return new SocialApiError('rejected', false, false, 'peertube_video_format');
    if (status === 429) return new SocialApiError('quota', true, false, 'peertube_rate_limit');
    if (status === 403) return new SocialApiError('rejected', false, false, 'peertube_upload_refused');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `peertube_${status}${code ? '_' + code : ''}`.slice(0, 80));
  }
  return finishing ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true);
}

function watchUrl(host: string, video: z.infer<typeof VideoUploaded>['video']): string {
  return `https://${host}/w/${video.shortUUID ?? video.uuid}`;
}

export async function advancePeertubeDelivery(state: Delivery, job: InstanceJob & { id: string },
  save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  if (state.stage === 'initializing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  let grant = await peertubeAccess(job.userId, job.channelId);
  const host = grant.host;
  /** One renewal after a 401, then the same request again. */
  const call = async (run: (token: string) => Promise<InstanceResponse>) => {
    try { return await run(grant.accessToken); }
    catch (error) {
      if (!(error instanceof InstanceHttpError && error.status === 401)) throw error;
      grant = await peertubeAccess(job.userId, job.channelId, grant.accessToken);
      return run(grant.accessToken);
    }
  };
  const assertCurrent = async () => {
    if (!openNetworkEnabled('peertube', job.userId)
      || !await db.account.findFirst({ where: { userId: job.userId, provider: PEERTUBE_PROVIDER, providerAccountId: job.channelId }, select: { id: true } })) {
      throw new SocialApiError('auth');
    }
  };
  const file = await localVideo(job.videoUrl);
  if (grant.extensions && !grant.extensions.includes('.' + file.extension)) throw new SocialApiError('rejected', false, false, 'peertube_video_format');
  /** Empty PUT: 308 with the bytes held so far, 200 with the video once the upload is complete, 404 when it expired. */
  const status = (uploadId: string) => call(token => peertubeCall(host, uploadPath(uploadId), 'upload-resumable (status)', {
    method: 'PUT', token, body: '', headers: { 'Content-Range': `bytes */${file.size}` }, accept: [308, 404],
  }));
  const published = (response: InstanceResponse) => {
    const video = VideoUploaded.parse(instanceJson(response)).video;
    return persist({ stage: 'published', remoteId: video.uuid, externalUrl: watchUrl(host, video) });
  };

  // The last chunk was sent and its answer lost: only a finished upload on the server counts.
  if (state.stage === 'publishing') {
    if (!state.target) throw new SocialApiError('network', false, true, 'unknown_delivery');
    let answer: InstanceResponse;
    try { answer = await status(state.target); } catch { throw new SocialApiError('network', false, true, 'unknown_delivery'); }
    if (answer.status === 200) return published(answer);
    if (answer.status !== 308) throw new SocialApiError('network', false, true, 'unknown_delivery');
    // The server never got the whole file: nothing was created, the upload continues.
    await persist({ stage: 'processing' });
  }

  let offset = 0;
  if (state.stage === 'processing' && state.target) {
    let answer: InstanceResponse;
    try { answer = await status(state.target); } catch (error) { throw peertubeError(error, false); }
    if (answer.status === 200) return published(answer);
    // An upload left alone for an hour is gone: start a new one.
    if (answer.status === 404) await persist({ stage: 'new', target: undefined });
    else offset = receivedBytes(answer.headers.range);
  }

  if (state.stage === 'new' || !state.target) {
    // Without a title, the first line of the description names the video.
    const headline = postHeadline(job.title, job.description);
    const text = peertubeText(headline.title, headline.description);
    await assertCurrent();
    let answer: InstanceResponse;
    try {
      answer = await call(token => peertubeCall(host, '/api/v1/videos/upload-resumable', 'upload-resumable (start)', {
        token, json: { name: text.name, channelId: grant.videoChannelId, privacy: 1, waitTranscoding: true, filename: file.filename,
          ...(text.description ? { description: text.description } : {}) },
        headers: { 'X-Upload-Content-Length': String(file.size), 'X-Upload-Content-Type': file.type },
      }));
    } catch (error) { throw peertubeError(error, false); }
    const uploadId = peertubeUploadId(answer.headers.location, host);
    if (!uploadId) throw new SocialApiError('invalid_response', true);
    await persist({ stage: 'processing', target: uploadId, startedAt: new Date().toISOString() });
    offset = 0;
  }

  const uploadId = state.target!;
  const chunk = grant.chunkBytes;
  while (offset < file.size) {
    const end = Math.min(file.size, offset + chunk);
    const last = end === file.size;
    if (last) await persist({ stage: 'publishing' });
    let answer: InstanceResponse;
    try {
      answer = await call(token => peertubeCall(host, uploadPath(uploadId), 'upload-resumable (chunk)', {
        method: 'PUT', token, body: file.blob.slice(offset, end), deadlineMs: uploadDeadlineMs(end - offset),
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${offset}-${end - 1}/${file.size}` },
        accept: [308],
      }));
    } catch (error) {
      const known = peertubeError(error, last);
      if (known.uncertain) {
        // Ask the server at once: a finished upload is the video, a partial one simply continues next time.
        let check: InstanceResponse | null = null;
        try { check = await status(uploadId); } catch { /* the result stays unknown */ }
        if (check?.status === 200) return published(check);
        if (check?.status === 308) {
          await persist({ stage: 'processing' });
          throw new SocialApiError('network', true);
        }
        throw known;
      }
      // A definite refusal of the last chunk created nothing: the next attempt asks the server where to resume.
      if (last) await persist({ stage: 'processing' });
      throw known;
    }
    if (answer.status === 200) return published(answer);
    const held = receivedBytes(answer.headers.range);
    // The server must move forward; otherwise the next attempt asks it again.
    if (held <= offset) {
      if (last) await persist({ stage: 'processing' });
      throw new SocialApiError('network', true);
    }
    offset = held;
  }
  // Every byte is there but the last answer was not the video: ask once more.
  let answer: InstanceResponse;
  try { answer = await status(uploadId); } catch { throw new SocialApiError('network', false, true, 'unknown_delivery'); }
  if (answer.status === 200) return published(answer);
  throw new SocialApiError('network', false, true, 'unknown_delivery');
}

/**
 * Disconnect: POST /api/v1/users/revoke-token ends this session on the server (best effort, ten seconds at most). Other
 * sessions of the account stay.
 */
export async function revokePeertubeGrant(userId: string, channelId: string, account: { access_token: string | null }): Promise<boolean> {
  if (!account.access_token) return false;
  let grant: PeertubeGrant;
  try { grant = openPeertubeGrant(userId, channelId, account.access_token); } catch { return false; }
  try {
    await withInstanceBudget(10_000, () => peertubeCall(grant.host, '/api/v1/users/revoke-token', '/api/v1/users/revoke-token', {
      method: 'POST', token: grant.accessToken, body: '',
    }));
    return true;
  } catch { return false; }
}

/**
 * PeerTube refresh tokens last two weeks by default, and a channel that posts less often would lose its session. The
 * social worker renews the few sessions that run out within three days (a handful per tick). A session the server no
 * longer accepts marks the channel as needing a new sign-in.
 */
export async function renewPeertubeSessions(now = Date.now(), max = 5) {
  const seconds = Math.floor(now / 1000);
  const due = await db.account.findMany({
    where: { provider: PEERTUBE_PROVIDER, expires_at: { gt: seconds, lte: seconds + 3 * 86_400 } },
    select: { id: true, userId: true, providerAccountId: true }, orderBy: { expires_at: 'asc' }, take: max,
  });
  for (const account of due) {
    try { await peertubeAccess(account.userId, account.providerAccountId, true); }
    catch (error) {
      if (error instanceof SocialApiError && error.code === 'auth') {
        await db.account.updateMany({ where: { id: account.id }, data: { expires_at: seconds } });
        await db.autopostChannel.updateMany({ where: { channelId: account.providerAccountId }, data: { connectionLostAt: new Date(now) } });
      }
      // A server that does not answer is asked again on a later tick.
    }
  }
}
