// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST as post } from '@/app/api/v1/autopost-web/telegram/posts/route';
import { POST as connect } from '@/app/api/v1/autopost-web/telegram/channels/route';
import { sealChannel, sealIdentity } from '@/lib/autopost/social/telegram-store';
import { eligibleRequest } from './eligible-request';

const m = vi.hoisted(() => ({
  findFirst: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), audit: vi.fn(), create: vi.fn(), read: vi.fn(), consume: vi.fn(),
  file: vi.fn(), check: vi.fn(), send: vi.fn(),
}));
vi.mock('@/server/auth', () => ({ auth: async () => ({ user: { id: 'owner' } }) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, findUnique: m.findUnique, upsert: m.upsert };
  const auditLog = { create: m.audit };
  return { db: {
    account, auditLog, verificationToken: { create: m.create, findUnique: m.read, deleteMany: m.consume },
    $transaction: async (run: (tx: unknown) => unknown) => run({ account, auditLog }),
  } };
});
vi.mock('@/lib/autopost/media', () => ({ findVideo: m.file, isFileId: () => true, mediaUrl: () => '/asset', localPathFromUrl: () => __filename }));
vi.mock('@/lib/autopost/social/telegram', async original => {
  const actual = await original<typeof import('@/lib/autopost/social/telegram')>();
  return { ...actual, checkTelegramChannel: m.check, TelegramBot: class { sendVideo = m.send; } };
});

const origin = 'https://tubeforge.co';
const accountId = 'telegram:-1001234';
const call = (route: typeof post, path: string, body: unknown) => route(eligibleRequest(origin + '/api/v1/autopost-web/telegram/' + path, { method: 'POST', headers: { origin }, body: JSON.stringify(body) }));
const prepare = (fileId = 'owned') => call(post, 'posts', { step: 'prepare', accountId, fileId, caption: 'Новый ролик' });

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'q'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_TELEGRAM_BOT_TOKEN', '123456:' + 'A'.repeat(35));
  const { TelegramError } = await vi.importActual<typeof import('@/lib/autopost/social/telegram')>('@/lib/autopost/social/telegram');
  m.send.mockImplementation(async () => 77);
  m.check.mockResolvedValue({ chatId: -1001234, title: 'Demo', username: 'demo_channel' });
  m.findFirst.mockImplementation(async ({ where }: { where: { provider: string } }) => where.provider === 'autopost_telegram_user'
    ? { providerAccountId: 'tguser:42', access_token: sealIdentity('owner', 'tguser:42', { id: 42, name: 'Nik', username: null }) }
    : { id: 'grant', providerAccountId: accountId, access_token: sealChannel('owner', accountId, { chatId: -1001234, title: 'Demo', username: 'demo_channel', ownerId: 42 }) });
  m.file.mockResolvedValue({ ext: 'mp4', size: 1000 });
  let row: { token: string; identifier: string; expires: Date } | null = null;
  m.create.mockImplementation(async ({ data }) => { row = data; });
  m.read.mockImplementation(async ({ where }) => row?.token === where.token ? row : null);
  m.consume.mockImplementation(async () => { const count = row ? 1 : 0; row = null; return { count }; });
  m.audit.mockResolvedValue({});
  void TelegramError;
});
afterEach(() => vi.unstubAllEnvs());

it('sends a video once even when confirmation is pressed twice', async () => {
  const { ticket } = await (await prepare()).json();
  const confirm = () => call(post, 'posts', { step: 'publish', confirm: true, accountId, ticket });
  const responses = await Promise.all([confirm(), confirm()]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(m.send.mock.calls[0][0]).toBe(-1001234);
  expect(m.send.mock.calls[0][3]).toBe('Новый ролик');
  expect(await responses.find(r => r.ok)!.json()).toEqual({ status: 'published', postId: '77', permalink: 'https://t.me/demo_channel/77' });
});

it('reports an unconfirmed send without allowing a blind retry', async () => {
  const { ticket } = await (await prepare()).json();
  m.send.mockRejectedValueOnce(new Error('socket hang up'));
  const first = await call(post, 'posts', { step: 'publish', confirm: true, accountId, ticket });
  expect((await first.json()).error.code).toBe('unknown_delivery');
  expect((await call(post, 'posts', { step: 'publish', confirm: true, accountId, ticket })).status).toBe(409);
  expect(m.send).toHaveBeenCalledTimes(1);
});

it('refuses videos over the bot limit before anything is sent', async () => {
  m.file.mockResolvedValue({ ext: 'mp4', size: 60 * 1024 * 1024 });
  expect((await (await prepare()).json()).error.code).toBe('telegram_video_too_large');
  expect(m.create).not.toHaveBeenCalled();
});

it('stops when the person or the bot lost channel rights', async () => {
  const { TelegramError } = await vi.importActual<typeof import('@/lib/autopost/social/telegram')>('@/lib/autopost/social/telegram');
  m.check.mockRejectedValueOnce(new TelegramError('forbidden', true, 'bot_not_admin'));
  expect((await (await prepare()).json()).error.code).toBe('channel_lost');
  expect(m.create).not.toHaveBeenCalled();
});

it('requires a Telegram sign-in and refuses a channel owned by another workspace', async () => {
  m.findFirst.mockResolvedValueOnce(null);
  expect((await (await call(connect, 'channels', { channel: '@demo_channel' })).json()).error.code).toBe('identity_required');
  m.findUnique.mockResolvedValueOnce({ userId: 'someone-else' });
  expect((await (await call(connect, 'channels', { channel: 't.me/demo_channel' })).json()).error.code).toBe('channel_taken');
  expect(m.check.mock.calls[0][1]).toBe('@demo_channel');
  expect(m.upsert).not.toHaveBeenCalled();
});

it('saves a checked channel for its owner', async () => {
  m.findUnique.mockResolvedValueOnce(null);
  const response = await call(connect, 'channels', { channel: 'demo_channel' });
  expect(await response.json()).toEqual({ accountId, title: 'Demo', username: 'demo_channel' });
  expect(m.upsert.mock.calls[0][0].create).toMatchObject({ userId: 'owner', provider: 'autopost_telegram', providerAccountId: accountId, session_state: '123456' });
  expect(m.audit).toHaveBeenCalled();
});
