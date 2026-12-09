// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { tapOnConfirmPage } from './connect-confirm-helper';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/connect/route';
import { GET as threadsCallback } from '@/app/api/v1/auth/threads/callback/route';
import { GET as pinterestCallback } from '@/app/api/v1/auth/pinterest/callback/route';
import { GET as vimeoCallback } from '@/app/api/v1/auth/vimeo/callback/route';
import { GET as mastodonCallback } from '@/app/api/v1/auth/mastodon/callback/route';
import { consumeStudioState } from '@/lib/autopost/studio-connection';
import { handleConnectCallback, signState, connectCallbackUrl } from '@/lib/autopost/youtube-connect';
import { completeSocialConnection } from '@/lib/autopost/social/connect';
import { studioSocialEnabled } from '@/lib/autopost/social/config';

const m = vi.hoisted(() => ({
  session: vi.fn(), limit: vi.fn(), tokens: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() },
  key: vi.fn(), channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn(), createMany: vi.fn() },
  external: vi.fn(), audit: vi.fn().mockResolvedValue({}), settings: vi.fn(), reconnect: vi.fn(),
  social: vi.fn(), socialAccount: vi.fn(),
}));
vi.mock('@/server/auth', () => ({ auth: m.session }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/env', () => ({ env: { AUTH_GOOGLE_ID: 'test-client', AUTH_GOOGLE_SECRET: 'test-secret', AUTH_SECRET: 'test-secret' } }));
vi.mock('@/lib/autopost/service', () => ({ afterReconnect: m.reconnect, ensureSettings: m.settings }));
vi.mock('@/lib/autopost/social/oauth-api', async (load) => ({
  ...await load<typeof import('@/lib/autopost/social/oauth-api')>(), exchangeSocialCode: m.social,
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));
vi.mock('@/server/db', () => {
  const tx = { account: m.account, channel: m.channel, externalUser: { update: m.external }, auditLog: { create: m.audit }, autopostChannel: { upsert: m.socialAccount } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const origin = 'https://tubeforge.co';
function start(platform = 'youtube', from = origin) {
  return POST(eligibleRequest(origin + '/api/v1/autopost-web/connect', { method: 'POST', headers: { origin: from }, body: JSON.stringify({ platform, timezone: 'Asia/Almaty' }) }));
}
async function oauthState(platform = 'youtube') {
  const res = await start(platform);
  expect(res.status).toBe(200);
  const { authorizationUrl } = await res.json();
  return new URL(authorizationUrl).searchParams.get('state')!;
}
function callback(state: string, query = 'code=provider-code') {
  return eligibleRequest(origin + '/api/auth/callback/google?state=' + encodeURIComponent(state) + '&' + query);
}
function location(response: Response) {
  return new URL(response.headers.get('location')!);
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NEXT_PUBLIC_APP_URL', origin);
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_META_APP_ID', 'meta-client');
  vi.stubEnv('AUTOPOST_META_APP_SECRET', 'meta-secret');
  vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_KEY', 'tik-client');
  vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_SECRET', 'tik-secret');
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  m.session.mockResolvedValue({ user: { id: 'owner' } });
  m.limit.mockResolvedValue({ success: true });
  let row: { token: string; identifier: string; expires: Date } | null = null;
  m.tokens.create.mockImplementation(async ({ data }) => { row = data; });
  m.tokens.findUnique.mockImplementation(async ({ where }) => row?.token === where.token ? row : null);
  m.tokens.deleteMany.mockImplementation(async () => { const count = row ? 1 : 0; row = null; return { count }; });
  m.reconnect.mockResolvedValue(undefined);
  m.audit.mockResolvedValue({});
  m.account.upsert.mockResolvedValue({ id: 'account-id' });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('channel connection from Auto Post Studio', () => {
  it('requires an active session and the application origin before creating any state', async () => {
    expect((await start('youtube', 'https://example.com')).status).toBe(403);
    m.session.mockResolvedValueOnce(null);
    expect((await start()).status).toBe(401);
    expect(m.tokens.create).not.toHaveBeenCalled();
  });
  it('honours provider access, request limits and the distinct TikTok web approval', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', '');
    expect((await start('instagram')).status).toBe(403);
    vi.stubEnv('AUTOPOST_TIKTOK_PUBLIC', 'true');
    expect(studioSocialEnabled('tiktok', 'owner')).toBe(false);
    vi.stubEnv('AUTOPOST_TIKTOK_WEB_PUBLIC', 'true');
    expect(studioSocialEnabled('tiktok', 'owner')).toBe(true);
    m.limit.mockResolvedValueOnce({ success: false });
    expect((await start()).status).toBe(429);
    expect(m.tokens.create).not.toHaveBeenCalled();
  });
  it.each([true,false])('binds Pinterest private-board mode %s to one signed-in studio session', async allowSecret => {
    vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_ID','pinterest-id');
    vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_SECRET','fixture');
    m.account.createMany.mockResolvedValue({count:1});
    const res = await POST(eligibleRequest(origin+'/api/v1/autopost-web/connect',{method:'POST',headers:{origin},
      body:JSON.stringify({platform:'pinterest',includeSecretBoards:allowSecret})}));
    expect(res.status).toBe(200);
    const url = new URL((await res.json()).authorizationUrl);
    expect(url.searchParams.get('scope')?.includes('pins:write_secret')).toBe(allowSecret);
    const query = '?state='+url.searchParams.get('state')+'&code=fixture&includeSecretBoards=true';
    const provider = vi.fn().mockResolvedValueOnce(Response.json({access_token:'test',expires_in:600,token_type:'bearer',
      scope:'user_accounts:read boards:read boards:write pins:read pins:write boards:read_secret pins:write_secret'}))
      .mockResolvedValueOnce(Response.json({id:'42',username:'demo'}));
    vi.stubGlobal('fetch',provider);
    expect(location(await mastodonCallback(new Request(origin+'/api/v1/auth/mastodon/callback'+query))).searchParams.get('reason')).toBe('expired');
    const callback = () => pinterestCallback(new Request(origin+'/api/v1/auth/pinterest/callback'+query));
    m.session.mockResolvedValueOnce({user:{id:'other'}});
    expect(location(await callback()).searchParams.get('reason')).toBe('signed_out');
    expect(provider).not.toHaveBeenCalled();
    expect(location(await callback()).searchParams.get('status')).toBe('authorized');
    const saved=m.account.createMany.mock.calls[0][0].data;
    expect(saved).toMatchObject({userId:'owner',provider:'autopost_pinterest',providerAccountId:'pinterest:42'});
    expect(saved.scope.includes('pins:write_secret')).toBe(allowSecret);
    expect(location(await callback()).searchParams.get('reason')).toBe('expired');
    expect(provider).toHaveBeenCalledTimes(2);
  });
  it('connects Vimeo only when the token carries upload access', async () => {
    vi.stubEnv('AUTOPOST_VIMEO_CLIENT_ID','vimeo-id');
    vi.stubEnv('AUTOPOST_VIMEO_CLIENT_SECRET','fixture');
    m.account.createMany.mockResolvedValue({count:1});
    const begin = async () => { const res = await start('vimeo'); expect(res.status).toBe(200); return new URL((await res.json()).authorizationUrl); };
    const back = (url: URL) => vimeoCallback(new Request(origin+'/api/v1/auth/vimeo/callback?state='+url.searchParams.get('state')+'&code=fixture'));
    let url = await begin();
    expect(url.origin + url.pathname).toBe('https://api.vimeo.com/oauth/authorize');
    expect(url.searchParams.get('scope')).toBe('public private upload');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({access_token:'test',token_type:'bearer',scope:'public private',user:{uri:'/users/7'}})));
    expect(location(await back(url)).searchParams.get('reason')).toBe('vimeo_upload_pending');
    expect(m.account.createMany).not.toHaveBeenCalled();
    url = await begin();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({access_token:'test',token_type:'bearer',scope:'public private upload',user:{uri:'/users/7',name:'Demo'}})));
    expect(location(await back(url)).searchParams.get('status')).toBe('authorized');
    expect(m.account.createMany.mock.calls[0][0].data).toMatchObject({userId:'owner',provider:'autopost_vimeo',providerAccountId:'vimeo:7',expires_at:null,scope:'public private upload'});
    expect(location(await back(url)).searchParams.get('reason')).toBe('expired');
  });
  it('requires Threads credentials and consumes denied consent only for the matching studio session', async () => {
    vi.stubEnv('AUTOPOST_THREADS_CLIENT_ID','');
    vi.stubEnv('AUTOPOST_THREADS_CLIENT_SECRET','');
    expect((await start('threads')).status).toBe(403);
    expect(m.tokens.create).not.toHaveBeenCalled();
    vi.stubEnv('AUTOPOST_THREADS_CLIENT_ID','threads-client');
    vi.stubEnv('AUTOPOST_THREADS_CLIENT_SECRET','fixture');
    const state=await oauthState('threads');
    const query='?error=access_denied&state='+state;
    const req=new Request(origin+'/api/v1/auth/threads/callback'+query);
    const request=vi.fn();vi.stubGlobal('fetch',request);
    expect(location(await mastodonCallback(new Request(origin+'/api/v1/auth/mastodon/callback'+query))).searchParams.get('reason')).toBe('expired');
    m.session.mockResolvedValueOnce({user:{id:'other'}});
    expect(location(await threadsCallback(req)).searchParams.get('reason')).toBe('signed_out');
    expect(location(await threadsCallback(req)).searchParams.get('reason')).toBe('cancelled');
    expect(location(await threadsCallback(req)).searchParams.get('reason')).toBe('expired');
    expect(request).not.toHaveBeenCalled();
    expect(m.account.createMany).not.toHaveBeenCalled();
  });
  it('binds a Mastodon grant to its workspace and exchanges it once', async () => {
    vi.stubEnv('AUTOPOST_MASTODON_CLIENT_ID', 'mastodon-id');
    vi.stubEnv('AUTOPOST_MASTODON_CLIENT_SECRET', 'mastodon-secret');
    m.account.createMany.mockResolvedValue({ count: 1 });
    const state = await oauthState('mastodon');
    const req = new Request(origin + '/api/v1/auth/mastodon/callback?code=sample&state=' + state);
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'raw-access', scope: 'profile write:media write:statuses', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '42', acct: 'demo' }));
    vi.stubGlobal('fetch', request);
    m.session.mockResolvedValueOnce({ user: { id: 'other' } });
    expect(location(await mastodonCallback(req)).searchParams.get('reason')).toBe('signed_out');
    expect(request).not.toHaveBeenCalled();
    expect(location(await mastodonCallback(req)).searchParams.get('status')).toBe('authorized');
    const saved = m.account.createMany.mock.calls[0][0].data;
    expect(saved).toMatchObject({ provider: 'autopost_mastodon', userId: 'owner', providerAccountId: 'mastodon.social:42' });
    expect(saved.access_token).toMatch(/^soc1\./);
    expect(location(await mastodonCallback(req)).searchParams.get('reason')).toBe('expired');
    expect(request).toHaveBeenCalledTimes(2);
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', '');
    expect((await start('mastodon')).status).toBe(403);
  });
  it.each(['en','ru','es','pt-br','de','fr'])('restores %s from server state on cancellation and expired browser sign-in', async lang => {
    const response = await POST(eligibleRequest(origin+'/api/v1/autopost-web/connect',{
      method:'POST',headers:{origin},body:JSON.stringify({platform:'youtube',lang}),
    }));
    expect(response.status).toBe(200);
    const state = new URL((await response.json()).authorizationUrl).searchParams.get('state')!;
    m.session.mockResolvedValueOnce(null);
    for (const expected of ['signed_out','cancelled']) {
      const result = location(await handleConnectCallback(callback(state,'error=access_denied&lang=other')));
      expect(result.searchParams.get('lang')).toBe(lang);
      expect(result.searchParams.get('reason')).toBe(expected);
    }
  });
  it('checks the returning workspace and consumes a connection only once', async () => {
    const state = await oauthState();
    m.session.mockResolvedValueOnce({ user: { id: 'another-workspace' } });
    expect(location(await handleConnectCallback(callback(state))).searchParams.get('reason')).toBe('signed_out');
    expect(m.tokens.deleteMany).not.toHaveBeenCalled();
    const cancelled = location(await handleConnectCallback(callback(state, 'error=access_denied')));
    expect([cancelled.origin, cancelled.pathname, cancelled.searchParams.get('view'), cancelled.searchParams.get('reason')]).toEqual([origin, '/autopost/studio', 'channels', 'cancelled']);
    expect(location(await handleConnectCallback(callback(state))).searchParams.get('reason')).toBe('expired');
  });
  it('returns an expired attempt to channels without contacting the provider', async () => {
    const state = await oauthState();
    const stored = m.tokens.create.mock.calls[0][0].data;
    m.tokens.findUnique.mockResolvedValueOnce({ ...stored, expires: new Date(0) });
    const res = await consumeStudioState(state, 'youtube');
    expect(res).toBeInstanceOf(Response);
    expect(location(res as Response).searchParams.get('reason')).toBe('expired');
    expect(m.account.upsert).not.toHaveBeenCalled();
  });
  it.each(['youtube', 'mobile'] as const)('preserves the owner and callback for the %s path', async mode => {
    const browser = mode === 'youtube';
    const state = browser ? await oauthState() : signState({ k: 'device', e: 'external', r: 'autopost://channels', tz: 'Asia/Almaty', cb: connectCallbackUrl() });
    m.key.mockResolvedValue({ userId: 'mobile-owner' });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'sample-access', refresh_token: 'sample-refresh', scope: 'https://www.googleapis.com/auth/youtube.upload' }))
      .mockResolvedValueOnce(Response.json({ items: [{ id: 'channel-id', snippet: { title: 'Sample channel' } }] })));
    // The phone path waits for a tap on the confirmation page (connect-binding.ts); the studio session is bound already.
    const answer = await handleConnectCallback(callback(state));
    const target = location(browser ? answer : await tapOnConfirmPage(answer));
    expect(target.searchParams.get('channelId')).toBe('channel-id');
    expect(target.searchParams.get('status')).toBe('ok');
    expect(target.protocol).toBe(browser ? 'https:' : 'autopost:');
    expect(m.channel.upsert.mock.calls[0][0].create.userId).toBe(browser ? 'owner' : 'mobile-owner');
    expect(m.external).toHaveBeenCalledTimes(browser ? 0 : 1);
    expect(m.key).toHaveBeenCalledTimes(browser ? 0 : 2);
  });
  it.each(['instagram', 'tiktok', 'facebook'] as const)('links an eligible %s account to the same workspace', async platform => {
    const state = await oauthState(platform);
    m.social.mockResolvedValue([{ remoteId: '123', title: 'Demo', accessToken: 'sample', refreshToken: null, scope: 'test', expiresAt: null }]);
    const target = location(await completeSocialConnection(callback(state), platform));
    expect(target.pathname).toBe('/autopost/studio');
    expect(target.searchParams.get('status')).toBe('ok');
    expect(target.searchParams.get('platform')).toBe(platform);
    expect(m.channel.upsert.mock.calls[0][0].create.userId).toBe('owner');
    expect(m.socialAccount).toHaveBeenCalledOnce();
  });
  it('asks Facebook for Page publishing access and explains a grant without Pages', async () => {
    const res = await start('facebook');
    expect(res.status).toBe(200);
    const url = new URL((await res.json()).authorizationUrl);
    expect(url.hostname).toBe('www.facebook.com');
    expect(url.searchParams.get('scope')).toBe('pages_show_list,pages_read_engagement,pages_manage_posts');
    expect(url.searchParams.get('redirect_uri')).toBe(origin + '/api/v1/auth/facebook/callback');
    m.social.mockResolvedValue([]);
    const target = location(await completeSocialConnection(callback(url.searchParams.get('state')!), 'facebook'));
    expect([target.pathname, target.searchParams.get('platform'), target.searchParams.get('reason')]).toEqual(['/autopost/studio', 'facebook', 'facebook_no_page']);
    expect(m.channel.upsert).not.toHaveBeenCalled();
  });
  it('preserves an existing channel when it belongs to another workspace', async () => {
    const state = await oauthState('instagram');
    m.social.mockResolvedValue([{ remoteId: '123' }]);
    m.channel.findUnique.mockResolvedValue({ userId: 'another-owner' });
    const target = location(await completeSocialConnection(callback(state), 'instagram'));
    expect(target.searchParams.get('reason')).toBe('channel_taken');
    expect(m.channel.upsert).not.toHaveBeenCalled();
  });
});
