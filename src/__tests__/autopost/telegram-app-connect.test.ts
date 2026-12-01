// @vitest-environment node
import { createHash, createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/v1/auth/telegram/complete/route';

const m = vi.hoisted(() => ({ create: vi.fn(), read: vi.fn(), consume: vi.fn(), key: vi.fn(), check: vi.fn(), save: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));
vi.mock('@/server/db', () => ({ db: {
  verificationToken: { create: m.create, findUnique: m.read, deleteMany: m.consume },
  apiKey: { findFirst: m.key },
} }));
vi.mock('@/lib/autopost/social/telegram-connect', () => ({ saveTelegramChannel: m.save, TelegramChannelTaken: class extends Error {} }));
vi.mock('@/lib/autopost/social/telegram', async original => {
  const actual = await original<typeof import('@/lib/autopost/social/telegram')>();
  return { ...actual, checkTelegramChannel: m.check, telegramBotName: async () => 'autopost_bot' };
});

const botToken = '123456:' + 'A'.repeat(35);
const origin = 'https://tubeforge.co';
function login(at = Math.floor(Date.now() / 1000) - 60) {
  const fields: Record<string, string | number> = { id: 42, first_name: 'Nik', auth_date: at };
  const check = Object.keys(fields).sort().map(key => key + '=' + fields[key]).join('\n');
  const hash = createHmac('sha256', createHash('sha256').update(botToken).digest()).update(check).digest('hex');
  return Buffer.from(JSON.stringify({ ...fields, hash })).toString('base64');
}
const post = (body: object, from = origin) => POST(new Request(origin + '/api/v1/auth/telegram/complete', {
  method: 'POST', headers: { origin: from, 'content-type': 'application/json' }, body: JSON.stringify(body),
}));
let state = '';

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'q'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_TELEGRAM_BOT_TOKEN', botToken);
  let row: { token: string; identifier: string; expires: Date } | null = null;
  m.create.mockImplementation(async ({ data }) => { row = data; });
  m.read.mockImplementation(async ({ where }) => row?.token === where.token ? row : null);
  m.consume.mockImplementation(async () => { const count = row ? 1 : 0; row = null; return { count }; });
  m.key.mockResolvedValue({ id: 'key' });
  m.check.mockResolvedValue({ chatId: -1001234, title: 'Demo', username: 'demo_channel' });
  m.save.mockResolvedValue('tg:-1001234');
  const { startTelegramAppConnection } = await import('@/lib/autopost/social/telegram-app-connect');
  const started = await startTelegramAppConnection({ userId: 'owner', apiKeyId: 'key', returnTo: 'autopost://channels', timezone: 'Asia/Almaty' });
  state = new URL(started.authorizationUrl).searchParams.get('state')!;
  expect(new URL(started.authorizationUrl).pathname).toBe('/autopost/telegram/connect');
});
afterEach(() => vi.unstubAllEnvs());

it('sends the person to Telegram and back to the same page', async () => {
  const body = await (await GET(new Request(origin + '/api/v1/auth/telegram/complete?state=' + state))).json();
  const loginUrl = new URL(body.loginUrl);
  expect(loginUrl.origin).toBe('https://oauth.telegram.org');
  expect(new URL(loginUrl.searchParams.get('return_to')!).searchParams.get('state')).toBe(state);
  expect(body.bot).toBe('autopost_bot');
  expect(body.cancelUrl).toBe('autopost://channels?status=error&reason=cancelled');
});

it('connects the channel once and returns to the app', async () => {
  const response = await post({ state, authResult: login(), channel: '@demo_channel' });
  expect(await response.json()).toEqual({ returnTo: 'autopost://channels?status=ok&channelId=tg%3A-1001234&count=1', title: 'Demo' });
  expect(m.save.mock.calls[0][0]).toMatchObject({ userId: 'owner', ownerId: 42, timezone: 'Asia/Almaty', via: { apiKeyId: 'key' } });
  expect((await post({ state, authResult: login(), channel: '@demo_channel' })).status).toBe(410);
  expect(m.save).toHaveBeenCalledTimes(1);
});

it('keeps the request open after a failed channel check so the person can fix it', async () => {
  const { TelegramError } = await vi.importActual<typeof import('@/lib/autopost/social/telegram')>('@/lib/autopost/social/telegram');
  m.check.mockRejectedValueOnce(new TelegramError('forbidden', true, 'bot_not_admin'));
  expect((await (await post({ state, authResult: login(), channel: '@demo_channel' })).json()).error.code).toBe('bot_not_admin');
  expect((await post({ state, authResult: login(), channel: '@demo_channel' })).status).toBe(200);
});

it('refuses other sites, forged logins and revoked app keys', async () => {
  expect((await post({ state, authResult: login(), channel: '@demo_channel' }, 'https://evil.example')).status).toBe(403);
  const forged = JSON.parse(Buffer.from(login(), 'base64').toString());
  forged.id = 7;
  expect((await (await post({ state, authResult: Buffer.from(JSON.stringify(forged)).toString('base64'), channel: '@demo_channel' })).json()).error.code).toBe('invalid_login');
  expect((await (await post({ state, authResult: login(Math.floor(Date.now() / 1000) - 3 * 3600), channel: '@demo_channel' })).json()).error.code).toBe('invalid_login');
  m.key.mockResolvedValueOnce(null);
  expect((await post({ state, authResult: login(), channel: '@demo_channel' })).status).toBe(410);
  expect(m.save).not.toHaveBeenCalled();
});
