/**
 * Scheduled delivery to a Viber channel: new -> initializing (video message) -> processing -> publishing (caption as a
 * text message) -> published. Video messages carry no text, so the caption follows as its own post. Viber is given
 * our signed link to the file and its frame, so the file is kept after publication (see release-media.ts).
 * Each step is saved before its request: a definite refusal repeats only that step, a lost answer is never resent.
 */
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { z } from 'zod';
import { db } from '@/server/db';
import { localPathFromUrl, probeVideoSeconds, publicThumbnail } from '../media';
import { SocialApiError } from './api';
import { characters, socialCaption } from './caption';
import { tokenNetworkEnabled } from './config';
import type { Delivery } from './delivery';
import { openToken, sealToken } from './security';
import { tokenProvider } from './token-channel';
import { VIBER_TEXT_LIMIT, VIBER_VIDEO_BYTES, VIBER_VIDEO_SECONDS } from './token-limits';
import { getViberAccount, postToViber, ViberApiError } from './viber-api';

export const VIBER_PROVIDER = tokenProvider('VIBER');
/** Thumbnail: "Max size 100 kb. Recommended: 400x400. Only JPEG format is supported." */
const VIBER_THUMB_BYTES = 100_000;

export interface ViberJob { userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

const Stored = z.object({ token: z.string().regex(/^[A-Za-z0-9-]{20,100}$/), from: z.string().regex(/^[A-Za-z0-9+/=_-]{4,64}$/) }).strict();
export type StoredViber = z.infer<typeof Stored>;
const context = (userId: string, channelKey: string) => `${userId}:viber:${channelKey}:token`;

export function sealViberToken(userId: string, channelKey: string, value: StoredViber): string {
  return sealToken(JSON.stringify(Stored.parse(value)), context(userId, channelKey));
}
export function openViberToken(userId: string, channelKey: string, sealed: string): StoredViber {
  return Stored.parse(JSON.parse(openToken(sealed, context(userId, channelKey))));
}

/**
 * Maps a Viber answer to a log-safe failure. Status 2 and 8: the token no longer works; 10: the webhook was removed
 * (reconnecting sets it again); 12: too many requests; 7 and 9: Viber blocked or suspended the channel. A post with no
 * answer may have been published, so it is reported, never resent; a read with no answer is retried later.
 */
export function viberDeliveryError(error: unknown, mutating: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof ViberApiError) {
    const { status, httpStatus } = error;
    if (status === 2 || status === 8 || httpStatus === 401 || httpStatus === 403) return new SocialApiError('auth', false, false, 'viber_token_invalid');
    if (status === 10) return new SocialApiError('auth', false, false, 'viber_webhook_missing');
    if (status === 12 || httpStatus === 429) return new SocialApiError('quota', true, false, 'viber_rate_limit');
    if (status === 7) return new SocialApiError('rejected', false, false, 'viber_channel_blocked');
    if (status === 9) return new SocialApiError('rejected', false, false, 'viber_channel_suspended');
    if (status !== null) return new SocialApiError('rejected', false, false, `viber_status_${status}`);
    if (httpStatus >= 500) return mutating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true, false, 'viber_unreachable');
    return new SocialApiError('rejected', false, false, `viber_http_${httpStatus}`);
  }
  return mutating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true, false, 'viber_unreachable');
}

const run = promisify(execFile);
/** Codec of the first video stream ("h264", "hevc"...), or null when ffprobe cannot tell. */
export async function probeVideoCodec(path: string): Promise<string | null> {
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name',
      '-of', 'default=noprint_wrappers=1:nokey=1', path], { timeout: 20_000 });
    return /^[a-z0-9_]{2,20}$/.exec(stdout.trim())?.[0] ?? null;
  } catch { return null; }
}

type Media = { probe: (path: string) => Promise<number | null>; codec: (path: string) => Promise<string | null>;
  thumbnail: typeof publicThumbnail };
const media: Media = { probe: probeVideoSeconds, codec: probeVideoCodec, thumbnail: publicThumbnail };

export async function advanceViberDelivery(state: Delivery, job: ViberJob, save: (state: Delivery) => Promise<void>,
  tools: Media = media, fetcher: typeof fetch = fetch): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // A message was sent and its answer lost: the owner checks the channel before retrying.
  if (state.stage === 'initializing' || state.stage === 'publishing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const caption = socialCaption(job.title, job.description);
  if (characters(caption) > VIBER_TEXT_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  if (!tokenNetworkEnabled('viber', job.userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const row = await db.account.findFirst({ where: { userId: job.userId, provider: VIBER_PROVIDER, providerAccountId: job.channelId },
    select: { access_token: true } });
  if (!row?.access_token) throw new SocialApiError('auth');
  let stored: StoredViber;
  try { stored = openViberToken(job.userId, job.channelId, row.access_token); } catch { throw new SocialApiError('auth'); }

  if (state.stage === 'new') {
    const path = localPathFromUrl(job.videoUrl);
    if (!path || !job.videoUrl.startsWith('https://')) throw new SocialApiError('rejected', false, false, 'file_missing');
    let size: number;
    try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
    if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
    if (!path.endsWith('.mp4')) throw new SocialApiError('rejected', false, false, 'video_format');
    if (size > VIBER_VIDEO_BYTES) throw new SocialApiError('rejected', false, false, 'viber_video_too_large');
    const seconds = await tools.probe(path);
    if (seconds !== null && seconds > VIBER_VIDEO_SECONDS) throw new SocialApiError('rejected', false, false, 'video_duration');
    // "Only MP4 and H264 are supported": an HEVC file would post but not play.
    const codec = await tools.codec(path);
    if (codec && codec !== 'h264') throw new SocialApiError('rejected', false, false, 'viber_video_codec');
    const frame = await tools.thumbnail(job.videoUrl);

    // The sender must still be a super admin; a channel whose super admins changed picks a current one.
    let from = stored.from;
    try {
      const account = await getViberAccount(stored.token, fetcher);
      if (!account.superadmins.includes(from)) from = account.superadmins[0] ?? '';
    } catch (error) { throw viberDeliveryError(error, false); }
    if (!from) throw new SocialApiError('auth', false, false, 'viber_no_superadmin');

    await persist({ stage: 'initializing', startedAt: new Date().toISOString(), target: from });
    try {
      const sent = await postToViber(stored.token, from, {
        type: 'video', media: job.videoUrl, size,
        ...(seconds !== null ? { duration: Math.max(1, Math.round(seconds)) } : {}),
        ...(frame && frame.size <= VIBER_THUMB_BYTES ? { thumbnail: frame.url } : {}),
      }, fetcher);
      await persist({ stage: 'processing', providerId: sent.messageToken ?? 'sent' });
    } catch (error) {
      const known = viberDeliveryError(error, true);
      if (known.uncertain) throw known;
      await persist({ stage: 'new', target: undefined });
      throw known;
    }
  }

  // The video is out; only the caption remains. Without a title and description there is no text message to send.
  const from = state.target || stored.from;
  if (!caption) {
    const videoToken = state.providerId && state.providerId !== 'sent' ? state.providerId : null;
    return persist({ stage: 'published', remoteId: videoToken, externalUrl: null });
  }
  await persist({ stage: 'publishing' });
  try {
    const sent = await postToViber(stored.token, from, { type: 'text', text: caption }, fetcher);
    const videoToken = state.providerId && state.providerId !== 'sent' ? state.providerId : null;
    return await persist({ stage: 'published', remoteId: videoToken ?? sent.messageToken, externalUrl: null });
  } catch (error) {
    const known = viberDeliveryError(error, true);
    if (known.uncertain) throw known;
    await persist({ stage: 'processing' });
    throw known;
  }
}
