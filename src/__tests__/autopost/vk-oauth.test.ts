// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exchangeVkCode, refreshVkToken, VkIdError, vkAuthorizationUrl, vkPkce, revokeVkToken } from '@/lib/autopost/social/vk-oauth';
import { failureNote } from '@/lib/autopost/social/failure-note';

const client = { clientId: '54933861', serviceToken: null };
const STATE = 'a'.repeat(64);
const VERIFIER = 'v'.repeat(64);
const token = (extra: object = {}) => Response.json({ access_token: 'at-1', refresh_token: 'rt-1', id_token: 'jwt', token_type: 'Bearer',
  expires_in: 3600, user_id: 1234567, state: STATE, scope: 'vkid.personal_info video', ...extra });
const userInfo = (user: object = {}) => Response.json({ user: { user_id: '1234567', first_name: 'Ivan', last_name: 'Petrov',
  avatar: 'https://sun9-80.userapi.com/s/v1/ig2/a.jpg?size=100', ...user } });
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));

afterEach(() => { vi.unstubAllGlobals(); });

describe('VK ID OAuth 2.1 with PKCE', () => {
  it('opens id.vk.ru with the S256 challenge, the scopes and the fixed callback; the verifier never leaves the server', () => {
    const pkce = vkPkce();
    expect(pkce.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(pkce.challenge).toBe(createHash('sha256').update(pkce.verifier).digest('base64url'));
    const url = new URL(vkAuthorizationUrl('54933861', STATE, pkce.challenge));
    expect(url.origin + url.pathname).toBe('https://id.vk.ru/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ response_type: 'code', client_id: '54933861',
      redirect_uri: 'https://tubeforge.co/api/v1/auth/vk/callback', state: STATE, code_challenge: pkce.challenge,
      code_challenge_method: 'S256', scope: 'vkid.personal_info video' });
    expect(url.toString()).not.toContain(pkce.verifier);
    // VK ID wants a state of at least 32 characters.
    expect(() => vkAuthorizationUrl('54933861', 'short', pkce.challenge)).toThrow();
  });

  it('exchanges the code with the verifier, device_id and state, then names the channel after the person', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(userInfo());
    vi.stubGlobal('fetch', fetcher);
    const before = Math.floor(Date.now() / 1000);
    const identity = await exchangeVkCode(client, { code: 'code-1', verifier: VERIFIER, deviceId: 'device-1', state: STATE });
    expect(identity).toMatchObject({ remoteId: '1234567', title: 'Ivan Petrov', accessToken: 'at-1', refreshToken: 'rt-1',
      scope: 'vkid.personal_info video', deviceId: 'device-1', thumbnail: 'https://sun9-80.userapi.com/s/v1/ig2/a.jpg?size=100' });
    expect(identity.expiresAt).toBeGreaterThanOrEqual(before + 3600);

    const [tokenUrl, tokenInit] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(tokenUrl).toBe('https://id.vk.ru/oauth2/auth');
    expect(tokenInit.method).toBe('POST');
    expect(tokenInit.headers).toMatchObject({ 'Content-Type': 'application/x-www-form-urlencoded' });
    expect(form(tokenInit)).toEqual({ grant_type: 'authorization_code', code: 'code-1', code_verifier: VERIFIER,
      redirect_uri: 'https://tubeforge.co/api/v1/auth/vk/callback', device_id: 'device-1', state: STATE, client_id: '54933861' });
    const [infoUrl, infoInit] = fetcher.mock.calls[1] as [string, RequestInit];
    expect(infoUrl).toBe('https://id.vk.ru/oauth2/user_info');
    expect(form(infoInit)).toEqual({ client_id: '54933861', access_token: 'at-1' });
  });

  it('sends the service key when the VK app is confidential', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(userInfo());
    vi.stubGlobal('fetch', fetcher);
    await exchangeVkCode({ clientId: '54933861', serviceToken: 'svc' }, { code: 'c', verifier: VERIFIER, deviceId: 'd', state: STATE });
    expect(form(fetcher.mock.calls[0][1] as RequestInit).service_token).toBe('svc');
  });

  it('refuses a grant without video or without a refresh token before reading the account', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(token({ scope: 'vkid.personal_info' }));
    vi.stubGlobal('fetch', fetcher);
    const input = { code: 'c', verifier: VERIFIER, deviceId: 'd', state: STATE };
    await expect(exchangeVkCode(client, input)).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    fetcher.mockResolvedValueOnce(token({ refresh_token: undefined }));
    await expect(exchangeVkCode(client, input)).rejects.toMatchObject({ code: 'auth', providerCode: 'scope_missing' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('refuses an answer for another request or another account', async () => {
    const input = { code: 'c', verifier: VERIFIER, deviceId: 'd', state: STATE };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(token({ state: 'b'.repeat(64) })));
    await expect(exchangeVkCode(client, input)).rejects.toThrow('another request');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(token()).mockResolvedValueOnce(userInfo({ user_id: 99 })));
    await expect(exchangeVkCode(client, input)).rejects.toThrow('another account');
  });

  it('refreshes with the refresh token, the device_id and a fresh state, and returns the next pair', async () => {
    const fetcher = vi.fn().mockImplementationOnce(async (_url: string, init: RequestInit) =>
      Response.json({ access_token: 'at-2', refresh_token: 'rt-2', expires_in: 3600, user_id: 1234567, state: form(init).state,
        scope: 'vkid.personal_info video' }));
    vi.stubGlobal('fetch', fetcher);
    expect(await refreshVkToken(client, 'rt-1', 'device-1')).toMatchObject({ accessToken: 'at-2', refreshToken: 'rt-2' });
    const sent = form(fetcher.mock.calls[0][1] as RequestInit);
    expect(sent).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'rt-1', device_id: 'device-1', client_id: '54933861' });
    expect(sent.state).toMatch(/^[A-Za-z0-9_-]{32,}$/);
  });

  it('reports a VK ID refusal with a log-safe message (step, status and error identifier only)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(
      { error: 'invalid_grant', error_description: 'refresh token rt-1 expired' }, { status: 400 })));
    const error = await refreshVkToken(client, 'rt-1', 'device-1').catch(e => e);
    expect(error).toBeInstanceOf(VkIdError);
    expect(error).toMatchObject({ status: 400, error: 'invalid_grant' });
    expect(failureNote(error)).toBe('VK ID /oauth2/auth returned HTTP 400 (invalid_grant)');
    expect(failureNote(error)).not.toContain('rt-1');
    // Some refusals arrive with HTTP 200.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ error: 'invalid_client' })));
    await expect(refreshVkToken(client, 'rt-1', 'device-1')).rejects.toMatchObject({ status: 200, error: 'invalid_client' });
  });

  it('withdraws the grant at VK ID', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ response: 1 }));
    vi.stubGlobal('fetch', fetcher);
    expect(await revokeVkToken('54933861', 'at-1')).toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe('https://id.vk.ru/oauth2/revoke');
    expect(form(fetcher.mock.calls[0][1] as RequestInit)).toEqual({ client_id: '54933861', access_token: 'at-1' });
  });
});
