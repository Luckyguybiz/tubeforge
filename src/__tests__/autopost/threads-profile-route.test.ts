// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

const m = vi.hoisted(() => ({ user: vi.fn(), access: vi.fn() }));
vi.mock('@/lib/autopost/browser-auth', () => ({ requireBrowserUser: m.user }));
vi.mock('@/lib/autopost/social/grant-delivery', () => ({ grantAccess: m.access }));
const { GET } = await import('@/app/api/v1/autopost-web/threads/profile/route');
const req = (id: string) => new Request('https://tubeforge.co/api/v1/autopost-web/threads/profile?accountId=' + encodeURIComponent(id));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('requires a signed-in studio user', async () => {
  m.user.mockResolvedValue(NextResponse.json({}, { status: 401 }));
  expect((await GET(req('threads:1'))).status).toBe(401);
  expect(m.access).not.toHaveBeenCalled();
});

it('rejects identifiers that are not Threads profiles', async () => {
  m.user.mockResolvedValue({ userId: 'u' });
  expect((await GET(req('urn:li:person:x'))).status).toBe(400);
});

it('returns the username of the profile that owns the grant', async () => {
  m.user.mockResolvedValue({ userId: 'u' });
  m.access.mockResolvedValue({ token: 'tok' });
  const fetcher = vi.fn().mockResolvedValue(Response.json({ id: '42', username: 'nikita.shorts' }));
  vi.stubGlobal('fetch', fetcher);
  const res = await GET(req('threads:42'));
  expect(await res.json()).toMatchObject({ accountId: 'threads:42', name: '@nikita.shorts' });
  expect(m.access).toHaveBeenCalledWith('u', 'threads', 'threads:42');
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
});

it('does not show a profile that answers with a different id', async () => {
  m.user.mockResolvedValue({ userId: 'u' });
  m.access.mockResolvedValue({ token: 'tok' });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ id: '7', username: 'other' })));
  expect((await GET(req('threads:42'))).status).toBe(403);
});
