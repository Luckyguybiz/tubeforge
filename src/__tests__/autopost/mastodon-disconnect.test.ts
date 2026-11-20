// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/mastodon/disconnect/route';
import { sealToken } from '@/lib/autopost/social/security';
import { eligibleRequest } from './eligible-request';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), findFirst: vi.fn(), deleteMany: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: mocks.auth }));
vi.mock('@/server/db', () => ({ db: { account: mocks } }));
const origin = 'https://tubeforge.co';
const accountId = 'mastodon.social:77';
function disconnect() {
  return POST(eligibleRequest(origin + '/api/v1/autopost-web/mastodon/disconnect', {
    method: 'POST', headers: {origin}, body: JSON.stringify({accountId}),
  }));
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'x'.repeat(40));
  vi.stubEnv('AUTOPOST_MASTODON_CLIENT_ID', 'app');
  vi.stubEnv('AUTOPOST_MASTODON_CLIENT_SECRET', 'test-secret');
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', '');
  mocks.auth.mockResolvedValue({user:{id:'owner'}});
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}')));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function existing() {
  const encrypted = sealToken('fixture-token','owner:mastodon:'+accountId+':access');
  mocks.findFirst.mockResolvedValueOnce({id:'row',access_token:encrypted,session_state:'app'});
  return encrypted;
}

it('revokes a former tester’s own grant and conditionally removes the matching row', async () => {
  const encrypted = existing();
  mocks.deleteMany.mockResolvedValue({count:1});
  expect((await disconnect()).status).toBe(200);
  expect(mocks.findFirst.mock.calls[0][0].where).toMatchObject({userId:'owner',providerAccountId:accountId});
  expect(vi.mocked(fetch).mock.calls[0][0]).toBe('https://mastodon.social/oauth/revoke');
  expect(mocks.deleteMany.mock.calls[0][0].where).toMatchObject({userId:'owner',access_token:encrypted});
});

it('keeps a new grant when a reconnect wins the race', async () => {
  existing();
  mocks.deleteMany.mockResolvedValue({count:0});
  mocks.findFirst.mockResolvedValueOnce({id:'row'});
  expect((await disconnect()).status).toBe(409);
});

it('preserves the grant on provider failure and treats an absent grant as disconnected', async () => {
  existing();
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null,{status:503}));
  expect((await disconnect()).status).toBe(502);
  expect(mocks.deleteMany).not.toHaveBeenCalled();
  mocks.findFirst.mockResolvedValueOnce(null);
  expect((await disconnect()).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(1);
});
