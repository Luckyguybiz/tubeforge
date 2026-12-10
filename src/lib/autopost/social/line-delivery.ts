/**
 * Scheduled delivery to a LINE Official Account: new -> publishing (one broadcast: the video, then the caption as a
 * text message) -> published. The retry key is saved with the step before the request, so an answer lost to the
 * network is asked again with the same key within LINE's 24 hours and can never reach friends twice.
 * LINE is given our signed links to the file and its frame (it plays the video from them), so the file is kept after
 * publication (see release-media.ts). Every friend reached counts against the account's monthly message quota.
 */
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { db } from '@/server/db';
import { localPathFromUrl, publicThumbnail } from '../media';
import { SocialApiError } from './api';
import { socialCaption } from './caption';
import { tokenNetworkEnabled } from './config';
import type { Delivery } from './delivery';
import { broadcastLine, LineApiError, type LineMessage, parseLineToken } from './line-api';
import { openToken, sealToken } from './security';
import { tokenProvider } from './token-channel';
import { LINE_TEXT_LIMIT, LINE_VIDEO_BYTES } from './token-limits';

export const LINE_PROVIDER = tokenProvider('LINE');
/** previewImageUrl: "Max file size: 1 MB" (JPEG or PNG). */
const LINE_PREVIEW_BYTES = 1_000_000;
/** A retry key is kept by LINE for 24 hours; a repeat after that would be a second broadcast. */
const RETRY_WINDOW_MS = 23 * 3_600_000;

export interface LineJob {
  userId: string; channelId: string; videoUrl: string; title: string; description: string | null;
  /** Failures so far: the last allowed attempt reports a lost answer instead of waiting for another try. */
  retryCount?: number;
}

const context = (userId: string, channelKey: string) => `${userId}:line:${channelKey}:token`;
export function sealLineToken(userId: string, channelKey: string, token: string): string {
  if (!parseLineToken(token)) throw new Error('Invalid LINE token');
  return sealToken(token, context(userId, channelKey));
}
export function openLineToken(userId: string, channelKey: string, sealed: string): string {
  const token = parseLineToken(openToken(sealed, context(userId, channelKey)));
  if (!token) throw new Error('Invalid LINE token');
  return token;
}

/**
 * Maps a LINE answer. 401: the token was reissued or revoked; 403: the account may not use this API; 429 with
 * "You have reached your monthly limit." is the message quota (line_quota_exhausted, until the next month or a
 * bigger plan), other 429s are the rate limit. LINE sends nothing when it answers with an error.
 */
export function lineDeliveryError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof LineApiError) {
    const { status, reason } = error;
    if (status === 401) return new SocialApiError('auth', false, false, 'line_token_invalid');
    if (status === 403) return new SocialApiError('rejected', false, false, 'line_forbidden');
    if (reason === 'monthly_limit') return new SocialApiError('quota', false, false, 'line_quota_exhausted');
    if (status === 429) return new SocialApiError('quota', true, false, 'line_rate_limit');
    if (status === 413) return new SocialApiError('rejected', false, false, 'line_request_too_large');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `line_http_${status}`);
  }
  // A 5xx or no answer: the same retry key makes asking again safe.
  return new SocialApiError('network', true, false, 'line_unreachable');
}

export async function advanceLineDelivery(state: Delivery, job: LineJob, save: (state: Delivery) => Promise<void>,
  thumbnail: typeof publicThumbnail = publicThumbnail, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  const resumed = state.stage === 'publishing';
  // A broadcast that cannot be repeated under its key any more may already have reached the friends.
  if (resumed && (!state.retryKey || !state.startedAt || now - Date.parse(state.startedAt) > RETRY_WINDOW_MS)) {
    throw new SocialApiError('network', false, true, 'unknown_delivery');
  }
  if (!resumed && state.stage !== 'new') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const caption = socialCaption(job.title, job.description);
  if (caption.length > LINE_TEXT_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  if (!tokenNetworkEnabled('line', job.userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const row = await db.account.findFirst({ where: { userId: job.userId, provider: LINE_PROVIDER, providerAccountId: job.channelId },
    select: { access_token: true } });
  if (!row?.access_token) throw new SocialApiError('auth');
  let token: string;
  try { token = openLineToken(job.userId, job.channelId, row.access_token); } catch { throw new SocialApiError('auth'); }

  // Links must be https (TLS 1.2+), the video mp4 up to 200 MB, the preview JPEG or PNG up to 1 MB.
  const path = localPathFromUrl(job.videoUrl);
  if (!path || !job.videoUrl.startsWith('https://')) throw new SocialApiError('rejected', false, false, 'file_missing');
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  if (!path.endsWith('.mp4')) throw new SocialApiError('rejected', false, false, 'video_format');
  if (size > LINE_VIDEO_BYTES) throw new SocialApiError('rejected', false, false, 'line_video_too_large');
  const preview = await thumbnail(job.videoUrl);
  if (!preview || preview.size > LINE_PREVIEW_BYTES) throw new SocialApiError('rejected', false, false, 'line_preview_missing');
  // A post without a title and description is the video alone: LINE refuses an empty text message.
  const messages: LineMessage[] = [
    { type: 'video', originalContentUrl: job.videoUrl, previewImageUrl: preview.url },
    ...(caption ? [{ type: 'text', text: caption } as const] : []),
  ];

  if (!resumed) await persist({ stage: 'publishing', startedAt: new Date(now).toISOString(), retryKey: randomUUID() });
  try {
    const sent = await broadcastLine(token, messages, state.retryKey!, fetcher);
    return await persist({ stage: 'published', remoteId: sent.requestId, externalUrl: null });
  } catch (error) {
    const known = lineDeliveryError(error);
    if (known.code === 'network') {
      // The key stays: the next attempt repeats the same broadcast. After the last one the owner checks LINE.
      if ((job.retryCount ?? 0) >= 3) throw new SocialApiError('network', false, true, 'unknown_delivery');
      throw known;
    }
    // A definite refusal: nothing was sent, a later attempt starts with a new key.
    await persist({ stage: 'new', retryKey: undefined, startedAt: undefined });
    throw known;
  }
}
