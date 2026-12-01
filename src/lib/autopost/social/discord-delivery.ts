/**
 * Scheduled delivery of app posts to a Discord channel webhook: new -> publishing (one multipart request) -> published.
 * The file is fitted under the upload limit first; the step is saved before the request. A definite refusal starts
 * over; a lost answer is reported and never resent.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { z } from 'zod';
import { db } from '@/server/db';
import { localPathFromUrl, probeVideoSeconds } from '../media';
import { SocialApiError } from './api';
import { characters, socialCaption } from './caption';
import { discordEnabled } from './config';
import type { Delivery } from './delivery';
import { openToken, sealToken } from './security';
import { DISCORD_CONTENT_LIMIT, DISCORD_FILE_BYTES, DiscordApiError, discordMessageUrl, sendDiscordVideo } from './discord-webhook';
import { discordPlan, transcodeForDiscord } from './discord-video';

export const DISCORD_PROVIDER = 'autopost_discord';
const TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

export interface DiscordJob { userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

/** What the Account row keeps, sealed to the person and channel: the webhook and where its messages land. */
const Stored = z.object({
  id: z.string().regex(/^\d{15,22}$/), token: z.string().regex(/^[A-Za-z0-9_-]{30,100}$/),
  channelId: z.string().regex(/^\d{15,22}$/), guildId: z.string().regex(/^\d{15,22}$/).nullable(),
}).strict();
export type StoredDiscordWebhook = z.infer<typeof Stored>;
const context = (userId: string, channelKey: string) => `${userId}:discord:${channelKey}:webhook`;

export function sealDiscordWebhook(userId: string, channelKey: string, hook: StoredDiscordWebhook): string {
  return sealToken(JSON.stringify(Stored.parse(hook)), context(userId, channelKey));
}
export function openDiscordWebhook(userId: string, channelKey: string, sealed: string): StoredDiscordWebhook {
  return Stored.parse(JSON.parse(openToken(sealed, context(userId, channelKey))));
}

/**
 * Maps a Discord answer. 429: rate limited (retry_after); 404 and 401: the webhook was deleted or its token reset, so
 * the channel needs a new URL; 413: the file is over the server's limit. Other 4xx refuse the message.
 * A 5xx or a lost answer may have posted it.
 */
export function discordDeliveryError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof DiscordApiError) {
    const { status, code } = error;
    if (status === 429) return new SocialApiError('quota', true, false, 'discord_rate_limit');
    if (status === 404 || status === 401) return new SocialApiError('auth', false, false, 'discord_webhook_gone');
    if (status === 413 || code === 40005) return new SocialApiError('rejected', false, false, 'discord_file_too_large');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `discord_${status}${code ? '_' + code : ''}`);
  }
  return new SocialApiError('network', false, true, 'unknown_delivery');
}

type Media = { probe: (path: string) => Promise<number | null>; transcode: typeof transcodeForDiscord };
const media: Media = { probe: probeVideoSeconds, transcode: transcodeForDiscord };

export async function advanceDiscordDelivery(state: Delivery, job: DiscordJob, save: (state: Delivery) => Promise<void>,
  tools: Media = media): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The message was sent and the answer lost: the owner checks the channel before retrying.
  if (state.stage !== 'new') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const content = socialCaption(job.title, job.description);
  if (characters(content) > DISCORD_CONTENT_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  if (!discordEnabled(job.userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId: job.userId, provider: DISCORD_PROVIDER, providerAccountId: job.channelId };
  const row = await db.account.findFirst({ where: owner, select: { id: true, access_token: true } });
  if (!row?.access_token) throw new SocialApiError('auth');
  let hook: StoredDiscordWebhook;
  try { hook = openDiscordWebhook(job.userId, job.channelId, row.access_token); } catch { throw new SocialApiError('auth'); }

  const path = localPathFromUrl(job.videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  let file = { path, type: TYPES[ext] ?? 'video/mp4', filename: 'video.' + (TYPES[ext] ? ext : 'mp4') };
  let cleanup: (() => Promise<unknown>) | null = null;

  try {
    const plan = discordPlan(size, size > DISCORD_FILE_BYTES ? await tools.probe(path) : null);
    if (plan.action === 'too_large') throw new SocialApiError('rejected', false, false, 'discord_file_too_large');
    if (plan.action === 'transcode') {
      // Re-encoding happens before the step is saved: a worker that loses its lease meanwhile has sent nothing.
      let fitted;
      try { fitted = await tools.transcode(path, plan); } catch { throw new SocialApiError('rejected', false, false, 'discord_transcode_failed'); }
      cleanup = fitted.cleanup;
      if (fitted.size > DISCORD_FILE_BYTES || fitted.size === 0) throw new SocialApiError('rejected', false, false, 'discord_file_too_large');
      file = { path: fitted.path, type: 'video/mp4', filename: 'video.mp4' };
    }
    const blob = await openAsBlob(file.path, { type: file.type });

    // The channel may have been disconnected or the network closed while the file was prepared; never post then.
    if (!discordEnabled(job.userId) || !await db.account.findFirst({ where: { ...owner, id: row.id }, select: { id: true } })) {
      throw new SocialApiError('auth');
    }
    await persist({ stage: 'publishing', startedAt: new Date().toISOString() });
    try {
      const sent = await sendDiscordVideo({ id: hook.id, token: hook.token }, content, blob, file.filename);
      return await persist({ stage: 'published', remoteId: sent.messageId,
        externalUrl: discordMessageUrl(hook.guildId, sent.channelId, sent.messageId) });
    } catch (error) {
      const known = discordDeliveryError(error);
      if (known.uncertain) throw known;
      // A definite answer: nothing was posted, so the step may start over.
      await persist({ stage: 'new' });
      throw known;
    }
  } finally {
    await cleanup?.();
  }
}
