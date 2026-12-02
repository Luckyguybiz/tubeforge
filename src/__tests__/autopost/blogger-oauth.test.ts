// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bloggerAuthorizationUrl, bloggerPkce, BloggerApiError, exchangeBloggerCode, refreshBloggerToken,
  revokeBloggerToken } from '@/lib/autopost/social/blogger-oauth';
import { failureNote } from '@/lib/autopost/social/failure-note';

const client = { clientId: 'blogger-client.apps.googleusercontent.com', clientSecret: 'blogger-secret' };
const SCOPE = 'https://www.googleapis.com/auth/blogger';
const VERIFIER = 'v'.repeat(64);
const STATE = 'a'.repeat(64);
const token = (extra: object = {}) => Response.json({ access_token: 'at-1', expires_in: 3599, refresh_token: 'rt-1', scope: SCOPE,
  token_type: 'Bearer', ...extra });
const blogs = (items: object[] | undefined) => Response.json({ kind: 'blogger#blogList', ...(items ? { items } : {}) });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));

afterEach(() => { vi.unstubAllGlobals(); });

describe('Blogger OAuth (Google, PKCE, offline access)', () => {
  it('asks for the blogger scope with offline access, consent, the state and an S256 challenge', () => {
    const pkce = bloggerPkce();
    expect(pkce.verifier).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(pkce.challenge).toBe(createHash('sha256').update(pkce.verifier).digest('base64url'));
    const url = new URL(bloggerAuthorizationUrl(client.clientId, STATE, pkce.challenge));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: client.clientId,
      redirect_uri: 'https://tubeforge.co/api/v1/auth/blogger/callback', response_type: 'code', scope: SCOPE,
      access_type: 'offline', prompt: 'consent', state: STATE, code_challenge: pkce.challenge, code_challenge_method: 'S256' });
    expect(() => bloggerAuthorizationUrl(client.clientId, 'short', pkce.challenge)).toThrow();
    expect(() => bloggerAuthorizationUrl(client.clientId, STATE, '')).toThrow();
  });

  it('exchanges the code with the verifier and returns every live blog as a channel', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(blogs([
      { kind: 'blogger#blog', id: '2399953', name: 'Cooking notes', url: 'http://cooking.blogspot.com/', status: 'LIVE' },
      { kind: 'blogger#blog', id: '7700112233', name: '', url: 'https://travel.blogspot.com/' },
      { kind: 'blogger#blog', id: '1', name: 'Gone', status: 'DELETED' },
      { kind: 'blogger#blog', id: 'not-a-number', name: 'Odd' },
    ]));
    vi.stubGlobal('fetch', fetcher);
    const before = Math.floor(Date.now() / 1000);
    const identities = await exchangeBloggerCode(client, { code: 'code-1', verifier: VERIFIER });
    expect(identities.map(i => [i.remoteId, i.title])).toEqual([['2399953', 'Cooking notes'], ['7700112233', 'travel.blogspot.com']]);
    expect(identities[0]).toMatchObject({ thumbnail: null, accessToken: 'at-1', refreshToken: 'rt-1', scope: SCOPE });
    expect(identities[0].expiresAt).toBeGreaterThanOrEqual(before + 3599);

    const [tokenUrl, tokenInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
    expect(tokenInit.method).toBe('POST');
    expect(form(tokenInit)).toEqual({ grant_type: 'authorization_code', code: 'code-1',
      redirect_uri: 'https://tubeforge.co/api/v1/auth/blogger/callback', code_verifier: VERIFIER,
      client_id: client.clientId, client_secret: 'blogger-secret' });
    const [listUrl, listInit] = fetcher.mock.calls[1] as [string, RequestInit];
    expect(listUrl).toBe('https://www.googleapis.com/blogger/v3/users/self/blogs');
    expect(listInit.headers).toEqual({ Authorization: 'Bearer at-1' });
  });

  it('explains an account without blogs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(blogs(undefined)));
    await expect(exchangeBloggerCode(client, { code: 'c', verifier: VERIFIER })).rejects.toThrow('blogger_no_blog');
  });

  it('needs the blogger scope and a refresh token before listing blogs', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token({ refresh_token: undefined }));
    vi.stubGlobal('fetch', fetcher);
    await expect(exchangeBloggerCode(client, { code: 'c', verifier: VERIFIER })).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    fetcher.mockResolvedValueOnce(token({ scope: 'https://www.googleapis.com/auth/blogger.readonly' }));
    await expect(exchangeBloggerCode(client, { code: 'c', verifier: VERIFIER })).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(exchangeBloggerCode(client, { code: 'c', verifier: 'short' })).rejects.toThrow('Incomplete Blogger authorization');
  });

  it('refreshes and keeps the refresh token when Google sends none', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token({ access_token: 'at-2', refresh_token: undefined }));
    vi.stubGlobal('fetch', fetcher);
    expect(await refreshBloggerToken(client, 'rt-1')).toMatchObject({ accessToken: 'at-2', refreshToken: null, scope: SCOPE });
    expect(form(fetcher.mock.calls[0][1] as RequestInit)).toEqual({ grant_type: 'refresh_token', refresh_token: 'rt-1',
      client_id: client.clientId, client_secret: 'blogger-secret' });
  });

  it('reports a refused refresh with a log-safe message (step, status and reason only)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(
      { error: 'invalid_grant', error_description: 'Token rt-1 has been expired or revoked.' }, { status: 400 })));
    const error = await refreshBloggerToken(client, 'rt-1').catch(e => e);
    expect(error).toBeInstanceOf(BloggerApiError);
    expect(error).toMatchObject({ status: 400, reason: 'invalid_grant' });
    expect(failureNote(error)).toBe('Blogger oauth2/token returned HTTP 400 (invalid_grant)');
    expect(failureNote(error)).not.toContain('rt-1');
  });

  it('revokes the grant at Google and treats 400 as already revoked', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('', { status: 200 })).mockResolvedValueOnce(new Response('', { status: 400 }))
      .mockRejectedValueOnce(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetcher);
    expect(await revokeBloggerToken('rt-1')).toBe(true);
    expect(await revokeBloggerToken('rt-1')).toBe(true);
    expect(await revokeBloggerToken('rt-1')).toBe(false);
    expect(fetcher.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/revoke');
    expect(form(fetcher.mock.calls[0][1] as RequestInit)).toEqual({ token: 'rt-1' });
  });
});
