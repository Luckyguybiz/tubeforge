// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { exchangeVimeoCode, vimeoAuthorizationUrl, VIMEO_UPLOAD_SCOPE_MISSING } from '@/lib/autopost/social/vimeo-oauth';

const client = { clientId: 'app', clientSecret: 'fixture' };
const grant = (scope: string) => Response.json({ access_token: 'token', token_type: 'bearer', scope, user: { uri: '/users/12345', name: 'Demo Studio' }, app: {} });
afterEach(() => vi.unstubAllGlobals());

it('asks for public, private and upload access with the registered callback', () => {
  const url = new URL(vimeoAuthorizationUrl('app', 'studio.state'));
  expect(url.origin + url.pathname).toBe('https://api.vimeo.com/oauth/authorize');
  expect(Object.fromEntries(url.searchParams)).toEqual({ response_type: 'code', client_id: 'app', state: 'studio.state',
    redirect_uri: 'https://tubeforge.co/api/v1/auth/vimeo/callback', scope: 'public private upload' });
  expect(() => vimeoAuthorizationUrl('', 'state')).toThrow();
});

it('exchanges the code with Basic auth and a JSON body for a non-expiring identity', async () => {
  const req = vi.fn().mockResolvedValueOnce(grant('public private upload interact'));
  vi.stubGlobal('fetch', req);
  expect(await exchangeVimeoCode(client, 'code')).toEqual({ remoteId: '12345', title: 'Demo Studio', thumbnail: null,
    accessToken: 'token', refreshToken: null, expiresAt: null, scope: 'public private upload' });
  const [url, options] = req.mock.calls[0];
  expect(url).toBe('https://api.vimeo.com/oauth/access_token');
  expect(options.method).toBe('POST');
  expect(options.headers.Authorization).toBe('Basic ' + Buffer.from('app:fixture').toString('base64'));
  expect(options.headers.Accept).toBe('application/vnd.vimeo.*+json;version=3.4');
  expect(JSON.parse(options.body)).toEqual({ grant_type: 'authorization_code', code: 'code', redirect_uri: 'https://tubeforge.co/api/v1/auth/vimeo/callback' });
});

it('refuses a token without upload access and a failed exchange', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(grant('public private')));
  await expect(exchangeVimeoCode(client, 'code')).rejects.toThrow(VIMEO_UPLOAD_SCOPE_MISSING);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 })));
  await expect(exchangeVimeoCode(client, 'code')).rejects.toThrow('HTTP 400');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ access_token: 't', token_type: 'bearer', scope: 'upload', user: { uri: '/channels/1' } })));
  await expect(exchangeVimeoCode(client, 'code')).rejects.toThrow();
});
