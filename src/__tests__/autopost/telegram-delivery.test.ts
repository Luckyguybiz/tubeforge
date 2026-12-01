// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { SocialApiError } from '@/lib/autopost/social/api';
import type { Delivery } from '@/lib/autopost/social/delivery';
import { TelegramError } from '@/lib/autopost/social/telegram';
import { advanceTelegramDelivery } from '@/lib/autopost/social/telegram-delivery';

const channel = { chatId: -1001234, title: 'Demo', username: 'demo_channel', ownerId: 42 };
const video = { blob: new Blob(['x'], { type: 'video/mp4' }), size: 1000, filename: 'video.mp4' };
type Bot = Parameters<typeof advanceTelegramDelivery>[3];
let bot: { [K in keyof Bot]: ReturnType<typeof vi.fn<Bot[K]>> };
let saved: Delivery[];
const save = async (state: Delivery) => { saved.push(state); };
const input = (over: Partial<Parameters<typeof advanceTelegramDelivery>[1]> = {}) => ({
  channel, botId: 123456, caption: 'Новый ролик', openVideo: async () => video, ...over,
});
const fresh: Delivery = { platform: 'telegram', stage: 'new' };

beforeEach(() => {
  saved = [];
  bot = {
    chat: vi.fn().mockResolvedValue({ id: -1001234, type: 'channel', title: 'Demo', username: 'demo_channel' }),
    member: vi.fn().mockImplementation(async (_chat: number, user: number) => user === 42
      ? { user: { id: 42 }, status: 'creator' } : { user: { id: 123456 }, status: 'administrator', can_post_messages: true }),
    sendVideo: vi.fn().mockResolvedValue(77),
  };
});

it('records the claim before sending and the receipt after', async () => {
  const result = await advanceTelegramDelivery(fresh, input(), save, bot);
  expect(saved.map(state => state.stage)).toEqual(['publishing', 'published']);
  expect(result).toMatchObject({ stage: 'published', remoteId: '77', externalUrl: 'https://t.me/demo_channel/77' });
  expect(bot.sendVideo).toHaveBeenCalledWith(-1001234, video.blob, 'video.mp4', 'Новый ролик');
});

it('never sends again after a send without a receipt', async () => {
  bot.sendVideo.mockRejectedValueOnce(new TelegramError('network', false));
  const error = await advanceTelegramDelivery(fresh, input(), save, bot).catch(e => e);
  expect(error).toBeInstanceOf(SocialApiError);
  expect(error.uncertain).toBe(true);
  expect(saved.map(state => state.stage)).toEqual(['publishing']);
  await expect(advanceTelegramDelivery(saved[0], input(), save, bot)).rejects.toMatchObject({ uncertain: true });
  expect(bot.sendVideo).toHaveBeenCalledTimes(1);
});

it('returns to a fresh state after Telegram refuses the video', async () => {
  bot.sendVideo.mockRejectedValueOnce(new TelegramError('rejected', true, 'Bad Request: wrong file'));
  await expect(advanceTelegramDelivery(fresh, input(), save, bot)).rejects.toMatchObject({ code: 'rejected', uncertain: false });
  expect(saved.at(-1)?.stage).toBe('new');
});

it('marks the channel for reconnection when rights were removed and sends nothing', async () => {
  bot.member.mockResolvedValue({ user: { id: 42 }, status: 'left' });
  await expect(advanceTelegramDelivery(fresh, input(), save, bot)).rejects.toMatchObject({ code: 'auth' });
  expect(bot.sendVideo).not.toHaveBeenCalled();
  expect(saved).toEqual([]);
});

it('refuses oversized files and long captions before any request', async () => {
  await expect(advanceTelegramDelivery(fresh, input({ openVideo: async () => ({ ...video, size: 60 * 1024 * 1024 }) }), save, bot))
    .rejects.toMatchObject({ code: 'rejected', providerCode: 'telegram_video_too_large' });
  await expect(advanceTelegramDelivery(fresh, input({ caption: 'я'.repeat(1025) }), save, bot)).rejects.toMatchObject({ providerCode: 'caption_too_long' });
  await expect(advanceTelegramDelivery(fresh, input({ openVideo: async () => null }), save, bot)).rejects.toMatchObject({ code: 'rejected' });
  expect(bot.sendVideo).not.toHaveBeenCalled();
});
