// @vitest-environment node
import { NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(), list: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
vi.mock('@/lib/autopost/present', () => ({ listMobileChannels: m.list }));
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect,
  AutopostError: class extends Error {
    constructor(readonly status: number, readonly code: string, message: string, readonly extra?: Record<string, unknown>) { super(message); }
  },
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: connect } = await import('@/app/api/v1/mobile/discord/connect/route');
const { GET: platforms } = await import('@/app/api/v1/mobile/platforms/route');
const { openDiscordWebhook } = await import('@/lib/autopost/social/discord-delivery');
const { AutopostError } = await import('@/lib/autopost/service');

const ID = '1187654321098765432';
const TOKEN = 'Ab_cD-' + 'x'.repeat(62);
const URL_ = `https://discord.com/api/webhooks/${ID}/${TOKEN}`;
const CHANNEL = '1187654321098765000';
const GUILD = '1187654321098760000';
const request = (body: object = { webhookUrl: URL_, timezone: 'Asia/Almaty' }) =>
  new Request('https://tubeforge.co/api/v1/mobile/discord/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const webhook = (extra: object = {}) => Response.json({ id: ID, type: 1, name: 'Clips bot', channel_id: CHANNEL, guild_id: GUILD,
  avatar: 'a'.repeat(32), token: TOKEN, application_id: null, ...extra });
const error = async (res: Response) => (await res.json()).error;
let fetcher: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_DISCORD_PUBLIC', '');
  m.user.mockResolvedValue({ userId: 'owner', apiKeyId: 'key-1' });
  m.limit.mockResolvedValue({ success: true });
  m.channel.findUnique.mockResolvedValue(null);
  m.account.findUnique.mockResolvedValue(null);
  m.reconnect.mockResolvedValue(undefined);
  m.list.mockResolvedValue([{ id: 'discord:' + CHANNEL, title: 'Clips bot', platform: 'discord', connection: 'ok' }]);
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('connecting a Discord channel webhook from the phone app', () => {
  it('stays closed to people outside the test group until AUTOPOST_DISCORD_PUBLIC=true', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    const closed = await connect(request());
    expect(closed.status).toBe(503);
    expect((await error(closed)).code).toBe('not_configured');
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'discord', available: false });
    expect(fetcher).not.toHaveBeenCalled();

    vi.stubEnv('AUTOPOST_DISCORD_PUBLIC', 'true');
    fetcher.mockResolvedValueOnce(webhook());
    expect((await connect(request())).status).toBe(200);
    expect((await (await platforms(request())).json()).platforms).toContainEqual({ platform: 'discord', available: true });
  });

  it('needs the API key and rate limits', async () => {
    m.user.mockResolvedValueOnce(NextResponse.json({ error: { code: 'unauthorized' } }, { status: 401 }));
    expect((await connect(request())).status).toBe(401);
    m.limit.mockResolvedValue({ success: false });
    expect((await connect(request())).status).toBe(429);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('refuses anything but a Discord webhook URL without calling out', async () => {
    for (const webhookUrl of ['https://evil.example/api/webhooks/1/2', `http://discord.com/api/webhooks/${ID}/${TOKEN}`,
      'http://169.254.169.254/latest/meta-data', `https://discord.com.evil.example/api/webhooks/${ID}/${TOKEN}`]) {
      const res = await connect(request({ webhookUrl }));
      expect(res.status).toBe(400);
      expect((await error(res)).code).toBe('discord_webhook_invalid');
    }
    expect((await connect(request({ webhookUrl: URL_, extra: 1 }))).status).toBe(400);
    expect((await connect(request({ webhookUrl: URL_, timezone: 'Mars/Base' }))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('checks the webhook with Discord, stores the URL sealed and returns the channel', async () => {
    fetcher.mockResolvedValueOnce(webhook());
    const res = await connect(request({ webhookUrl: `https://canary.discordapp.com/api/webhooks/${ID}/${TOKEN}`, timezone: 'Asia/Almaty' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ channel: { id: 'discord:' + CHANNEL, title: 'Clips bot', platform: 'discord', connection: 'ok' } });
    expect(fetcher.mock.calls[0][0]).toBe(`https://discord.com/api/v10/webhooks/${ID}/${TOKEN}`);

    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({
      id: 'discord:' + CHANNEL, platform: 'DISCORD', title: 'Clips bot',
      thumbnail: `https://cdn.discordapp.com/avatars/${ID}/${'a'.repeat(32)}.png?size=128` }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_discord', providerAccountId: 'discord:' + CHANNEL, token_type: 'webhook' });
    expect(JSON.stringify(m.account.upsert.mock.calls)).not.toContain(TOKEN);
    expect(openDiscordWebhook('owner', 'discord:' + CHANNEL, saved.access_token)).toEqual({ id: ID, token: TOKEN, channelId: CHANNEL, guildId: GUILD });
    expect(m.autopost).toHaveBeenCalledWith(expect.objectContaining({ create: { channelId: 'discord:' + CHANNEL, timezone: 'Asia/Almaty' } }));
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.discord.connect', target: 'discord:' + CHANNEL }) });
    expect(JSON.stringify(m.audit.mock.calls)).not.toContain(TOKEN);
    expect(m.reconnect).toHaveBeenCalledWith('discord:' + CHANNEL);
  });

  it('answers 400 for a webhook Discord does not know and 502 when Discord does not answer', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ message: 'Unknown Webhook', code: 10015 }, { status: 404 }));
    let res = await connect(request());
    expect(res.status).toBe(400);
    expect((await error(res)).code).toBe('discord_webhook_invalid');

    fetcher.mockResolvedValueOnce(webhook({ type: 2 }));
    expect((await error(await connect(request()))).code).toBe('discord_webhook_invalid');

    for (const answer of [new Response('busy', { status: 503 }), Response.json({ retry_after: 2.5 }, { status: 429 })]) {
      fetcher.mockResolvedValueOnce(answer);
      res = await connect(request());
      expect(res.status).toBe(502);
      expect((await error(res)).code).toBe('discord_webhook_unreachable');
    }
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await connect(request())).status).toBe(502);
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('refuses a channel connected to another account and passes plan limits through', async () => {
    fetcher.mockImplementation(async () => webhook());
    m.channel.findUnique.mockResolvedValueOnce({ userId: 'someone-else' });
    const taken = await connect(request());
    expect(taken.status).toBe(409);
    expect((await error(taken)).code).toBe('channel_taken');

    m.planRoom.mockRejectedValueOnce(new AutopostError(402, 'plan_limit', 'Upgrade to add more.'));
    const limited = await connect(request());
    expect(limited.status).toBe(402);
    expect((await error(limited)).code).toBe('plan_limit');
    expect(m.account.upsert).not.toHaveBeenCalled();
  });
});
