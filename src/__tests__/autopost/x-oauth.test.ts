// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exchangeXCode, refreshXToken, revokeXToken, xAuthorizationUrl, XOAuthError, xPkce } from '@/lib/autopost/social/x-oauth';
import { newMeter } from '@/lib/autopost/social/x-post';
import { failureNote } from '@/lib/autopost/social/failure-note';

const client = { clientId: 'Y2xpZW50LWlkOjE6Y2k', clientSecret: 'secret-1' };
const BASIC = 'Basic ' + Buffer.from('Y2xpZW50LWlkOjE6Y2k:secret-1').toString('base64');
const STATE = 'a'.repeat(64);
const VERIFIER = 'v'.repeat(64);
const SCOPE = 'tweet.read tweet.write users.read media.write offline.access';
const token = (extra: object = {}) => Response.json({ token_type: 'bearer', expires_in: 7200, access_token: 'at-1', refresh_token: 'rt-1',
  scope: SCOPE, ...extra });
const me = (data: object = {}) => Response.json({ data: { id: '1234567890', name: 'Nikita', username: 'tubeforge',
  profile_image_url: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg', ...data } });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));

afterEach(() => { vi.unstubAllGlobals(); });

describe('X OAuth 2.0 with PKCE', () => {
  it('opens x.com/i/oauth2/authorize with the S256 challenge, the posting scopes and the fixed callback', () => {
    const pkce = xPkce();
    expect(pkce.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(pkce.challenge).toBe(createHash('sha256').update(pkce.verifier).digest('base64url'));
    const url = new URL(xAuthorizationUrl(client.clientId, STATE, pkce.challenge));
    expect(url.origin + url.pathname).toBe('https://x.com/i/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ response_type: 'code', client_id: client.clientId,
      redirect_uri: 'https://tubeforge.co/api/v1/auth/x/callback', scope: SCOPE, state: STATE,
      code_challenge: pkce.challenge, code_challenge_method: 'S256' });
    expect(url.toString()).not.toContain(pkce.verifier);
    expect(url.toString()).not.toContain(client.clientSecret);
    expect(() => xAuthorizationUrl(client.clientId, 'short', pkce.challenge)).toThrow();
  });

  it('exchanges the code with HTTP Basic client authentication and the verifier, then names the channel @username', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(me());
    vi.stubGlobal('fetch', fetcher);
    const meter = newMeter();
    const before = Math.floor(Date.now() / 1000);
    const identity = await exchangeXCode(client, { code: 'code-1', verifier: VERIFIER }, meter);
    expect(identity).toMatchObject({ remoteId: '1234567890', title: '@tubeforge', accessToken: 'at-1', refreshToken: 'rt-1', scope: SCOPE,
      thumbnail: 'https://pbs.twimg.com/profile_images/1/a_bigger.jpg' });
    expect(identity!.expiresAt).toBeGreaterThanOrEqual(before + 7200);

    const [tokenUrl, tokenInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe('https://api.x.com/2/oauth2/token');
    expect(tokenInit.method).toBe('POST');
    expect(tokenInit.headers).toEqual({ Authorization: BASIC, 'Content-Type': 'application/x-www-form-urlencoded' });
    // client_secret_basic: neither the id nor the secret travel in the body.
    expect(form(tokenInit)).toEqual({ grant_type: 'authorization_code', code: 'code-1',
      redirect_uri: 'https://tubeforge.co/api/v1/auth/x/callback', code_verifier: VERIFIER });

    const [meUrl, meInit] = fetcher.mock.calls[1] as [string, RequestInit];
    expect(meUrl).toBe('https://api.x.com/2/users/me?user.fields=profile_image_url%2Cprotected');
    expect(meInit.headers).toMatchObject({ Authorization: 'Bearer at-1' });
    // One billable User read.
    expect(meter).toEqual({ media: 0, create: 0, read: 1 });
  });

  it('refuses a grant without tweet.write, media.write or a refresh token before reading the account', async () => {
    const input = { code: 'c', verifier: VERIFIER };
    for (const extra of [{ scope: 'tweet.read users.read media.write offline.access' }, { scope: 'tweet.read tweet.write users.read offline.access' },
      { refresh_token: undefined }]) {
      const fetcher = vi.fn().mockResolvedValueOnce(token(extra));
      vi.stubGlobal('fetch', fetcher);
      await expect(exchangeXCode(client, input, newMeter())).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it('does not offer a protected account as a channel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(me({ protected: true })));
    expect(await exchangeXCode(client, { code: 'c', verifier: VERIFIER }, newMeter())).toBeNull();
  });

  it('refreshes with Basic auth and returns the next pair (refresh tokens are single use)', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token({ access_token: 'at-2', refresh_token: 'rt-2' }));
    vi.stubGlobal('fetch', fetcher);
    expect(await refreshXToken(client, 'rt-1')).toMatchObject({ accessToken: 'at-2', refreshToken: 'rt-2' });
    const init = fetcher.mock.calls[0][1] as RequestInit;
    expect(init.headers).toMatchObject({ Authorization: BASIC });
    expect(form(init)).toEqual({ grant_type: 'refresh_token', refresh_token: 'rt-1' });
  });

  it('reports a refusal with a log-safe message (route, status and error identifier only)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(
      { error: 'invalid_request', error_description: 'Value passed for the token rt-1 was invalid.' }, { status: 400 })));
    const error = await refreshXToken(client, 'rt-1').catch(e => e);
    expect(error).toBeInstanceOf(XOAuthError);
    expect(error).toMatchObject({ status: 400, error: 'invalid_request' });
    expect(failureNote(error)).toBe('X /2/oauth2/token returned HTTP 400 (invalid_request)');
    expect(failureNote(error)).not.toContain('rt-1');
  });

  it('revokes a token at X with Basic auth', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ revoked: true }));
    vi.stubGlobal('fetch', fetcher);
    expect(await revokeXToken(client, 'rt-1')).toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe('https://api.x.com/2/oauth2/revoke');
    expect((fetcher.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: BASIC });
    expect(form(fetcher.mock.calls[0][1] as RequestInit)).toEqual({ token: 'rt-1' });
  });
});
