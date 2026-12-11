// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SocialApiError } from '@/lib/autopost/social/api';
import { failureNote } from '@/lib/autopost/social/failure-note';
import { exchangeOkCode, OkApiError, OkAuthError, okAuthorizationUrl, okMethod, okSignature, refreshOkToken } from '@/lib/autopost/social/ok-oauth';

const client = { clientId: '512005764106', publicKey: 'CBAPUBLICKEY1', secret: 'SECRETKEY0123456789' };
const STATE = 'a'.repeat(64);
const md5 = (value: string) => createHash('md5').update(value, 'utf8').digest('hex');
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));
const token = (extra: object = {}) => Response.json({ access_token: 'at-1', token_type: 'session', refresh_token: 'rt-1', expires_in: '2592000', ...extra });
const me = (user: object = {}) => Response.json({ uid: '577777777777', name: 'Иван Петров', first_name: 'Иван', last_name: 'Петров',
  pic128x128: 'https://i.mycdn.me/i?r=abc', ...user });
/** Answers the OK API by method name; the token endpoint by its URL. */
function okServer(answers: { token?: () => Response; permissions?: Record<string, boolean>; user?: () => Response }) {
  return vi.fn(async (url: string, init: RequestInit) => {
    if (url === 'https://api.ok.ru/oauth/token.do') return (answers.token ?? token)();
    const body = form(init);
    if (body.method === 'users.hasAppPermission') return new Response(String(answers.permissions?.[body.ext_perm] ?? true));
    if (body.method === 'users.getCurrentUser') return (answers.user ?? me)();
    throw new Error('unexpected ' + body.method);
  });
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('OK server OAuth', () => {
  it('opens connect.ok.ru with the rights separated by semicolons, the fixed callback and the state', () => {
    const url = new URL(okAuthorizationUrl('512005764106', STATE));
    expect(url.origin + url.pathname).toBe('https://connect.ok.ru/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: '512005764106', scope: 'VALUABLE_ACCESS;LONG_ACCESS_TOKEN;VIDEO_CONTENT',
      response_type: 'code', redirect_uri: 'https://tubeforge.co/api/v1/auth/ok/callback', layout: 'm', state: STATE });
    expect(() => okAuthorizationUrl('512005764106', 'short')).toThrow();
  });

  it('signs a session call as apiok.ru describes: sorted key=value pairs, then md5(access_token + secret), lower case', () => {
    const params = { method: 'users.getCurrentUser', format: 'json', application_key: 'CBAPUBLICKEY1', fields: 'uid,name' };
    const expected = md5('application_key=CBAPUBLICKEY1fields=uid,nameformat=jsonmethod=users.getCurrentUser' + md5('at-1' + client.secret));
    expect(okSignature(params, 'at-1', client.secret)).toBe(expected);
    // The token itself is never part of the signed string.
    expect(okSignature({ ...params, access_token: 'at-1' }, 'at-1', client.secret)).toBe(expected);
  });

  it('exchanges the code with the secret, checks the rights, then names the channel after the person', async () => {
    const fetcher = okServer({});
    vi.stubGlobal('fetch', fetcher);
    const before = Math.floor(Date.now() / 1000);
    const identity = await exchangeOkCode(client, 'code-1');
    expect(identity).toMatchObject({ remoteId: '577777777777', title: 'Иван Петров', thumbnail: 'https://i.mycdn.me/i?r=abc',
      accessToken: 'at-1', refreshToken: 'rt-1', scope: 'VALUABLE_ACCESS;LONG_ACCESS_TOKEN;VIDEO_CONTENT' });
    expect(identity.expiresAt).toBeGreaterThanOrEqual(before + 2592000);

    const [tokenUrl, tokenInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe('https://api.ok.ru/oauth/token.do');
    expect(tokenInit.method).toBe('POST');
    expect(form(tokenInit)).toEqual({ grant_type: 'authorization_code', code: 'code-1', redirect_uri: 'https://tubeforge.co/api/v1/auth/ok/callback',
      client_id: '512005764106', client_secret: client.secret });
    const api = (fetcher.mock.calls.slice(1) as [string, RequestInit][]).map(([url, init]) => ({ url, body: form(init) }));
    expect(api.map(c => c.body.ext_perm ?? c.body.method)).toEqual(['VALUABLE_ACCESS', 'VIDEO_CONTENT', 'users.getCurrentUser']);
    for (const call of api) {
      expect(call.url).toBe('https://api.ok.ru/fb.do');
      expect(call.body).toMatchObject({ application_key: 'CBAPUBLICKEY1', format: 'json', access_token: 'at-1' });
      const { sig, access_token: _token, ...signed } = call.body;
      expect(sig).toBe(okSignature(signed, 'at-1', client.secret));
      // The secret signs the call but never travels with it.
      expect(JSON.stringify(call.body)).not.toContain(client.secret);
    }
  });

  it('refuses a grant without video uploads or without a refresh token before reading the profile', async () => {
    const noVideo = okServer({ permissions: { VIDEO_CONTENT: false } });
    vi.stubGlobal('fetch', noVideo);
    await expect(exchangeOkCode(client, 'c')).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    expect((noVideo.mock.calls as [string, RequestInit][]).some(([, init]) => form(init).method === 'users.getCurrentUser')).toBe(false);

    vi.stubGlobal('fetch', okServer({ token: () => token({ refresh_token: undefined }) }));
    await expect(exchangeOkCode(client, 'c')).rejects.toBeInstanceOf(SocialApiError);
  });

  it('keeps only the OAuth error identifier of a refusal, never the description or the secret', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'invalid_request', error_description: 'Expired code SECRETKEY0123456789' }, { status: 400 })));
    const error = await exchangeOkCode(client, 'c').catch(e => e);
    expect(error).toBeInstanceOf(OkAuthError);
    expect(error.error).toBe('invalid_request');
    expect(error.message).not.toContain('SECRET');
    expect(failureNote(error)).not.toContain('SECRET');
  });

  it('renews with the refresh token and keeps it, since OK returns a new access token only', async () => {
    const fetcher = vi.fn(async () => Response.json({ access_token: 'at-2', expires_in: 1800 }));
    vi.stubGlobal('fetch', fetcher);
    const renewed = await refreshOkToken(client, 'rt-1');
    expect(renewed).toMatchObject({ accessToken: 'at-2', refreshToken: 'rt-1' });
    expect(form((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1])).toEqual({ grant_type: 'refresh_token', refresh_token: 'rt-1',
      client_id: '512005764106', client_secret: client.secret });
  });

  it('turns an API error into its code and field, without the message that can echo parameters', async () => {
    const fetcher = vi.fn(async () => Response.json({ error_code: 100, error_msg: 'PARAM : at-1 echoed', error_field: 'vid' }));
    const error = await okMethod(client, 'at-1', 'video.update', { vid: '1' }, fetcher as unknown as typeof fetch).catch(e => e) as OkApiError;
    expect(error).toBeInstanceOf(OkApiError);
    expect(error).toMatchObject({ code: 100, field: 'vid' });
    expect(error.message).not.toContain('at-1');
    // Methods that return nothing answer with an empty body.
    const empty = vi.fn(async () => new Response(''));
    await expect(okMethod(client, 'at-1', 'video.update', { vid: '1' }, empty as unknown as typeof fetch)).resolves.toBeNull();
  });
});
