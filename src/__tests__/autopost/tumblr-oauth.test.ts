// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exchangeTumblrCode, refreshTumblrToken, TumblrApiError, tumblrAuthorizationUrl } from '@/lib/autopost/social/tumblr-oauth';
import { failureNote } from '@/lib/autopost/social/failure-note';

const client = { clientId: 'consumer-key', clientSecret: 'consumer-secret' };
const UUID = 't:0aY0xL2Fi1OFJg4YxpmegQ';
const token = (extra: object = {}) => Response.json({ access_token: 'at-1', expires_in: 2520, id_token: false,
  refresh_token: 'rt-1', scope: 'write offline_access', token_type: 'bearer', ...extra });
const userInfo = (blogs: object[]) => Response.json({ meta: { status: 200, msg: 'OK' }, response: { user: { name: 'me', blogs } } });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));

afterEach(() => { vi.unstubAllGlobals(); });

describe('Tumblr OAuth 2.0', () => {
  it('asks for basic, write and offline_access with the state and the fixed callback', () => {
    const url = new URL(tumblrAuthorizationUrl('consumer-key', 'state-1'));
    expect(url.origin + url.pathname).toBe('https://www.tumblr.com/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: 'consumer-key', response_type: 'code',
      scope: 'basic write offline_access', state: 'state-1', redirect_uri: 'https://tubeforge.co/api/v1/auth/tumblr/callback' });
    expect(() => tumblrAuthorizationUrl('consumer-key', '')).toThrow();
  });

  it('exchanges the code and names the channel after the primary blog', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(userInfo([
      { name: 'side-blog', uuid: 't:SideBlogUuid0000', primary: false, type: 'public' },
      { name: 'main-blog', uuid: UUID, title: 'Main', primary: true, type: 'public',
        avatar: [{ width: 512, url: 'https://64.media.tumblr.com/a512.png' }, { width: 128, url: 'https://64.media.tumblr.com/a128.png' }] },
    ]));
    vi.stubGlobal('fetch', fetcher);
    const before = Math.floor(Date.now() / 1000);
    const identity = await exchangeTumblrCode(client, 'code-1');
    expect(identity).toMatchObject({ remoteId: UUID, title: 'main-blog', thumbnail: 'https://64.media.tumblr.com/a128.png',
      accessToken: 'at-1', refreshToken: 'rt-1', scope: 'write offline_access' });
    expect(identity.expiresAt).toBeGreaterThanOrEqual(before + 2520);

    const [tokenUrl, tokenInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe('https://api.tumblr.com/v2/oauth2/token');
    expect(tokenInit.method).toBe('POST');
    expect(form(tokenInit)).toEqual({ grant_type: 'authorization_code', code: 'code-1',
      redirect_uri: 'https://tubeforge.co/api/v1/auth/tumblr/callback', client_id: 'consumer-key', client_secret: 'consumer-secret' });
    expect((tokenInit.headers as Record<string, string>)['User-Agent']).toBe('TubeForge-AutoPost/1.0');
    const [infoUrl, infoInit] = fetcher.mock.calls[1] as [string, RequestInit];
    expect(infoUrl).toBe('https://api.tumblr.com/v2/user/info');
    expect(infoInit.headers).toMatchObject({ Authorization: 'Bearer at-1', 'User-Agent': 'TubeForge-AutoPost/1.0' });
  });

  it('falls back to the public avatar route when the blog lists no avatar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(userInfo([{ name: 'main', uuid: UUID, primary: true }])));
    expect((await exchangeTumblrCode(client, 'c')).thumbnail).toBe(`https://api.tumblr.com/v2/blog/${encodeURIComponent(UUID)}/avatar/128`);
  });

  it.each([
    ['no primary blog', [{ name: 'side', uuid: UUID, primary: false }]],
    ['a private primary blog', [{ name: 'main', uuid: UUID, primary: true, type: 'private' }]],
    ['a primary blog without a unique id', [{ name: 'main', primary: true }]],
  ])('refuses %s', async (_case, blogs) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(userInfo(blogs)));
    await expect(exchangeTumblrCode(client, 'c')).rejects.toThrow('tumblr_no_blog');
  });

  it('needs write and a refresh token before reading the account', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token({ refresh_token: undefined, scope: 'basic write' }));
    vi.stubGlobal('fetch', fetcher);
    await expect(exchangeTumblrCode(client, 'c')).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    fetcher.mockResolvedValueOnce(token({ scope: 'basic offline_access' }));
    await expect(exchangeTumblrCode(client, 'c')).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('refreshes with the single-use refresh token and returns the next one', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token({ access_token: 'at-2', refresh_token: 'rt-2' }));
    vi.stubGlobal('fetch', fetcher);
    expect(await refreshTumblrToken(client, 'rt-1')).toMatchObject({ accessToken: 'at-2', refreshToken: 'rt-2' });
    expect(form(fetcher.mock.calls[0][1] as RequestInit)).toEqual({ grant_type: 'refresh_token', refresh_token: 'rt-1',
      client_id: 'consumer-key', client_secret: 'consumer-secret' });
  });

  it('reports a refused refresh with a log-safe message (path, status and subcode only)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(
      { meta: { status: 401, msg: 'Unauthorized' }, errors: [{ title: 'rt-1 expired', code: 1016 }] }, { status: 401 })));
    const error = await refreshTumblrToken(client, 'rt-1').catch(e => e);
    expect(error).toBeInstanceOf(TumblrApiError);
    expect(error).toMatchObject({ status: 401, subcode: 1016 });
    expect(failureNote(error)).toBe('Tumblr /v2/oauth2/token returned HTTP 401 (1016)');
    expect(failureNote(error)).not.toContain('rt-1');
  });
});
