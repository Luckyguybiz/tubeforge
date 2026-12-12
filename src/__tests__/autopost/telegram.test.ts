// @vitest-environment node
import { createHash, createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkTelegramChannel, TelegramBot, TelegramError, telegramLoginUrl, telegramPermalink, telegramStudioConfig, verifyTelegramLogin,
} from '@/lib/autopost/social/telegram';

const botToken = '123456:' + 'A'.repeat(35);
function signed(fields: Record<string, string | number>, token = botToken) {
  const check = Object.keys(fields).sort().map(key => key + '=' + fields[key]).join('\n');
  const hash = createHmac('sha256', createHash('sha256').update(token).digest()).update(check).digest('hex');
  return Buffer.from(JSON.stringify({ ...fields, hash })).toString('base64');
}
const now = Date.UTC(2026, 11, 1, 12);
const fresh = { id: 42, first_name: 'Nik', username: 'nik', auth_date: now / 1000 - 30 };

afterEach(() => { vi.unstubAllEnvs(); });

describe('Telegram login', () => {
  it('accepts a fresh login signed with the bot token, including unknown signed fields', () => {
    expect(verifyTelegramLogin(signed({ ...fresh, allows_write_to_pm: 'true' }), botToken, now)).toEqual({ id: 42, name: 'Nik', username: 'nik' });
  });
  it('rejects another bot, a changed field and an old login', () => {
    expect(() => verifyTelegramLogin(signed(fresh, '999:' + 'B'.repeat(35)), botToken, now)).toThrow();
    const forged = JSON.parse(Buffer.from(signed(fresh), 'base64').toString());
    forged.id = 43;
    expect(() => verifyTelegramLogin(Buffer.from(JSON.stringify(forged)).toString('base64'), botToken, now)).toThrow();
    expect(() => verifyTelegramLogin(signed({ ...fresh, auth_date: now / 1000 - 3600 }), botToken, now)).toThrow('expired');
    expect(() => verifyTelegramLogin('not base64 at all!!', botToken, now)).toThrow();
  });
  it('sends people to Telegram with the studio as the only return address', () => {
    const url = new URL(telegramLoginUrl('123456', 'https://tubeforge.co/autopost/studio?view=channels&platform=telegram'));
    expect(url.origin).toBe('https://oauth.telegram.org');
    expect(url.searchParams.get('bot_id')).toBe('123456');
    expect(url.searchParams.get('origin')).toBe('https://tubeforge.co');
    // Telegram Bot Developer ToS 4.3: the bot never writes to the person, so the sign-in does not ask for that right.
    expect(url.searchParams.has('request_access')).toBe(false);
    expect([...url.searchParams.keys()].sort()).toEqual(['bot_id', 'origin', 'return_to']);
  });
});

describe('Telegram access', () => {
  it('is limited to testers and requires a valid bot token', () => {
    vi.stubEnv('AUTH_SECRET', 'x'.repeat(40));
    vi.stubEnv('AUTOPOST_TELEGRAM_BOT_TOKEN', botToken);
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
    expect(telegramStudioConfig('owner')).toEqual({ botToken, botId: '123456' });
    expect(telegramStudioConfig('stranger')).toBeNull();
    vi.stubEnv('AUTOPOST_TELEGRAM_BOT_TOKEN', 'broken');
    expect(telegramStudioConfig('owner')).toBeNull();
  });
});

describe('channel rights', () => {
  const channel = { id: -1001234, type: 'channel', title: 'Demo', username: 'demo_channel' };
  const bot = (owner: object, self: object) => ({
    chat: vi.fn().mockResolvedValue(channel),
    member: vi.fn().mockImplementation(async (_chat: number, user: number) => user === 42 ? { user: { id: 42 }, ...owner } : { user: { id: 123456 }, ...self }),
  });
  it('requires the person to run the channel and the bot to post in it', async () => {
    await expect(checkTelegramChannel(bot({ status: 'creator' }, { status: 'administrator', can_post_messages: true }), '@demo_channel', 42, 123456))
      .resolves.toEqual({ chatId: -1001234, title: 'Demo', username: 'demo_channel' });
    await expect(checkTelegramChannel(bot({ status: 'member' }, { status: 'administrator', can_post_messages: true }), '@demo_channel', 42, 123456)).rejects.toThrow('owner_not_admin');
    await expect(checkTelegramChannel(bot({ status: 'administrator', can_post_messages: false }, { status: 'administrator', can_post_messages: true }), '@demo_channel', 42, 123456)).rejects.toThrow('owner_not_admin');
    await expect(checkTelegramChannel(bot({ status: 'creator' }, { status: 'administrator', can_post_messages: false }), '@demo_channel', 42, 123456)).rejects.toThrow('bot_not_admin');
  });
  it('refuses groups', async () => {
    const group = { chat: vi.fn().mockResolvedValue({ ...channel, type: 'supergroup' }), member: vi.fn() };
    await expect(checkTelegramChannel(group, '@demo_channel', 42, 123456)).rejects.toThrow('not_a_channel');
    expect(group.member).not.toHaveBeenCalled();
  });
  it('builds links only for public channels', () => {
    expect(telegramPermalink('demo_channel', 7)).toBe('https://t.me/demo_channel/7');
    expect(telegramPermalink(null, 7)).toBeNull();
  });
});

describe('Bot API client', () => {
  const reply = (body: object, status = 200) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  it('never lets the token reach an error message', async () => {
    const fetcher = reply({ ok: false, error_code: 403, description: 'Forbidden: bot is not a member' }, 403);
    const error = await new TelegramBot(botToken, fetcher).chat('@demo_channel').catch(e => e);
    expect(error).toBeInstanceOf(TelegramError);
    expect(error.kind).toBe('forbidden');
    expect(String(error.message)).not.toContain(botToken);
  });
  it('marks a lost send as uncertain and a refused send as definite', async () => {
    const lost = vi.fn().mockRejectedValue(new Error('socket hang up'));
    const uncertain = await new TelegramBot(botToken, lost).sendVideo(-1001, new Blob(['x'], { type: 'video/mp4' }), 'video.mp4', '').catch(e => e);
    expect(uncertain.definite).toBe(false);
    const refused = await new TelegramBot(botToken, reply({ ok: false, error_code: 400, description: 'Bad Request: wrong file' }, 400))
      .sendVideo(-1001, new Blob(['x'], { type: 'video/mp4' }), 'video.mp4', '').catch(e => e);
    expect(refused.definite).toBe(true);
  });
  it('checks that the receipt belongs to the requested channel', async () => {
    const fetcher = reply({ ok: true, result: { message_id: 9, chat: { id: -1001 } } });
    await expect(new TelegramBot(botToken, fetcher).sendVideo(-1001, new Blob(['x']), 'video.mp4', 'Hi')).resolves.toBe(9);
    const other = reply({ ok: true, result: { message_id: 9, chat: { id: -1002 } } });
    await expect(new TelegramBot(botToken, other).sendVideo(-1001, new Blob(['x']), 'video.mp4', 'Hi')).rejects.toBeInstanceOf(TelegramError);
  });
  it('refuses channel references that are not a name or numeric ID', async () => {
    const fetcher = vi.fn();
    await expect(new TelegramBot(botToken, fetcher).chat('../getUpdates')).rejects.toBeInstanceOf(TelegramError);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
