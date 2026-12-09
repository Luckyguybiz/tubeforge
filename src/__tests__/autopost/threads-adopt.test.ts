import { beforeEach, expect, it, vi } from 'vitest';
import { SocialApiError } from '@/lib/autopost/social/api';
import { adoptLinkedInGrants, adoptPinterestGrants, adoptThreadsGrants } from '@/lib/autopost/social/threads-adopt';

const m = vi.hoisted(() => ({
  accounts: vi.fn(), grant: vi.fn(), channels: vi.fn(), channel: vi.fn(), create: vi.fn(), settings: vi.fn(), zone: vi.fn(),
  audit: vi.fn(), access: vi.fn(), limit: vi.fn(), room: vi.fn(),
}));
vi.mock('@/server/db', () => {
  const tx = {
    account: { findMany: m.accounts, findFirst: m.grant }, channel: { findMany: m.channels, findUnique: m.channel, create: m.create },
    autopostChannel: { create: m.settings, findFirst: m.zone }, auditLog: { create: m.audit },
  };
  return { db: { ...tx, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.room }));
vi.mock('@/lib/autopost/social/grant-delivery', () => ({ grantAccess: m.access }));

const ALIVE = 'threads:29815612578122700';
const DEAD = 'threads:29676849178613395';

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_THREADS_CLIENT_ID', 'threads-client');
  vi.stubEnv('AUTOPOST_THREADS_CLIENT_SECRET', 'fixture');
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  m.limit.mockResolvedValue({ success: true });
  m.accounts.mockResolvedValue([{ providerAccountId: ALIVE }, { providerAccountId: DEAD }]);
  m.channels.mockResolvedValue([]);
  m.channel.mockResolvedValue(null);
  m.grant.mockResolvedValue({ id: 'row' });
  m.zone.mockResolvedValue({ timezone: 'Asia/Almaty' });
  m.access.mockImplementation(async (_user: string, _platform: string, id: string) => ({ token: id === ALIVE ? 'alive-token' : 'dead-token' }));
  vi.stubGlobal('fetch', vi.fn(async (_url: URL, init: RequestInit) => {
    const auth = new Headers(init.headers).get('authorization');
    return auth === 'Bearer alive-token'
      ? Response.json({ id: '29815612578122700', username: 'nikita.shorts', threads_profile_picture_url: 'https://scontent.example/p.jpg' })
      : Response.json({ error: { message: 'Error validating access token', type: 'OAuthException', code: 190 } }, { status: 400 });
  }));
});

it('gives each earlier studio grant its channel once: @username when alive, Reconnect required when Threads rejects the token', async () => {
  expect(await adoptThreadsGrants('owner')).toBe(2);
  expect(m.create.mock.calls.map(([call]) => call.data)).toEqual([
    { id: ALIVE, userId: 'owner', title: '@nikita.shorts', thumbnail: 'https://scontent.example/p.jpg', platform: 'THREADS' },
    { id: DEAD, userId: 'owner', title: 'Threads · #29676849178613395', thumbnail: null, platform: 'THREADS' },
  ]);
  const [alive, dead] = m.settings.mock.calls.map(([call]) => call.data);
  expect(alive).toEqual({ channelId: ALIVE, timezone: 'Asia/Almaty', connectionLostAt: null });
  expect(dead.connectionLostAt).toBeInstanceOf(Date);
  expect(m.audit.mock.calls.map(([call]) => call.data.metadata)).toEqual([
    { via: 'studio', adopted: true, connection: 'ok' }, { via: 'studio', adopted: true, connection: 'lost' },
  ]);
  expect(m.room).toHaveBeenCalledTimes(2);
});

it('leaves grants that already have a channel, and waits when Threads does not answer', async () => {
  m.channels.mockResolvedValue([{ id: ALIVE }]);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
  expect(await adoptThreadsGrants('owner')).toBe(0);
  expect(m.access).toHaveBeenCalledTimes(1);
  expect(m.create).not.toHaveBeenCalled();
});

it('marks an expired grant as lost without asking Threads, and skips when the plan has no room', async () => {
  m.accounts.mockResolvedValue([{ providerAccountId: DEAD }]);
  m.access.mockRejectedValue(new SocialApiError('auth'));
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  m.room.mockRejectedValueOnce(new Error('plan_limit'));
  expect(await adoptThreadsGrants('owner')).toBe(0);
  expect(m.create).not.toHaveBeenCalled();
  expect(await adoptThreadsGrants('owner')).toBe(1);
  expect(m.settings.mock.calls[0][0].data.connectionLostAt).toBeInstanceOf(Date);
  expect(request).not.toHaveBeenCalled();
});

it('does nothing while Threads is closed to this person', async () => {
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', '');
  expect(await adoptThreadsGrants('owner')).toBe(0);
  expect(m.accounts).not.toHaveBeenCalled();
});

it('gives earlier LinkedIn studio grants their channel: the member name when alive, Reconnect required on 401', async () => {
  vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_ID', 'linkedin-client');
  vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_SECRET', 'fixture');
  const alive = 'urn:li:person:Ab1-x', dead = 'urn:li:person:Zz9';
  m.accounts.mockResolvedValue([{ providerAccountId: alive }, { providerAccountId: dead }, { providerAccountId: 'threads:1' }]);
  m.access.mockImplementation(async (_user: string, platform: string, id: string) => {
    expect(platform).toBe('linkedin');
    return { token: id === alive ? 'alive-token' : 'dead-token' };
  });
  const request = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe('https://api.linkedin.com/v2/userinfo');
    return new Headers(init.headers).get('authorization') === 'Bearer alive-token'
      ? Response.json({ sub: 'Ab1-x', name: 'Alex Doe', picture: 'https://media.licdn.com/dms/image/p.jpg?e=1999999999&t=x' })
      : new Response(null, { status: 401 });
  });
  vi.stubGlobal('fetch', request);
  expect(await adoptLinkedInGrants('owner')).toBe(2);
  expect(m.accounts).toHaveBeenCalledWith({ where: { userId: 'owner', provider: 'autopost_linkedin' }, select: { providerAccountId: true } });
  expect(m.create.mock.calls.map(([call]) => call.data)).toEqual([
    { id: alive, userId: 'owner', title: 'Alex Doe', thumbnail: 'https://media.licdn.com/dms/image/p.jpg?e=1999999999&t=x', platform: 'LINKEDIN' },
    { id: dead, userId: 'owner', title: 'LinkedIn · #Zz9', thumbnail: null, platform: 'LINKEDIN' },
  ]);
  expect(m.settings.mock.calls[1][0].data.connectionLostAt).toBeInstanceOf(Date);
  expect(m.audit.mock.calls.map(([call]) => call.data.action)).toEqual(['autopost.linkedin.connect', 'autopost.linkedin.connect']);
  expect(m.limit.mock.calls.map(([call]) => call.identifier)).toEqual(['linkedin-adopt:owner:' + alive, 'linkedin-adopt:owner:' + dead]);
});

it('does not adopt a LinkedIn profile that answers for another member', async () => {
  vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_ID', 'linkedin-client');
  vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_SECRET', 'fixture');
  m.accounts.mockResolvedValue([{ providerAccountId: 'urn:li:person:mine' }]);
  m.access.mockResolvedValue({ token: 'token' });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ sub: 'someone-else', name: 'Other' })));
  expect(await adoptLinkedInGrants('owner')).toBe(0);
  expect(m.create).not.toHaveBeenCalled();
});

it('gives earlier Pinterest studio grants their channel: the username when alive, Reconnect required on 401', async () => {
  vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_ID', 'pinterest-client');
  vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_SECRET', 'fixture');
  const alive = 'pinterest:42', dead = 'pinterest:7';
  m.accounts.mockResolvedValue([{ providerAccountId: alive }, { providerAccountId: dead }]);
  m.access.mockImplementation(async (_user: string, platform: string, id: string) => {
    expect(platform).toBe('pinterest');
    return { token: id === alive ? 'alive-token' : 'dead-token' };
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe('https://api.pinterest.com/v5/user_account');
    return new Headers(init.headers).get('authorization') === 'Bearer alive-token'
      ? Response.json({ id: '42', username: 'demo', profile_image: 'https://i.pinimg.com/p.jpg' })
      : new Response(null, { status: 401 });
  }));
  expect(await adoptPinterestGrants('owner')).toBe(2);
  expect(m.accounts).toHaveBeenCalledWith({ where: { userId: 'owner', provider: 'autopost_pinterest' }, select: { providerAccountId: true } });
  expect(m.create.mock.calls.map(([call]) => call.data)).toEqual([
    { id: alive, userId: 'owner', title: 'demo', thumbnail: 'https://i.pinimg.com/p.jpg', platform: 'PINTEREST' },
    { id: dead, userId: 'owner', title: 'Pinterest · #7', thumbnail: null, platform: 'PINTEREST' },
  ]);
  expect(m.settings.mock.calls[1][0].data.connectionLostAt).toBeInstanceOf(Date);
  expect(m.audit.mock.calls.map(([call]) => call.data.action)).toEqual(['autopost.pinterest.connect', 'autopost.pinterest.connect']);
});
