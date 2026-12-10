// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/mastodon/profile/route';
import { sealToken } from '@/lib/autopost/social/security';
import { eligibleRequest } from './eligible-request';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), findFirst: vi.fn(), limit: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: mocks.auth }));
vi.mock('@/server/db', () => ({ db: { account: { findFirst: mocks.findFirst } } }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: mocks.limit }));
const origin = 'https://tubeforge.co';
const accountId = 'mastodon.social:77';
const ask = (body: unknown = { accountId }, headers: Record<string, string> = { origin }) => POST(eligibleRequest(
  origin + '/api/v1/autopost-web/mastodon/profile', { method: 'POST', headers, body: JSON.stringify(body) }));
const mastodon = (data: unknown, status = 200) => vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(data), { status }));
const grant = (expires_at: number | null = null) => ({ access_token: sealToken('fixture-token', 'owner:mastodon:' + accountId + ':access'), expires_at });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'x'.repeat(40));
  mocks.auth.mockResolvedValue({ user: { id: 'owner' } });
  mocks.limit.mockResolvedValue({ success: true });
  mocks.findFirst.mockResolvedValue(grant());
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('reads the name of the owner’s own account from mastodon.social and stores nothing', async () => {
  mastodon({ id: '77', acct: 'clip_maker', display_name: 'Clip Maker', note: 'ignored' });
  const response = await ask();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ acct: 'clip_maker' });
  expect(mocks.findFirst.mock.calls[0][0].where).toEqual({ userId: 'owner', provider: 'autopost_mastodon', providerAccountId: accountId });
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe('https://mastodon.social/api/v1/accounts/verify_credentials');
  expect(init).toMatchObject({ headers: { Authorization: 'Bearer fixture-token' }, redirect: 'error' });
  expect(init?.method).toBeUndefined();
  expect(mocks.limit).toHaveBeenCalledWith({ identifier: 'mastodon-profile:owner', limit: 60, window: 600 });
});

it('refuses a visitor without a session and a request from another site before it reads anything', async () => {
  mocks.auth.mockResolvedValueOnce(null);
  expect((await ask()).status).toBe(401);
  expect((await ask({ accountId }, { origin: 'https://example.org' })).status).toBe(403);
  expect((await ask({ accountId }, {})).status).toBe(403);
  expect(mocks.findFirst).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  ['a phone channel on another server', { accountId: 'mastodon:77@example.org' }],
  ['a number without the server', { accountId: '77' }],
  ['an extra field', { accountId, token: 'x' }],
  ['no account', {}],
])('rejects %s', async (_name, body) => {
  expect((await ask(body)).status).toBe(400);
  expect(mocks.findFirst).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('answers 404 for an account of another profile and for an ended grant without calling Mastodon', async () => {
  mocks.findFirst.mockResolvedValueOnce(null);
  let response = await ask();
  expect(response.status).toBe(404);
  expect((await response.json()).error.code).toBe('channel_lost');
  mocks.findFirst.mockResolvedValueOnce(grant(Math.floor(Date.now() / 1000) - 60));
  response = await ask();
  expect(response.status).toBe(404);
  mocks.findFirst.mockResolvedValueOnce({ access_token: null, expires_at: null });
  expect((await ask()).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it('stops at the limit before it reads the grant', async () => {
  mocks.limit.mockResolvedValueOnce({ success: false });
  expect((await ask()).status).toBe(429);
  expect(mocks.findFirst).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('gives no name when Mastodon refuses, answers for another account or sends an odd name', async () => {
  mastodon({ error: 'The access token is invalid' }, 401);
  expect((await ask()).status).toBe(502);
  mastodon({ id: '78', acct: 'someone_else' });
  expect((await ask()).status).toBe(502);
  mastodon({ id: '77', acct: '<b>name</b>' });
  expect((await ask()).status).toBe(502);
  mastodon({ id: '77' });
  expect((await ask()).status).toBe(502);
  vi.mocked(fetch).mockRejectedValueOnce(new Error('timeout'));
  const response = await ask();
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: { code: 'provider_error', message: 'Could not read the account from Mastodon' } });
});

it('gives no name when the stored token was sealed for another profile', async () => {
  mocks.findFirst.mockResolvedValueOnce({ access_token: sealToken('fixture-token', 'other:mastodon:' + accountId + ':access'), expires_at: null });
  expect((await ask()).status).toBe(502);
  expect(fetch).not.toHaveBeenCalled();
});
