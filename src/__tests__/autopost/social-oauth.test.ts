// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exchangeSocialCode, socialAuthorizationUrl, tikTokenRequest } from '@/lib/autopost/social/oauth-api';
import { channelId, socialConfig, socialEnabled } from '@/lib/autopost/social/config';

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
    expect(tt.searchParams.get('redirect_uri')).toBe('https://tubeforge.co/api/v1/auth/tiktok/callback');
    expect(tt.searchParams.get('state')).toBe('state-1');
    expect(tt.searchParams.get('scope')).toContain('video.publish');
    expect(tt.toString()).not.toContain('tt-secret');
    const ig = new URL(socialAuthorizationUrl('instagram', 'state-2'));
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
      return Response.json(responses.shift());
    });
    expect(await exchangeSocialCode('instagram', 'code')).toEqual([{ remoteId: '123', title: 'creator', thumbnail: null, accessToken: 'page-token', refreshToken: null, expiresAt: null, scope: 'instagram_basic,instagram_content_publish,pages_read_engagement' }]);
  });

  it.each([
    ['123', [{ remoteId: '123', title: 'creator', accessToken: 'page-token' }]],
    ['999', []],
  ])('uses consent targets when a business Page is omitted by /me/accounts (Instagram grant %s)', async (grantedInstagram, expected) => {
    const permissions = ['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement'];
    const pageRead = vi.fn();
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
      if (endpoint.pathname.endsWith('/me/accounts')) return Response.json({ data: [] });
      if (endpoint.pathname.endsWith('/debug_token')) {
        expect(endpoint.searchParams.get('input_token')).toBe('long');
        return Response.json({ data: { is_valid: true, app_id: 'meta-client', granular_scopes: [
          { scope: 'pages_show_list', target_ids: ['42', '43'] },
          { scope: 'pages_read_engagement', target_ids: ['42'] },
          { scope: 'instagram_basic', target_ids: [grantedInstagram] },
          { scope: 'instagram_content_publish', target_ids: [grantedInstagram] },
        ] } });
      }
      pageRead(endpoint.pathname.split('/').at(-1));
      return Response.json({ id: '42', access_token: 'page-token', instagram_business_account: { id: '123', username: 'creator' } });
    });

    const result = await exchangeSocialCode('instagram', 'code');
    expect(pageRead.mock.calls).toEqual([['42']]);
    expect(result.map(({ remoteId, title, accessToken }) => ({ remoteId, title, accessToken }))).toEqual(expected);
  });
});
