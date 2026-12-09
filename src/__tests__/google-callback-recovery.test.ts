// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ callback: vi.fn(), connect: vi.fn(), lastError: null as unknown }));
vi.mock('@/server/auth', () => ({handlers: {GET: mocks.callback}, getLastAuthError: () => mocks.lastError}));
vi.mock('@/lib/autopost/youtube-connect', () => ({STATE_PREFIX: 'mobile-connect-', handleConnectCallback: mocks.connect}));
vi.mock('@/lib/autopost/apple-browser', () => ({appleStatePrefix: 'apple-', appleBrowserCallback: vi.fn()}));

import { GET } from '@/app/api/auth/[...nextauth]/route';
const base = 'https://tubeforge.co/api/auth/callback/';
function failed() {
  return new Response(null, {status: 302, headers: {location: '/api/auth/error?error=Configuration', 'set-cookie': 'cleanup=; Max-Age=0'}});
}
/** What the auth logger stores when Google refuses the code, as seen in production. */
function rejected(error: string, ageMs = 0) {
  return {
    name: 'CallbackRouteError',
    causeDetails: JSON.stringify({ err: { error, error_description: 'Invalid code verifier.' }, error, provider: 'google' }),
    time: new Date(Date.now() - ageMs).toISOString(),
  };
}
const withVerifier = { headers: { cookie: '__Secure-authjs.pkce.code_verifier=present' } };

describe('Google callback recovery', () => {
  beforeEach(() => { mocks.lastError = null; });

  it('offers a fresh sign-in when Google rejects the code of an earlier attempt', async () => {
    // Two presses of the sign-in button: the browser keeps the verifier of the second start.
    mocks.callback.mockResolvedValueOnce(failed());
    mocks.lastError = rejected('invalid_grant');
    const response = await GET(new NextRequest(base + 'google?code=opaque', withVerifier));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/login/retry');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });
  it('does not blame the visitor for a rejection that belongs to another request', async () => {
    mocks.callback.mockResolvedValueOnce(failed());
    mocks.lastError = rejected('invalid_grant', 60_000);
    expect((await GET(new NextRequest(base + 'google?code=opaque', withVerifier))).status).toBe(500);
  });
  it('keeps a wrong client secret visible as a server failure', async () => {
    mocks.callback.mockResolvedValueOnce(failed());
    mocks.lastError = rejected('invalid_client');
    expect((await GET(new NextRequest(base + 'google?code=opaque', withVerifier))).status).toBe(500);
  });
  it('leaves other providers on the plain failure', async () => {
    mocks.callback.mockResolvedValueOnce(failed());
    mocks.lastError = rejected('invalid_grant');
    expect((await GET(new NextRequest(base + 'apple?code=opaque', withVerifier))).status).toBe(500);
  });

  it('offers a fresh sign-in after a rejected attempt without a verifier', async () => {
    mocks.callback.mockResolvedValueOnce(failed());
    const response = await GET(new NextRequest(base + 'google?code=opaque'));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/login/retry');
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });
  it.each(['authjs.pkce.code_verifier', '__Secure-authjs.pkce.code_verifier'])('preserves unrelated configuration failures with %s present', async name => {
    mocks.callback.mockResolvedValueOnce(failed());
    expect((await GET(new NextRequest(base + 'google?code=opaque', {headers: {cookie: name + '=present'}}))).status).toBe(500);
  });
  it('keeps a successful redirect and the dedicated channel-connection handler', async () => {
    const success = Response.redirect('https://tubeforge.co/settings');
    mocks.callback.mockResolvedValueOnce(success);
    expect(await GET(new NextRequest(base + 'google?code=opaque'))).toBe(success);
    mocks.connect.mockResolvedValueOnce(success);
    expect(await GET(new NextRequest(base + 'google?state=mobile-connect-opaque'))).toBe(success);
    expect(mocks.connect).toHaveBeenCalledOnce();
  });
});
