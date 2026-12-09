// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { channelGrantFromOtherApp, grantFromOtherApp } from '@/lib/autopost/social/grant-client';

const m = vi.hoisted(() => ({ channels: vi.fn(), accounts: vi.fn(), grant: vi.fn() }));
vi.mock('@/server/db', () => ({ db: {
  channel: { findMany: m.channels },
  account: { findMany: m.accounts, findFirst: m.grant, count: vi.fn().mockResolvedValue(0) },
  uploadJob: { groupBy: vi.fn().mockResolvedValue([]) },
} }));
vi.mock('@/lib/autopost/social/portrait', () => ({ refreshChannelPortraits: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_META_APP_ID', 'meta-now');
  vi.stubEnv('AUTOPOST_META_APP_SECRET', 'fixture');
  vi.stubEnv('AUTOPOST_INSTAGRAM_APP_ID', 'ig-now');
  vi.stubEnv('AUTOPOST_INSTAGRAM_APP_SECRET', 'fixture');
  vi.stubEnv('AUTOPOST_THREADS_CLIENT_ID', 'threads-now');
  vi.stubEnv('AUTOPOST_THREADS_CLIENT_SECRET', 'fixture');
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
});

it('tells a grant of the current app from one issued by another app, per sign-in kind', () => {
  const facebookLogin = { provider: 'autopost_instagram', scope: 'instagram_basic,instagram_content_publish' };
  expect(grantFromOtherApp({ ...facebookLogin, session_state: 'meta-now' }, 'owner')).toBe(false);
  expect(grantFromOtherApp({ ...facebookLogin, session_state: 'meta-before' }, 'owner')).toBe(true);
  const instagramLogin = { provider: 'autopost_instagram', scope: 'instagram_business_basic,instagram_business_content_publish' };
  expect(grantFromOtherApp({ ...instagramLogin, session_state: 'ig-now' }, 'owner')).toBe(false);
  expect(grantFromOtherApp({ ...instagramLogin, session_state: 'meta-now' }, 'owner')).toBe(true);
  expect(grantFromOtherApp({ provider: 'autopost_threads', scope: '', session_state: 'threads-before' }, 'owner')).toBe(true);
  // Networks without this binding, and a network closed to this person, are left to their own checks.
  expect(grantFromOtherApp({ provider: 'google', scope: null, session_state: null }, 'owner')).toBe(false);
  expect(grantFromOtherApp({ provider: 'autopost_threads', scope: '', session_state: 'threads-before' }, 'someone-else')).toBe(false);
});

it('finds the grant of a channel before a post is planned', async () => {
  m.grant.mockResolvedValueOnce({ provider: 'autopost_instagram', scope: 'instagram_basic', session_state: 'meta-before' })
    .mockResolvedValueOnce(null);
  expect(await channelGrantFromOtherApp('owner', { id: 'ig:1', platform: 'INSTAGRAM' })).toBe(true);
  expect(m.grant).toHaveBeenCalledWith({ where: { userId: 'owner', provider: 'autopost_instagram', providerAccountId: 'ig:1' },
    select: { provider: true, session_state: true, scope: true } });
  expect(await channelGrantFromOtherApp('owner', { id: 'ig:2', platform: 'INSTAGRAM' })).toBe(false);
  expect(await channelGrantFromOtherApp('owner', { id: 'UC1', platform: 'YOUTUBE' })).toBe(false);
  expect(m.grant).toHaveBeenCalledTimes(2);
});

it('lists a channel whose grant another app issued as Reconnect required (lost) for the studio and the phone', async () => {
  const settings = { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 60, timezone: 'UTC', autopostEnabled: true,
    pausedUntil: null, connectionLostAt: null, dailyCap: 2 };
  m.channels.mockResolvedValue(['ig:old', 'ig:new'].map(id => ({ id, userId: 'owner', title: id, thumbnail: null, platform: 'INSTAGRAM',
    subscribers: 0, createdAt: new Date('2026-12-01T00:00:00Z'), autopost: { channelId: id, ...settings } })));
  m.accounts.mockResolvedValue([
    { provider: 'autopost_instagram', providerAccountId: 'ig:old', access_token: 'soc1.x', refresh_token: null, expires_at: null, scope: 'instagram_basic', session_state: 'meta-before' },
    { provider: 'autopost_instagram', providerAccountId: 'ig:new', access_token: 'soc1.y', refresh_token: null, expires_at: null, scope: 'instagram_basic', session_state: 'meta-now' },
  ]);
  const { listMobileChannels } = await import('@/lib/autopost/present');
  const listed = await listMobileChannels('owner', new Date('2026-12-09T12:00:00Z'));
  expect(listed.map(channel => [channel.id, channel.connection])).toEqual([['ig:old', 'lost'], ['ig:new', 'ok']]);
});
