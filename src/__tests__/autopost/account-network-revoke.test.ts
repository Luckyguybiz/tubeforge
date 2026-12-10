// @vitest-environment node
/**
 * Account deletion ends every channel grant that a network lets us revoke, the way disconnecting that one channel
 * does: X, VK, Bluesky, Mastodon, PeerTube, Lemmy and Blogger grants are revoked at the network one channel at a
 * time, then their rows go. A network that fails or refuses does not keep the account. YouTube, TikTok and Instagram
 * keep their account-wide revocation and are not revoked twice. Database, networks and billing are mocked.
 */
import type { ChannelPlatform } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sealToken } from '@/lib/autopost/social/security';

type Row = {
  id: string; userId: string; provider: string; providerAccountId: string;
  refresh_token: string | null; access_token: string | null; id_token: string | null;
};
type Where = {
  userId?: string; provider?: string | { in: string[] }; providerAccountId?: string | { not: string };
  refresh_token?: { not: null }; id?: { in: string[] };
};
type Revoke = (userId: string, channelId: string) => Promise<boolean>;

const m = vi.hoisted(() => ({
  rows: [] as Row[],
  rowsAtUserDelete: null as string[] | null,
  channels: [] as { id: string; userId: string; title: string; platform: string }[],
  x: vi.fn(), vk: vi.fn(), bluesky: vi.fn(), mastodon: vi.fn(), peertube: vi.fn(), lemmy: vi.fn(),
  bloggerToken: vi.fn(), google: vi.fn(), social: vi.fn(),
  audit: vi.fn(), userDelete: vi.fn(), channelDelete: vi.fn(), accountDelete: vi.fn(), log: vi.fn(),
}));

function matches(row: Row, where: Where) {
  if (where.userId && row.userId !== where.userId) return false;
  if (typeof where.provider === 'string' && row.provider !== where.provider) return false;
  if (where.provider && typeof where.provider === 'object' && !where.provider.in.includes(row.provider)) return false;
  if (typeof where.providerAccountId === 'string' && row.providerAccountId !== where.providerAccountId) return false;
  if (where.providerAccountId && typeof where.providerAccountId === 'object' && row.providerAccountId === where.providerAccountId.not) return false;
  if (where.refresh_token && row.refresh_token === null) return false;
  if (where.id && !where.id.in.includes(row.id)) return false;
  return true;
}

vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(async () => undefined) }));
vi.mock('@/lib/logger', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  createLogger: () => ({ debug: m.log, info: m.log, warn: m.log, error: m.log }),
}));
vi.mock('@/server/db', () => ({ db: {
  user: {
    findUnique: vi.fn(async () => ({
      id: 'u1', email: null, plan: 'FREE', stripeId: null, referralEarnings: 0,
      _count: { payouts: 0, ownedTeams: 0, channels: m.channels.length, uploadJobs: 0 },
    })),
    delete: m.userDelete,
  },
  uploadJob: { count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
  apiKey: { updateMany: vi.fn(async () => ({ count: 1 })) },
  auditLog: { create: m.audit },
  verificationToken: { deleteMany: vi.fn(async () => ({ count: 0 })) },
  channel: {
    findMany: vi.fn(async ({ where }: { where: { userId: string; platform?: { in: string[] } } }) =>
      m.channels.filter(c => c.userId === where.userId && (!where.platform || where.platform.in.includes(c.platform)))),
    findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) =>
      m.channels.find(c => c.id === where.id && c.userId === where.userId) ?? null),
    delete: m.channelDelete,
  },
  account: {
    findMany: vi.fn(async ({ where }: { where: Where }) => m.rows.filter(r => matches(r, where))),
    deleteMany: m.accountDelete,
  },
} }));

// The networks: each revocation is mocked where it would leave the server. Blogger keeps its real shared-grant rule.
vi.mock('@/lib/autopost/social/x-delivery', async (original) => ({ ...(await original<Record<string, unknown>>()), revokeXGrant: m.x }));
vi.mock('@/lib/autopost/social/vk-delivery', async (original) => ({ ...(await original<Record<string, unknown>>()), revokeVkGrant: m.vk }));
vi.mock('@/lib/autopost/social/bluesky-session', async (original) => ({ ...(await original<Record<string, unknown>>()), revokeBlueskyGrant: m.bluesky }));
vi.mock('@/lib/autopost/social/mastodon-instance-delivery', async (original) => ({ ...(await original<Record<string, unknown>>()), revokeMastodonGrant: m.mastodon }));
vi.mock('@/lib/autopost/social/peertube-delivery', async (original) => ({ ...(await original<Record<string, unknown>>()), revokePeertubeGrant: m.peertube }));
vi.mock('@/lib/autopost/social/lemmy-delivery', async (original) => ({ ...(await original<Record<string, unknown>>()), revokeLemmyGrant: m.lemmy }));
vi.mock('@/lib/autopost/social/blogger-oauth', async (original) => ({ ...(await original<Record<string, unknown>>()), revokeBloggerToken: m.bloggerToken }));
vi.mock('@/lib/autopost/youtube-connect', async (original) => ({ ...(await original<Record<string, unknown>>()), revokeGoogleToken: m.google }));
vi.mock('@/lib/autopost/social/revoke', () => ({ revokeSocialToken: m.social }));
vi.mock('@/lib/autopost/billing/entitlement', async (original) => ({ ...(await original<Record<string, unknown>>()), activeSubscriptions: vi.fn(async () => []) }));
vi.mock('@/lib/autopost/billing/stripe', async (original) => ({ ...(await original<Record<string, unknown>>()), cancelWebSubscriptionsForDeletion: vi.fn(async () => 0) }));
vi.mock('@/lib/autopost/media', async (original) => ({ ...(await original<Record<string, unknown>>()), removeUserMedia: vi.fn(async () => undefined) }));
vi.mock('@/lib/autopost/release-media', async (original) => ({ ...(await original<Record<string, unknown>>()), releaseChannelMedia: vi.fn(async () => undefined) }));

const { deleteAccount, disconnectChannel } = await import('@/lib/autopost/account');

const who = { userId: 'u1', apiKeyId: 'key_1', ip: '127.0.0.1', userAgent: null };

function addChannel(id: string, platform: ChannelPlatform) {
  m.channels.push({ id, userId: 'u1', title: id, platform });
}
function grant(platform: ChannelPlatform, channelId: string, tokens: Partial<Row> = {}): Row {
  return {
    id: 'row-' + channelId, userId: 'u1', provider: 'autopost_' + platform.toLowerCase(), providerAccountId: channelId,
    refresh_token: null, access_token: null, id_token: null, ...tokens,
  };
}
const bloggerRefresh = (token: string, channelId: string) => sealToken(token, `u1:blogger:${channelId}:refresh`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'account-network-revoke-test-secret-0123456789');
  m.rows = [];
  m.channels = [];
  m.rowsAtUserDelete = null;
  // A network revokes only a grant whose row still exists when it is asked (Mastodon reads it, for one).
  const present: Revoke = async (_userId, channelId) => m.rows.some(r => r.providerAccountId === channelId);
  for (const revoke of [m.x, m.vk, m.bluesky, m.mastodon, m.peertube, m.lemmy]) revoke.mockImplementation(present);
  m.bloggerToken.mockResolvedValue(true);
  m.google.mockResolvedValue(true);
  m.social.mockResolvedValue(true);
  m.audit.mockResolvedValue({});
  m.channelDelete.mockResolvedValue({});
  m.accountDelete.mockImplementation(async ({ where }: { where: Where }) => {
    const before = m.rows.length;
    m.rows = m.rows.filter(r => !matches(r, where));
    return { count: before - m.rows.length };
  });
  m.userDelete.mockImplementation(async () => {
    m.rowsAtUserDelete = m.rows.map(r => r.provider);
    m.rows = m.rows.filter(r => r.userId !== 'u1');
    return {};
  });
});
afterEach(() => vi.unstubAllEnvs());

describe('account deletion', () => {
  it('revokes X, VK, Bluesky, Mastodon, PeerTube and Lemmy grants at the network before the user row goes', async () => {
    const networks = [
      ['X', 'x1', m.x], ['VK', 'vk1', m.vk], ['BLUESKY', 'bs1', m.bluesky], ['MASTODON', 'mastodon.social:9', m.mastodon],
      ['PEERTUBE', 'video.example:3', m.peertube], ['LEMMY', 'lemmy.example:4', m.lemmy],
    ] as const;
    for (const [platform, id] of networks) {
      addChannel(id, platform);
      m.rows.push(grant(platform, id, { access_token: 'sealed-' + id }));
    }
    // YouTube and TikTok keep their account-wide revocation, once each.
    addChannel('yt1', 'YOUTUBE');
    m.rows.push({ ...grant('YOUTUBE', 'yt1', { refresh_token: 'yt-refresh' }), provider: 'google' });
    addChannel('tt1', 'TIKTOK');
    m.rows.push(grant('TIKTOK', 'tt1', { access_token: 'sealed-tt1' }));

    const result = await deleteAccount(who, 'en');

    expect(result.channels).toBe(8);
    for (const [, id, revoke] of networks) {
      expect(revoke).toHaveBeenCalledTimes(1);
      expect(revoke).toHaveBeenCalledWith('u1', id, expect.objectContaining({ access_token: 'sealed-' + id }));
      expect(revoke.mock.invocationCallOrder[0]).toBeGreaterThan(m.audit.mock.invocationCallOrder[0]);
      expect(revoke.mock.invocationCallOrder[0]).toBeLessThan(m.userDelete.mock.invocationCallOrder[0]);
      await expect(revoke.mock.results[0].value).resolves.toBe(true);
    }
    expect(m.google).toHaveBeenCalledTimes(1);
    expect(m.google).toHaveBeenCalledWith('yt-refresh');
    expect(m.social).toHaveBeenCalledTimes(1);
    // The network grant rows are gone before the user row; Google and TikTok go with the user row as before.
    expect(m.rowsAtUserDelete?.sort()).toEqual(['autopost_tiktok', 'google']);
    expect(m.userDelete).toHaveBeenCalledWith({ where: { id: 'u1' } });
    expect(m.log).toHaveBeenCalledWith('Account deleted from the app', expect.objectContaining({ networkChannels: 6, networkRevoked: 6 }));
  });

  it('revokes a Google grant shared by two blogs once, with its last blog, and a blog with its own grant too', async () => {
    for (const id of ['blog-a', 'blog-b']) {
      addChannel(id, 'BLOGGER');
      m.rows.push(grant('BLOGGER', id, { refresh_token: bloggerRefresh('shared-google-refresh', id) }));
    }
    addChannel('blog-c', 'BLOGGER');
    m.rows.push(grant('BLOGGER', 'blog-c', { refresh_token: bloggerRefresh('own-google-refresh', 'blog-c') }));

    await deleteAccount(who, 'en');

    expect(m.bloggerToken.mock.calls.map(call => call[0]).sort()).toEqual(['own-google-refresh', 'shared-google-refresh']);
    expect(m.bloggerToken.mock.invocationCallOrder.every(order => order < m.userDelete.mock.invocationCallOrder[0])).toBe(true);
    // Blogger is its own grant: the YouTube revocation is not used for it.
    expect(m.google).not.toHaveBeenCalled();
    expect(m.rowsAtUserDelete).toEqual([]);
    expect(m.log).toHaveBeenCalledWith('Account deleted from the app', expect.objectContaining({ networkChannels: 3, networkRevoked: 2 }));
  });

  it('deletes the account when a network fails or refuses, and logs counts only', async () => {
    for (const [platform, id] of [['X', 'x1'], ['VK', 'vk1'], ['BLUESKY', 'bs1']] as const) {
      addChannel(id, platform);
      m.rows.push(grant(platform, id, { access_token: 'sealed-token-' + id }));
    }
    m.x.mockRejectedValue(new Error('network down'));
    m.vk.mockResolvedValue(false);

    const result = await deleteAccount(who, 'en');

    expect(result).toMatchObject({ channels: 3, jobs: 0 });
    expect(m.bluesky).toHaveBeenCalledTimes(1);
    expect(m.userDelete).toHaveBeenCalledWith({ where: { id: 'u1' } });
    // A grant the network did not end is still removed here, as disconnecting the channel does.
    expect(m.rowsAtUserDelete).toEqual([]);
    expect(m.log).toHaveBeenCalledWith('Account deleted from the app', expect.objectContaining({ networkChannels: 3, networkRevoked: 1 }));
    expect(JSON.stringify(m.log.mock.calls)).not.toMatch(/sealed-token|network down/);
  });

  it('does not ask a network about a channel without a grant', async () => {
    addChannel('x-gone', 'X');
    addChannel('tg1', 'TELEGRAM');
    m.rows.push(grant('TELEGRAM', 'tg1', { access_token: 'sealed-tg1' }));

    await deleteAccount(who, 'en');

    expect(m.x).not.toHaveBeenCalled();
    expect(m.userDelete).toHaveBeenCalled();
    expect(m.log).toHaveBeenCalledWith('Account deleted from the app', expect.objectContaining({ networkChannels: 0, networkRevoked: 0 }));
  });
});

describe('disconnecting one channel (unchanged)', () => {
  it('revokes the grant at its network, removes it and answers revoked as before', async () => {
    addChannel('x1', 'X');
    m.rows.push(grant('X', 'x1', { access_token: 'sealed-x1' }));
    expect(await disconnectChannel(who, 'x1')).toEqual({ revoked: true, jobsRemoved: 0 });
    expect(m.x).toHaveBeenCalledWith('u1', 'x1', expect.objectContaining({ access_token: 'sealed-x1' }));
    expect(m.channelDelete).toHaveBeenCalledWith({ where: { id: 'x1' } });

    addChannel('yt1', 'YOUTUBE');
    m.rows.push({ ...grant('YOUTUBE', 'yt1', { refresh_token: 'yt-refresh' }), provider: 'google' });
    expect((await disconnectChannel(who, 'yt1')).revoked).toBe(true);
    expect(m.google).toHaveBeenCalledWith('yt-refresh');

    addChannel('ig1', 'INSTAGRAM');
    m.rows.push(grant('INSTAGRAM', 'ig1', { access_token: 'sealed-ig1' }));
    m.social.mockResolvedValueOnce(false);
    expect((await disconnectChannel(who, 'ig1')).revoked).toBe(false);
    expect(m.social).toHaveBeenCalledWith('instagram', 'u1', 'ig1', 'sealed-ig1');

    // No grant: YouTube counts as revoked, a network channel does not.
    addChannel('yt2', 'YOUTUBE');
    expect((await disconnectChannel(who, 'yt2')).revoked).toBe(true);
    addChannel('vk2', 'VK');
    expect((await disconnectChannel(who, 'vk2')).revoked).toBe(false);
    // Telegram has nothing to revoke at the network; its row is still removed.
    addChannel('tg1', 'TELEGRAM');
    m.rows.push(grant('TELEGRAM', 'tg1', { access_token: 'sealed-tg1' }));
    expect((await disconnectChannel(who, 'tg1')).revoked).toBe(false);
    expect(m.rows).toEqual([]);
  });

  it('keeps a Google grant shared by two blogs until the last blog goes', async () => {
    for (const id of ['blog-a', 'blog-b']) {
      addChannel(id, 'BLOGGER');
      m.rows.push(grant('BLOGGER', id, { refresh_token: bloggerRefresh('shared-google-refresh', id) }));
    }
    expect((await disconnectChannel(who, 'blog-a')).revoked).toBe(false);
    expect(m.bloggerToken).not.toHaveBeenCalled();
    expect((await disconnectChannel(who, 'blog-b')).revoked).toBe(true);
    expect(m.bloggerToken).toHaveBeenCalledTimes(1);
    expect(m.bloggerToken).toHaveBeenCalledWith('shared-google-refresh');
  });
});
