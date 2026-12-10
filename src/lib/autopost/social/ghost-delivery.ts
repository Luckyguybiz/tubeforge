/**
 * Scheduled delivery to a Ghost site: new (upload the video) -> processing -> publishing (create the post) -> published.
 * An upload creates no post, so a refused or lost upload is simply repeated; the uploaded address is saved before the
 * post is created, and a post request whose answer is lost is reported, never resent. The post links to Ghost's copy
 * of the video, so our file is released after publication as usual.
 */
import { stat } from 'node:fs/promises';
import { z } from 'zod';
import { db } from '@/server/db';
import { localPathFromUrl, publicThumbnail } from '../media';
import { SocialApiError } from './api';
import { postHeadline } from './caption';
import { tokenNetworkEnabled } from './config';
import type { Delivery } from './delivery';
import { createGhostPost, GhostApiError, ghostHttps, ghostPostHtml, parseGhostSiteUrl, uploadGhostMedia, type GhostKey,
  type GhostSend } from './ghost-api';
import { openToken, sealToken } from './security';
import { tokenProvider } from './token-channel';

export const GHOST_PROVIDER = tokenProvider('GHOST');
const TYPES: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm' };

export interface GhostJob { userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

const Stored = z.object({
  base: z.string().max(400), id: z.string().regex(/^[a-f0-9]{24}$/), secret: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export type StoredGhost = z.infer<typeof Stored>;
const context = (userId: string, channelKey: string) => `${userId}:ghost:${channelKey}:admin-key`;

export function sealGhostKey(userId: string, channelKey: string, value: StoredGhost): string {
  return sealToken(JSON.stringify(Stored.parse(value)), context(userId, channelKey));
}
export function openGhostKey(userId: string, channelKey: string, sealed: string): StoredGhost {
  return Stored.parse(JSON.parse(openToken(sealed, context(userId, channelKey))));
}

/**
 * Maps a site answer. 401 and 403: the key was deleted or regenerated; 413: over the site's upload limit (Ghost(Pro)
 * plans allow 5 MB to 1 GB); 415: a format Ghost does not take; 429: try later. A site that now resolves to a private
 * address is refused for good. `creating` marks the post request, whose lost answer may have published it.
 */
export function ghostDeliveryError(error: unknown, creating: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof GhostApiError) {
    const { status, type } = error;
    if (status === 401 || status === 403) return new SocialApiError('auth', false, false, 'ghost_key_invalid');
    if (status === 413 || type === 'RequestEntityTooLargeError') return new SocialApiError('rejected', false, false, 'ghost_file_too_large');
    if (status === 415 || type === 'UnsupportedMediaTypeError') return new SocialApiError('rejected', false, false, 'ghost_video_format');
    if (status === 429) return new SocialApiError('quota', true, false, 'ghost_rate_limit');
    if (status >= 500 || type === 'invalid_response') {
      return creating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true, false, 'ghost_unreachable');
    }
    return new SocialApiError('rejected', false, false, `ghost_http_${status}`);
  }
  if ((error as { code?: unknown } | null)?.code === 'EBLOCKED' || (error instanceof Error && error.message === 'Unsafe Ghost address')) {
    return new SocialApiError('rejected', false, false, 'ghost_address_blocked');
  }
  return creating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true, false, 'ghost_unreachable');
}

export async function advanceGhostDelivery(state: Delivery, job: GhostJob, save: (state: Delivery) => Promise<void>,
  send: GhostSend = ghostHttps, thumbnail: typeof publicThumbnail = publicThumbnail): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The post was requested and the answer lost: the owner checks the site before retrying.
  if (state.stage !== 'new' && state.stage !== 'processing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (!tokenNetworkEnabled('ghost', job.userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const row = await db.account.findFirst({ where: { userId: job.userId, provider: GHOST_PROVIDER, providerAccountId: job.channelId },
    select: { access_token: true } });
  if (!row?.access_token) throw new SocialApiError('auth');
  let stored: StoredGhost;
  try { stored = openGhostKey(job.userId, job.channelId, row.access_token); } catch { throw new SocialApiError('auth'); }
  // The stored address is checked again: only a sealed value we wrote can be here, but the rules may have tightened.
  const base = parseGhostSiteUrl(stored.base);
  if (!base) throw new SocialApiError('auth');
  const key: GhostKey = { id: stored.id, secret: stored.secret };

  if (state.stage === 'new' || !state.uploaded) {
    const path = localPathFromUrl(job.videoUrl);
    if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
    let size: number;
    try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
    if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
    const ext = path.split('.').pop()?.toLowerCase() ?? '';
    if (!TYPES[ext]) throw new SocialApiError('rejected', false, false, 'video_format');
    const frame = await thumbnail(job.videoUrl);
    let uploaded;
    try {
      uploaded = await uploadGhostMedia(base, key, { path, size, filename: 'video.' + ext, type: TYPES[ext] },
        frame ? { path: frame.path, size: frame.size, filename: 'thumbnail.jpg', type: 'image/jpeg' } : null, send);
    } catch (error) { throw ghostDeliveryError(error, false); }
    await persist({ stage: 'processing', startedAt: new Date().toISOString(), uploaded });
  }

  const video = state.uploaded!;
  await persist({ stage: 'publishing' });
  try {
    // Without a title, the first line of the description is the post title (checked when the post was scheduled).
    const text = postHeadline(job.title, job.description);
    const post = await createGhostPost(base, key, { title: text.title, html: ghostPostHtml(text.description, video) }, send);
    return await persist({ stage: 'published', remoteId: post.id, externalUrl: post.url });
  } catch (error) {
    const known = ghostDeliveryError(error, true);
    if (known.uncertain) throw known;
    // Nothing was created. A passing limit keeps the upload; a refusal starts over so the post can be retried.
    await persist(known.retryable ? { stage: 'processing' } : { stage: 'new', uploaded: undefined });
    throw known;
  }
}
