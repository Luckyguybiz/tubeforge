import { SocialApiError } from './api';
import type { Delivery } from './delivery';
import {
  checkTelegramChannel, TELEGRAM_CAPTION_LIMIT, TELEGRAM_VIDEO_LIMIT, TelegramError, telegramPermalink,
  type TelegramBot, type TelegramChannel,
} from './telegram';

export interface TelegramDeliveryInput {
  channel: TelegramChannel & { ownerId: number };
  botId: number;
  caption: string;
  /** Opens the stored file. Returns null when it is gone. */
  openVideo: () => Promise<{ blob: Blob; size: number; filename: string } | null>;
}

function asSocialError(error: unknown, sent: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (!(error instanceof TelegramError)) return new SocialApiError('network', !sent, sent, sent ? 'unknown_delivery' : 'telegram_network');
  if (error.kind === 'rate_limited') return new SocialApiError('quota', true, false, 'telegram_rate_limited');
  if (error.kind === 'network') return new SocialApiError('network', error.definite, !error.definite, error.definite ? 'telegram_network' : 'unknown_delivery');
  if (!sent && (error.kind === 'forbidden' || error.kind === 'not_found')) return new SocialApiError('auth', false, false, 'telegram_rights');
  return new SocialApiError('rejected', false, false, 'telegram_rejected');
}

/**
 * One durable step: rights check, then a single sendVideo.
 * A send without a receipt is never repeated automatically.
 */
export async function advanceTelegramDelivery(
  state: Delivery, input: TelegramDeliveryInput,
  save: (state: Delivery) => Promise<void>, bot: Pick<TelegramBot, 'chat' | 'member' | 'sendVideo'>,
): Promise<Delivery> {
  if (state.stage === 'published') return state;
  if (state.stage !== 'new') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (Array.from(input.caption).length > TELEGRAM_CAPTION_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  try {
    // The person may have left the channel or removed the bot since it was connected.
    await checkTelegramChannel(bot, String(input.channel.chatId), input.channel.ownerId, input.botId);
  } catch (error) { throw asSocialError(error, false); }
  const video = await input.openVideo();
  if (!video) throw new SocialApiError('rejected', false, false, 'media file is missing');
  if (video.size > TELEGRAM_VIDEO_LIMIT) throw new SocialApiError('rejected', false, false, 'telegram_video_too_large');

  const startedAt = new Date().toISOString();
  await save({ ...state, stage: 'publishing', startedAt });
  let messageId: number;
  try {
    messageId = await bot.sendVideo(input.channel.chatId, video.blob, video.filename, input.caption);
  } catch (error) {
    const known = asSocialError(error, true);
    // Telegram answered with a refusal, so no message exists and a later retry is safe.
    if (!known.uncertain) await save({ ...state, stage: 'new', startedAt });
    throw known;
  }
  const published: Delivery = {
    ...state, stage: 'published', startedAt, remoteId: String(messageId),
    externalUrl: telegramPermalink(input.channel.username, messageId),
  };
  await save(published);
  return published;
}
