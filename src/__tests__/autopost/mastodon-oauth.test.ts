// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { exchangeMastodonCode, mastodonAuthorizationUrl } from '@/lib/autopost/social/mastodon-oauth';

const client = { clientId: 'id', clientSecret: 'server-only-fixture-secret' };
const grant = { access_token: 'fixture', scope: 'profile write:media write:statuses', token_type: 'Bearer' };
afterEach(() => vi.unstubAllGlobals());

it('binds the token exchange to the browser challenge and reads the authorized account', async () => {
  const auth = new URL(mastodonAuthorizationUrl(client, 'state-a'));
  expect(auth.origin).toBe('https://mastodon.social');
  expect(auth.searchParams.get('code_challenge_method')).toBe('S256');
  expect(auth.href).not.toContain(client.clientSecret);
  const request = vi.fn().mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(Response.json({ id: '42', acct: 'testuser' }));
  vi.stubGlobal('fetch', request);
  expect(await exchangeMastodonCode(client, 'state-a', 'code')).toMatchObject({ remoteId: '42', title: 'testuser' });
  const form = request.mock.calls[0][1].body;
  const verifier = form.get('code_verifier');
  expect(createHash('sha256').update(verifier).digest('base64url')).toBe(auth.searchParams.get('code_challenge'));
  expect(form.get('redirect_uri')).toBe(auth.searchParams.get('redirect_uri'));
  expect(new URL(mastodonAuthorizationUrl(client, 'state-b')).searchParams.get('code_challenge')).not.toBe(auth.searchParams.get('code_challenge'));
  expect(request.mock.calls[1][1]).toMatchObject({ redirect: 'error', headers: { Authorization: 'Bearer fixture' } });
});

it('rejects a partial grant before reading the profile', async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ ...grant, scope: 'profile write:media' }));
  vi.stubGlobal('fetch', request);
  await expect(exchangeMastodonCode(client, 'state', 'code')).rejects.toThrow('permissions');
  expect(request).toHaveBeenCalledTimes(1);
});
