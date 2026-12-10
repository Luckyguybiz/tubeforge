// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exchangeSocialCode, socialAuthorizationUrl, tikTokenRequest } from '@/lib/autopost/social/oauth-api';
import { channelId, socialConfig, socialEnabled } from '@/lib/autopost/social/config';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'fixture-auth', AUTH_GOOGLE_ID: 'fixture-id', AUTH_GOOGLE_SECRET: 'fixture-secret' } }));
const appUsers = vi.hoisted(() => ({ remember: vi.fn() }));
vi.mock('@/lib/autopost/social/meta-app-users', async (load) => ({
  ...await load<typeof import('@/lib/autopost/social/meta-app-users')>(), rememberMetaAppUser: appUsers.remember,
}));

beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', 'x'.repeat(40));
  vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_KEY', 'tt-client');
  vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_SECRET', 'tt-secret');
  vi.stubEnv('AUTOPOST_META_APP_ID', 'meta-client');
  vi.stubEnv('AUTOPOST_META_APP_SECRET', 'meta-secret');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('social authorization', () => {
  it('uses separate providers, states and server callbacks without exposing secrets', () => {
    const tt = new URL(socialAuthorizationUrl('tiktok', 'state-1'));
    expect(tt.origin).toBe('https://www.tiktok.com');
    expect(tt.searchParams.get('disable_auto_auth')).toBe('1');
    expect(tt.searchParams.get('redirect_uri')).toBe('https://tubeforge.co/api/v1/auth/tiktok/callback');
    expect(tt.searchParams.get('state')).toBe('state-1');
    expect(tt.searchParams.get('scope')).toContain('video.publish');
    expect(tt.toString()).not.toContain('tt-secret');
    const ig = new URL(socialAuthorizationUrl('instagram', 'state-2'));
    expect(ig.searchParams.has('disable_auto_auth')).toBe(false);
    expect(ig.origin).toBe('https://www.facebook.com');
    expect(ig.searchParams.get('scope')).toContain('instagram_content_publish');
    expect(ig.toString()).not.toContain('meta-secret');
    expect(channelId('instagram', '123')).not.toBe(channelId('tiktok', '123'));
    expect(() => channelId('instagram', '../123')).toThrow();
  });
  it('does not advertise a provider with missing credentials', () => {
    vi.stubEnv('AUTOPOST_META_APP_SECRET', '');
    expect(socialConfig('instagram')).toBeNull();
    expect(() => socialAuthorizationUrl('instagram', 'state')).toThrow();
  });
  it('keeps unreviewed integrations private to approved test users', () => {
    vi.stubEnv('AUTOPOST_INSTAGRAM_PUBLIC', 'false');
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner-1');
    expect(socialEnabled('instagram', 'owner-1')).toBe(true);
    expect(socialEnabled('instagram', 'customer-2')).toBe(false);
    vi.stubEnv('AUTOPOST_INSTAGRAM_PUBLIC', 'true');
    expect(socialEnabled('instagram', 'customer-2')).toBe(true);
  });
  it('retains rotated refresh tokens and refuses missing publishing permission', async () => {
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const input = new URLSearchParams(String(init.body));
      expect(input.get('refresh_token')).toBe('old-refresh');
      expect(input.get('grant_type')).toBe('refresh_token');
      return Response.json({ access_token: 'new-access', refresh_token: 'new-refresh', open_id: 'user', expires_in: 86400, scope: 'user.info.basic,video.publish' });
    });
    expect((await tikTokenRequest({ refresh_token: 'old-refresh' })).refresh_token).toBe('new-refresh');
    vi.stubGlobal('fetch', async () => Response.json({ access_token: 'new', refresh_token: 'refresh', open_id: 'user', expires_in: 86400, scope: 'user.info.basic' }));
    await expect(tikTokenRequest({ code: 'code' })).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
  });
  it('keeps Meta secrets out of URLs and connects only returned professional accounts', async () => {
    const responses = [
      { access_token: 'short' }, { access_token: 'long' },
      { data: ['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement'].map(permission => ({ permission, status: 'granted' })) },
      { data: [{ access_token: 'page-token', instagram_business_account: { id: '123', username: 'creator' } }, { access_token: 'not-instagram' }] },
    ];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      expect(url).not.toContain('meta-secret');
      if (url.endsWith('/oauth/access_token')) {
        expect(init.method).toBe('POST');
        expect(new URLSearchParams(String(init.body)).get('client_secret')).toBe('meta-secret');
      }
      if (new URL(url).pathname.endsWith('/debug_token')) {
        return Response.json({ error: { code: 10 } }, { status: 403 });
      }
      return Response.json(responses.shift());
    });
    expect(await exchangeSocialCode('instagram', 'code')).toEqual([{ remoteId: '123', title: 'creator', thumbnail: null, accessToken: 'page-token', refreshToken: null, expiresAt: null, scope: 'instagram_basic,instagram_content_publish,pages_read_engagement' }]);
  });

  const listed = { id: '41', access_token: 'listed-token', instagram_business_account: { id: '101', username: 'listed' } };
  const omitted = { id: '42', access_token: 'omitted-token', instagram_business_account: { id: '123', username: 'omitted' } };
  const permissions = ['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement'];
  it.each(permissions)('stops before listing Pages when %s is declined', async denied => {
    const scopes = new URL(socialAuthorizationUrl('instagram', 'fixture')).searchParams.get('scope')!;
    expect(scopes.split(',').sort()).toEqual([...permissions].sort());
    const provider = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'short' }))
      .mockResolvedValueOnce(Response.json({ access_token: 'long' }))
      .mockResolvedValueOnce(Response.json({ data: permissions.map(permission => ({
        permission, status: permission === denied ? 'declined' : 'granted',
      })) }));
    vi.stubGlobal('fetch', provider);
    await expect(exchangeSocialCode('instagram', 'fixture')).rejects.toMatchObject({ providerCode: 'scope_missing' });
    expect(provider).toHaveBeenCalledTimes(3);
    expect(String(provider.mock.calls[2][0])).toContain('/me/permissions');
  });
  const listedAccount = ['101', 'listed-token'];
  const omittedAccount = ['123', 'omitted-token'];

  function grantFor(listedPages: typeof listed[], ig: string) {
    const pageReads: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const endpoint = new URL(url);
      expect(endpoint.hostname).toBe('graph.facebook.com');
      expect(url).not.toContain('meta-secret');
      if (endpoint.pathname.endsWith('/oauth/access_token')) {
        const params = new URLSearchParams(String(init.body));
        return Response.json({ access_token: params.has('code') ? 'short' : 'long' });
      }
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer long');
      if (endpoint.pathname.endsWith('/me/permissions')) {
        return Response.json({ data: permissions.map(permission => ({ permission, status: 'granted' })) });
      }
      if (endpoint.pathname.endsWith('/me/accounts')) return Response.json({ data: listedPages });
      if (endpoint.pathname.endsWith('/debug_token')) {
        expect(endpoint.searchParams.get('input_token')).toBe('long');
        const pages = [...new Set([...listedPages.map(page => page.id), '42'])];
        return Response.json({ data: { is_valid: true, app_id: 'meta-client', user_id: '10160000000000001', granular_scopes: [
          { scope: 'pages_show_list', target_ids: [...pages, '43'] },
          { scope: 'pages_read_engagement', target_ids: pages },
          { scope: 'instagram_basic', target_ids: ['101', ig] },
          { scope: 'instagram_content_publish', target_ids: ['101', ig] },
        ] } });
      }
      pageReads.push(endpoint.pathname.split('/').at(-1)!);
      const page = listedPages.length && ig === '101'
        ? { ...omitted, instagram_business_account: listed.instagram_business_account }
        : omitted;
      return Response.json(page);
    });
    return pageReads;
  }

  it.each([
    { scenario: 'omitted Page', listedPages: [], ig: '123', expected: [omittedAccount] },
    { scenario: 'missing Instagram target', listedPages: [], ig: '999', expected: [] },
    { scenario: 'listed Page and omitted Page', listedPages: [listed], ig: '123', expected: [listedAccount, omittedAccount] },
    { scenario: 'duplicate in listing and direct lookup', listedPages: [listed, listed], ig: '101', expected: [listedAccount] },
  ])('reconciles approved Instagram accounts: $scenario', async ({ listedPages, ig, expected }) => {
    const pageReads = grantFor(listedPages, ig);
    const result = await exchangeSocialCode('instagram', 'code');
    expect(result.map(account => [account.remoteId, account.accessToken])).toEqual(expected);
    expect(pageReads).toEqual(['42']);
  });

  it.each([
    { data: { is_valid: false, app_id: 'meta-client' } },
    { data: { is_valid: true, app_id: 'another-app' } },
    { error: { code: 190 } },
  ])('rejects invalid credentials even after a listed Page was found', async (inspection) => {
    grantFor([listed], '123');
    const provider = fetch;
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) =>
      new URL(input).pathname.endsWith('/debug_token')
        ? Response.json(inspection, { status: 'error' in inspection ? 400 : 200 })
        : provider(input, init));
    await expect(exchangeSocialCode('instagram', 'code')).rejects.toMatchObject({ code: 'auth' });
  });

  it('continues past one inaccessible grant target to a later approved Page', async () => {
    grantFor([], '123');
    const provider = fetch;
    const reads: string[] = [];
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const path = new URL(input).pathname;
      if (path.endsWith('/debug_token')) {
        const details = await (await provider(input, init)).json();
        for (const permission of details.data.granular_scopes) {
          if (permission.scope.startsWith('pages_')) permission.target_ids.unshift('40');
        }
        return Response.json(details);
      }
      if (path.endsWith('/40') || path.endsWith('/42')) reads.push(path.split('/').at(-1)!);
      if (path.endsWith('/40')) return Response.json({ error: { code: 100 } }, { status: 400 });
      return provider(input, init);
    });
    expect((await exchangeSocialCode('instagram', 'code')).map(account => account.remoteId)).toEqual(['123']);
    expect(reads).toEqual(['40', '42']);
  });

  it('keeps the app-scoped Facebook user id for Instagram accounts connected through Facebook Login', async () => {
    appUsers.remember.mockReset().mockResolvedValue(undefined);
    const pageReads = grantFor([listed], '123');
    expect((await exchangeSocialCode('instagram', 'code')).map(account => account.remoteId)).toEqual(['101', '123']);
    expect(pageReads).toEqual(['42']);
    expect(appUsers.remember).toHaveBeenCalledWith('facebook', '10160000000000001', ['ig:101', 'ig:123']);
  });

  it('asks /me for the Facebook user id when the token inspection is unavailable, and connects without it if that fails', async () => {
    appUsers.remember.mockReset().mockResolvedValue(undefined);
    for (const [me, expected] of [[{ id: '10160000000000002' }, true], [{ error: { code: 1 } }, false]] as const) {
      appUsers.remember.mockClear();
      grantFor([listed], '101');
      const provider = fetch;
      vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
        const path = new URL(input).pathname;
        if (path.endsWith('/debug_token')) return Response.json({ error: { code: 1 } }, { status: 500 });
        if (path.endsWith('/me')) return Response.json(me, { status: 'error' in me ? 400 : 200 });
        return provider(input, init);
      });
      expect((await exchangeSocialCode('instagram', 'code')).map(account => account.remoteId)).toEqual(['101']);
      if (expected) expect(appUsers.remember).toHaveBeenCalledWith('facebook', '10160000000000002', ['ig:101']);
      else expect(appUsers.remember).not.toHaveBeenCalled();
    }
  });

  it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('keeps both Instagram links and independent settings across real callbacks and disconnects', async () => {
    const { db } = await import('@/server/db');
    const { generateApiKey } = await import('@/lib/api-keys');
    const { POST } = await import('@/app/api/v1/auth/[platform]/start/route');
    const callback = await import('@/app/api/v1/auth/[platform]/callback/route');
    const channelRoute = await import('@/app/api/v1/mobile/channels/[id]/route');
    const { socialToken } = await import('@/lib/autopost/social/tokens');
    const { listMobileChannels } = await import('@/lib/autopost/present');
    try {
      const [cluster] = await db.$queryRaw<{ name: string; dir: string }[]>
        `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
      expect(cluster).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
      const owner = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
      const key = await generateApiKey(owner.id, 'fixture');
      vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', owner.id);
      const ctx = { params: Promise.resolve({ platform: 'instagram' }) };
      const base = 'https://fixture.invalid/api/v1/auth/instagram';
      const headers = { 'X-Forge-Key': key.fullKey, 'Content-Type': 'application/json' };
      const connect = async () => {
        const req = new Request(base + '/start', { method: 'POST', headers, body: JSON.stringify({ redirectUri: 'autopost://channels' }) });
        const started = await POST(req, ctx);
        expect(started.status).toBe(200);
        const authUrl = new URL((await started.json()).authorizationUrl);
        const location = new URL(base + '/callback');
        location.searchParams.set('state', authUrl.searchParams.get('state')!);
        location.searchParams.set('code', 'fixture-approval');
        const response = await callback.GET(new Request(location), ctx);
        expect(response.status).toBe(302);
        const params = new URL(response.headers.get('location')!).searchParams;
        expect(params.get('status')).toBe('ok');
        expect(params.get('count')).toBe('2');
      };
      grantFor([listed], '123');
      await connect();
      await db.autopostChannel.update({ where: { channelId: 'ig:123' }, data: { slotTimes: ['16:20'], timezone: 'Asia/Almaty' } });
      await connect();
      expect((await listMobileChannels(owner.id)).map(c => c.id).sort()).toEqual(['ig:101', 'ig:123']);
      expect(await socialToken(owner.id, 'instagram', 'ig:101')).toBe('listed-token');
      expect(await socialToken(owner.id, 'instagram', 'ig:123')).toBe('omitted-token');
      const disconnect = await channelRoute.DELETE(new Request('https://fixture.invalid/api/v1/mobile/channels/ig:101', { method: 'DELETE', headers }), { params: Promise.resolve({ id: 'ig:101' }) });
      expect(disconnect.status).toBe(200);
      expect((await listMobileChannels(owner.id)).map(c => c.id)).toEqual(['ig:123']);
      expect(await db.autopostChannel.findUnique({ where: { channelId: 'ig:123' } })).toMatchObject({ slotTimes: ['16:20'], timezone: 'Asia/Almaty' });
      expect(await socialToken(owner.id, 'instagram', 'ig:123')).toBe('omitted-token');

      vi.stubEnv('AUTOPOST_INSTAGRAM_APP_ID', 'direct-client');
      vi.stubEnv('AUTOPOST_INSTAGRAM_APP_SECRET', 'direct-secret');
      vi.stubGlobal('fetch', async (input: string) => {
        const url = new URL(input);
        if (url.origin === 'https://api.instagram.com' && url.pathname === '/oauth/access_token') return Response.json({
          access_token: 'short', permissions: ['instagram_business_basic', 'instagram_business_content_publish'],
        });
        if (url.origin === 'https://graph.instagram.com' && url.pathname === '/access_token') {
          return Response.json({ access_token: 'direct-long', expires_in: 5184000 });
        }
        if (url.origin === 'https://graph.instagram.com' && url.pathname === '/v27.0/me') {
          return Response.json({ user_id: '123', username: 'owner' });
        }
        throw new Error('Unexpected endpoint');
      });
      const started = await POST(new Request(base + '/start', { method: 'POST', headers,
        body: JSON.stringify({ redirectUri: 'autopost://channels' }) }), ctx);
      expect(started.status).toBe(200);
      const auth = new URL((await started.json()).authorizationUrl);
      expect(auth.origin).toBe('https://www.instagram.com');
      const finish = new URL(base + '/callback');
      finish.search = new URLSearchParams({ state: auth.searchParams.get('state')!, code: 'direct-code' }).toString();
      const result = await callback.GET(new Request(finish), ctx);
      const target = new URL(result.headers.get('location')!);
      expect(target.protocol + '//' + target.host).toBe('autopost://channels');
      expect(Object.fromEntries(target.searchParams)).toMatchObject({ status: 'ok', count: '1', channelId: 'ig:123' });
      expect((await listMobileChannels(owner.id)).map(channel => channel.id)).toEqual(['ig:123']);
      expect(await db.autopostChannel.findUnique({ where: { channelId: 'ig:123' } })).toMatchObject({ slotTimes: ['16:20'], timezone: 'Asia/Almaty' });
      expect(await socialToken(owner.id, 'instagram', 'ig:123')).toBe('direct-long');
    } finally {
      await db.$disconnect();
    }
  });
});

describe('direct Instagram login', () => {
  beforeEach(() => {
    vi.stubEnv('AUTOPOST_INSTAGRAM_APP_ID', 'ig-client');
    vi.stubEnv('AUTOPOST_INSTAGRAM_APP_SECRET', 'ig-secret');
  });

  it('opens Instagram with only the professional profile and publishing scopes', () => {
    const url = new URL(socialAuthorizationUrl('instagram', 'state-direct'));
    expect(url.origin + url.pathname).toBe('https://www.instagram.com/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'ig-client', response_type: 'code', state: 'state-direct', enable_fb_login: 'false', force_reauth: 'true',
      scope: 'instagram_business_basic,instagram_business_content_publish',
      redirect_uri: 'https://tubeforge.co/api/v1/auth/instagram/callback',
    });
    expect(url.toString()).not.toContain('ig-secret');
    vi.stubEnv('AUTOPOST_INSTAGRAM_PUBLIC', 'true');
    vi.stubEnv('AUTOPOST_INSTAGRAM_DIRECT_PUBLIC', 'false');
    expect(socialEnabled('instagram', 'new-customer')).toBe(false);
    vi.stubEnv('AUTOPOST_INSTAGRAM_APP_SECRET', '');
    expect(socialConfig('instagram')).toBeNull();
  });

  it('exchanges the code on Instagram and reads the identity with the long-lived grant', async () => {
    const calls: string[] = [];
    const scopes = 'instagram_business_basic,instagram_business_content_publish';
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const url = new URL(input);
      calls.push(url.origin + url.pathname);
      if (url.pathname === '/oauth/access_token') {
        expect(new URLSearchParams(String(init.body)).get('client_secret')).toBe('ig-secret');
        return Response.json({ data: [{ access_token: 'short', permissions: scopes, user_id: '123' }] });
      }
      if (url.pathname === '/access_token') {
        expect(url.searchParams.get('grant_type')).toBe('ig_exchange_token');
        return Response.json({ access_token: 'long', expires_in: 5184000 });
      }
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer long');
      return Response.json({ user_id: '17841400000000018', username: 'demo_ig' });
    });
    expect(await exchangeSocialCode('instagram', 'code')).toEqual([expect.objectContaining({
      title: 'demo_ig', remoteId: '17841400000000018', thumbnail: null, scope: scopes, accessToken: 'long',
    })]);
    expect(calls).toEqual(['https://api.instagram.com/oauth/access_token', 'https://graph.instagram.com/access_token',
      'https://graph.instagram.com/v27.0/me']);
  });

  function directLogin(me: Record<string, unknown>) {
    const reads: string[] = [];
    vi.stubGlobal('fetch', async (input: string) => {
      const url = new URL(input);
      if (url.pathname === '/oauth/access_token') return Response.json({ access_token: 'short', permissions: 'instagram_business_basic,instagram_business_content_publish' });
      if (url.pathname === '/access_token') return Response.json({ access_token: 'long', expires_in: 5184000 });
      reads.push(url.searchParams.get('fields') ?? '');
      return Response.json(me);
    });
    return reads;
  }

  it('keeps the app-scoped id that Instagram deletion requests name, next to the account id, in the same profile read', async () => {
    appUsers.remember.mockResolvedValue(undefined);
    const reads = directLogin({ id: '26000000000000001', user_id: '17841400000000018', username: 'demo_ig' });
    expect((await exchangeSocialCode('instagram', 'code')).map(a => a.remoteId)).toEqual(['17841400000000018']);
    expect(reads).toHaveLength(1);
    expect(reads[0].split(',')).toEqual(expect.arrayContaining(['id', 'user_id']));
    expect(appUsers.remember).toHaveBeenCalledWith('instagram', '26000000000000001', ['ig:17841400000000018']);
  });

  it('connects as before when the app-scoped id is missing, malformed or cannot be kept', async () => {
    for (const id of [undefined, 'not-a-number', 42]) {
      appUsers.remember.mockReset();
      directLogin({ id, user_id: '17841400000000018', username: 'demo_ig' });
      expect((await exchangeSocialCode('instagram', 'code')).map(a => a.remoteId)).toEqual(['17841400000000018']);
      expect(appUsers.remember).not.toHaveBeenCalled();
    }
    appUsers.remember.mockRejectedValue(new Error('database down'));
    directLogin({ id: '26000000000000001', user_id: '17841400000000018', username: 'demo_ig' });
    expect((await exchangeSocialCode('instagram', 'code')).map(a => a.remoteId)).toEqual(['17841400000000018']);
  });

  it('refuses a profile-only grant before fetching any media credentials', async () => {
    const request = vi.fn(async () => Response.json({ access_token: 'short', permissions: ['instagram_business_basic'] }));
    vi.stubGlobal('fetch', request);
    await expect(exchangeSocialCode('instagram', 'code')).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('selects the stored grant and renews a direct Instagram token once across two workers', async () => {
  const { db } = await import('@/server/db');
  const { socialGrant } = await import('@/lib/autopost/social/tokens');
  const { sealToken } = await import('@/lib/autopost/social/security');
  const [cluster] = await db.$queryRaw<{ name: string; dir: string }[]>
    `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
  expect(cluster).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
  vi.stubEnv('AUTOPOST_INSTAGRAM_APP_ID', 'ig-client');
  vi.stubEnv('AUTOPOST_INSTAGRAM_APP_SECRET', 'ig-secret');
  const owner = await db.user.create({ data: { email: randomUUID() + '@fixture.invalid' } });
  try {
    for (const [id, client, scope] of [['ig:901', 'ig-client', 'instagram_business_basic,instagram_business_content_publish'],
      ['ig:902', 'meta-client', 'instagram_basic,instagram_content_publish']]) {
      await db.account.create({ data: { type: 'oauth', provider: 'autopost_instagram', userId: owner.id,
        providerAccountId: id, session_state: client, scope, expires_at: Math.floor(Date.now() / 1000) + 3600,
        access_token: sealToken('original', owner.id + ':instagram:' + id + ':access') } });
    }
    const refresh = vi.fn(async (input: string) => {
      const url = new URL(input);
      expect(url.origin + url.pathname).toBe('https://graph.instagram.com/refresh_access_token');
      expect(url.searchParams.get('access_token')).toBe('original');
      return Response.json({ access_token: 'renewed', expires_in: 5184000 });
    });
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
    expect(await socialGrant(owner.id, 'instagram', 'ig:901')).toMatchObject({ login: 'instagram', token: 'original' });
    vi.stubGlobal('fetch', refresh);
    expect(await socialGrant(owner.id, 'instagram', 'ig:902')).toMatchObject({ login: 'facebook', token: 'original' });
    const result = await Promise.all([socialGrant(owner.id, 'instagram', 'ig:901'), socialGrant(owner.id, 'instagram', 'ig:901')]);
    for (const grant of result) expect(grant).toMatchObject({ login: 'instagram', token: 'renewed' });
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.stubEnv('AUTOPOST_INSTAGRAM_APP_ID', 'another-app');
    await expect(socialGrant(owner.id, 'instagram', 'ig:901')).rejects.toMatchObject({ providerCode: 'client_changed' });
  } finally {
    await db.user.delete({ where: { id: owner.id } });
  }
});

describe('Facebook Login for Pages', () => {
  const FB_USER = '10160000000000001';
  function pagesLogin(inspection: () => Response, me: () => Response) {
    const reads: string[] = [];
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const url = new URL(input);
      reads.push(url.pathname.split('/').slice(2).join('/'));
      if (url.pathname.endsWith('/oauth/access_token')) return Response.json({ access_token: new URLSearchParams(String(init.body)).has('code') ? 'short' : 'long' });
      if (url.pathname.endsWith('/me/permissions')) return Response.json({ data: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'].map(permission => ({ permission, status: 'granted' })) });
      if (url.pathname.endsWith('/me/accounts')) return Response.json({ data: [{ id: '500', name: 'Page', access_token: 'page-token', tasks: ['CREATE_CONTENT'] }] });
      if (url.pathname.endsWith('/debug_token')) return inspection();
      if (url.pathname.endsWith('/me')) {
        expect(url.searchParams.get('fields')).toBe('id');
        return me();
      }
      throw new Error('Unexpected endpoint ' + url.pathname);
    });
    return reads;
  }
  const inspected = (data: Record<string, unknown>) => () => Response.json({ data: { is_valid: true, app_id: 'meta-client', granular_scopes: [], ...data } });

  it('keeps the app-scoped user id from the token inspection for every connected Page', async () => {
    appUsers.remember.mockReset().mockResolvedValue(undefined);
    const reads = pagesLogin(inspected({ user_id: FB_USER }), () => { throw new Error('not needed'); });
    expect((await exchangeSocialCode('facebook', 'code')).map(page => page.remoteId)).toEqual(['500']);
    expect(reads).not.toContain('me');
    expect(appUsers.remember).toHaveBeenCalledWith('facebook', FB_USER, ['fb:500']);
  });

  it('reads the id from /me when the inspection gives none, and connects anyway when that fails too', async () => {
    appUsers.remember.mockReset().mockResolvedValue(undefined);
    pagesLogin(() => Response.json({ error: { code: 1 } }, { status: 500 }), () => Response.json({ id: FB_USER }));
    expect((await exchangeSocialCode('facebook', 'code')).map(page => page.remoteId)).toEqual(['500']);
    expect(appUsers.remember).toHaveBeenCalledWith('facebook', FB_USER, ['fb:500']);

    appUsers.remember.mockReset();
    for (const me of [() => Response.json({ error: { code: 190 } }, { status: 400 }), () => new Response('down', { status: 503 }), () => Response.json({ id: 'x' })]) {
      pagesLogin(inspected({}), me);
      expect((await exchangeSocialCode('facebook', 'code')).map(page => page.remoteId)).toEqual(['500']);
    }
    expect(appUsers.remember).not.toHaveBeenCalled();

    appUsers.remember.mockRejectedValue(new Error('database down'));
    pagesLogin(inspected({ user_id: FB_USER }), () => Response.json({ id: FB_USER }));
    expect((await exchangeSocialCode('facebook', 'code')).map(page => page.remoteId)).toEqual(['500']);
  });
});
