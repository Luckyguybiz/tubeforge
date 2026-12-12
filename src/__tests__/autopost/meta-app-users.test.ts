// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sealToken } from '@/lib/autopost/social/security';

const m = vi.hoisted(() => ({ accounts: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), createMany: vi.fn() }));
vi.mock('@/server/db', () => ({ db: { account: { findMany: m.accounts }, auditLog: { findFirst: m.findFirst, findMany: m.findMany, createMany: m.createMany } } }));
const { backfillMetaAppUsers, metaAppUserChannels, rememberMetaAppUser } = await import('@/lib/autopost/social/meta-app-users');

const IG_PRO = '17841400000000018';
const IG_APP_USER = '26000000000000001';
const FB_USER = '10160000000000001';
const secret = 'x'.repeat(40);
const grant = (userId: string, platform: 'instagram' | 'facebook', id: string, token: string, scope: string, client?: string) => ({
  userId, provider: 'autopost_' + platform, providerAccountId: id, scope, session_state: client ?? (scope === DIRECT ? 'ig-app' : 'meta-app'),
  access_token: sealToken(token, `${userId}:${platform}:${id}:access`, secret),
});
const DIRECT = 'instagram_business_basic,instagram_business_content_publish';

beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', secret);
  vi.stubEnv('AUTOPOST_META_APP_ID', 'meta-app');
  vi.stubEnv('AUTOPOST_META_APP_SECRET', 'meta-secret');
  vi.stubEnv('AUTOPOST_INSTAGRAM_APP_ID', 'ig-app');
  vi.stubEnv('AUTOPOST_INSTAGRAM_APP_SECRET', 'ig-secret');
  m.findMany.mockResolvedValue([]);
  m.findFirst.mockResolvedValue(null);
  m.createMany.mockResolvedValue({ count: 1 });
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('records which channels a Meta app-scoped user id belongs to, once per channel', async () => {
  m.findMany.mockResolvedValue([{ target: 'fb:500' }]);
  await rememberMetaAppUser('facebook', FB_USER, ['fb:500', 'fb:501', 'ig:' + IG_PRO, '../x', 'tt:1']);
  expect(m.findMany).toHaveBeenCalledWith({ where: { action: 'autopost.facebook.app_user', target: { in: ['fb:500', 'fb:501', 'ig:' + IG_PRO] },
    metadata: { path: ['appUserId'], equals: FB_USER } }, select: { target: true } });
  expect(m.createMany).toHaveBeenCalledWith({ data: [
    { userId: null, action: 'autopost.facebook.app_user', target: 'fb:501', metadata: { appUserId: FB_USER } },
    { userId: null, action: 'autopost.facebook.app_user', target: 'ig:' + IG_PRO, metadata: { appUserId: FB_USER } },
  ] });
});

it('never throws and writes nothing for an id that is not a Meta id', async () => {
  for (const id of [undefined, '', 'abc', 42, '1'.repeat(80)]) await rememberMetaAppUser('instagram', id, ['ig:' + IG_PRO]);
  expect(m.findMany).not.toHaveBeenCalled();
  m.findMany.mockRejectedValue(new Error('database down'));
  await expect(rememberMetaAppUser('instagram', IG_APP_USER, ['ig:' + IG_PRO])).resolves.toBeUndefined();
});

it('lists the channels recorded for an app-scoped id', async () => {
  m.findMany.mockResolvedValue([{ target: 'ig:' + IG_PRO }, { target: null }]);
  const { db } = await import('@/server/db');
  expect(await metaAppUserChannels(db, 'instagram', IG_APP_USER)).toEqual(['ig:' + IG_PRO]);
  expect(m.findMany).toHaveBeenCalledWith({ where: { action: 'autopost.instagram.app_user', metadata: { path: ['appUserId'], equals: IG_APP_USER } }, select: { target: true } });
});

function graph() {
  const calls: { url: URL; auth: string | null }[] = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const auth = new Headers(init.headers).get('authorization');
    calls.push({ url, auth });
    if (url.origin === 'https://graph.instagram.com') {
      if (auth === 'Bearer dead-token') return Response.json({ error: { code: 190 } }, { status: 400 });
      expect(url.searchParams.get('fields')).toBe('id,user_id');
      return Response.json({ id: IG_APP_USER, user_id: IG_PRO });
    }
    if (url.origin === 'https://graph.facebook.com' && url.pathname.endsWith('/debug_token')) {
      expect(url.searchParams.get('input_token')).toBe('page-token');
      return Response.json({ data: { is_valid: true, app_id: 'meta-app', user_id: FB_USER } });
    }
    throw new Error('Unexpected endpoint');
  });
  return calls;
}

const accounts = () => [
  grant('u1', 'instagram', 'ig:' + IG_PRO, 'ig-token', DIRECT),
  grant('u1', 'instagram', 'ig:17841400000000099', 'page-token', 'instagram_basic,instagram_content_publish,pages_read_engagement'),
  grant('u2', 'facebook', 'fb:500', 'page-token', 'pages_show_list,pages_read_engagement,pages_manage_posts'),
  grant('u3', 'instagram', 'ig:17841400000000077', 'dead-token', DIRECT),
  grant('u3', 'instagram', 'ig:17841400000000066', 'ig-token', DIRECT),
  grant('u4', 'instagram', 'ig:17841400000000033', 'old-token', 'instagram_basic,instagram_content_publish', 'retired-app'),
];

it('in a dry run only counts what it would fill, reading ids with each working token', async () => {
  m.accounts.mockResolvedValue(accounts());
  m.findFirst.mockImplementation(async ({ where }: { where: { target: string } }) => where.target === 'ig:17841400000000066' ? { id: 'l1' } : null);
  const calls = graph();
  expect(await backfillMetaAppUsers({ dryRun: true })).toEqual({ dryRun: true, grants: 6, linked: 1, filled: 3, rejected: 1, otherApp: 1, failed: 0 });
  expect(m.accounts).toHaveBeenCalledWith(expect.objectContaining({ where: { provider: { in: ['autopost_instagram', 'autopost_facebook'] }, access_token: { not: null } } }));
  expect(m.createMany).not.toHaveBeenCalled();
  expect(m.findMany).not.toHaveBeenCalled();
  for (const call of calls) {
    expect(call.url.toString()).not.toContain('meta-secret');
    if (call.url.pathname.endsWith('/debug_token')) expect(call.auth).toBe('Bearer meta-app|meta-secret');
  }
});

it('fills the missing ids, keeping Instagram Login and Facebook Login apart', async () => {
  m.accounts.mockResolvedValue(accounts().slice(0, 3));
  graph();
  expect(await backfillMetaAppUsers({ dryRun: false })).toEqual({ dryRun: false, grants: 3, linked: 0, filled: 3, rejected: 0, otherApp: 0, failed: 0 });
  const rows = m.createMany.mock.calls.flatMap(call => call[0].data);
  expect(rows).toEqual([
    { userId: null, action: 'autopost.instagram.app_user', target: 'ig:' + IG_PRO, metadata: { appUserId: IG_APP_USER } },
    { userId: null, action: 'autopost.facebook.app_user', target: 'ig:17841400000000099', metadata: { appUserId: FB_USER } },
    { userId: null, action: 'autopost.facebook.app_user', target: 'fb:500', metadata: { appUserId: FB_USER } },
  ]);
});

it('does not trust a profile that names another account than the stored channel', async () => {
  m.accounts.mockResolvedValue([grant('u1', 'instagram', 'ig:17841400000000055', 'ig-token', DIRECT)]);
  graph();
  expect(await backfillMetaAppUsers({ dryRun: false })).toMatchObject({ filled: 0, failed: 1 });
  expect(m.createMany).not.toHaveBeenCalled();
});
