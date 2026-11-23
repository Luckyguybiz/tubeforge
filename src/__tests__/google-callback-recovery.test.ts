// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ callback: vi.fn(), connect: vi.fn() }));
vi.mock('@/server/auth', () => ({handlers: {GET: mocks.callback}, getLastAuthError: () => null}));
vi.mock('@/lib/autopost/youtube-connect', () => ({STATE_PREFIX: 'mobile-connect-', handleConnectCallback: mocks.connect}));
vi.mock('@/lib/autopost/apple-browser', () => ({appleStatePrefix: 'apple-', appleBrowserCallback: vi.fn()}));

import { GET } from '@/app/api/auth/[...nextauth]/route';
const base = 'https://tubeforge.co/api/auth/callback/';
function failed() {
  return new Response(null, {status: 302, headers: {location: '/api/auth/error?error=Configuration', 'set-cookie': 'cleanup=; Max-Age=0'}});
}
describe('Google callback recovery', () => {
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
