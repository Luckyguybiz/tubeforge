// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tapOnConfirmPage } from './connect-confirm-helper';

const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), start: vi.fn(), finish: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(),
  tokens: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() }, key: vi.fn(),
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect,
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/lib/autopost/social/bluesky-oauth', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/bluesky-oauth')>(),
  startBlueskyAuthorization: m.start, finishBlueskyAuthorization: m.finish,
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: start } = await import('@/app/api/v1/auth/bluesky/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/bluesky/callback/route');
const { GET: clientMetadata } = await import('@/app/api/v1/auth/bluesky/client-metadata.json/route');
const { openToken } = await import('@/lib/autopost/social/security');
const { IdentityError } = await import('@/lib/autopost/social/atproto-identity');
const { newDpopKey, BLUESKY_CLIENT_ID } = await import('@/lib/autopost/social/bluesky-oauth');

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const ISSUER = 'https://bsky.social';
const pending = { issuer: ISSUER, tokenEndpoint: ISSUER + '/oauth/token', revocationEndpoint: null, did: DID, verifier: 'v', kid: 'k1', dpopKey: newDpopKey() };
const request = (body: object) => new Request('https://tubeforge.co/api/v1/auth/bluesky/start', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_BLUESKY_CLIENT_KEYS', JSON.stringify({ ...pending.dpopKey, kid: 'k1' }));
  m.user.mockResolvedValue({ userId: 'owner', apiKeyId: 'key-1' });
  m.limit.mockResolvedValue({ success: true });
  let row: { token: string; identifier: string; expires: Date } | null = null;
  m.tokens.create.mockImplementation(async ({ data }) => { row = data; });
  m.tokens.findUnique.mockImplementation(async ({ where }) => row?.token === where.token ? row : null);
  m.tokens.deleteMany.mockImplementation(async () => { const count = row ? 1 : 0; row = null; return { count }; });
  m.key.mockResolvedValue({ id: 'key-1' });
  m.channel.findUnique.mockResolvedValue(null);
  m.account.findUnique.mockResolvedValue(null);
  m.reconnect.mockResolvedValue(undefined);
  m.start.mockImplementation(async (_account: string | null, state: string) => ({
    authorizationUrl: ISSUER + '/oauth/authorize?client_id=x&request_uri=urn:1&test_state=' + state, pending,
  }));
  m.finish.mockResolvedValue({
    identity: { remoteId: DID, title: 'Alice', thumbnail: null, accessToken: 'at-1', refreshToken: 'rt-1', expiresAt: 2_000_000_000, scope: 'atproto transition:generic' },
    session: { v: 1, did: DID, pds: 'https://pds.example.com', issuer: ISSUER, tokenEndpoint: pending.tokenEndpoint, revocationEndpoint: null, kid: 'k1', dpopKey: pending.dpopKey },
  });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('connecting Bluesky from the phone app', () => {
  it('starts from the typed handle, then stores the DPoP session sealed with the channel', async () => {
    const res = await start(request({ redirectUri: 'autopost://channels', timezone: 'Asia/Almaty', handle: '@alice.bsky.social' }));
    expect(res.status).toBe(200);
    expect(m.start).toHaveBeenCalledWith('@alice.bsky.social', expect.stringMatching(/^[a-f0-9]{64}$/));
    const state = new URL((await res.json()).authorizationUrl).searchParams.get('test_state')!;

    const back = await tapOnConfirmPage(await callback(new Request(`https://tubeforge.co/api/v1/auth/bluesky/callback?state=${state}&iss=${encodeURIComponent(ISSUER)}&code=c-1`)));
    const location = new URL(back.headers.get('location')!);
    expect(location.href.split('?')[0]).toBe('autopost://channels');
    expect(Object.fromEntries(location.searchParams)).toMatchObject({ status: 'ok', channelId: 'bluesky:' + DID });
    expect(m.finish).toHaveBeenCalledWith(expect.objectContaining({ issuer: ISSUER, did: DID, verifier: 'v' }), 'c-1', ISSUER);
    expect(m.channel.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ id: 'bluesky:' + DID, platform: 'BLUESKY', title: 'Alice' }) }));
    const saved = m.account.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ provider: 'autopost_bluesky', providerAccountId: 'bluesky:' + DID, token_type: 'DPoP', session_state: BLUESKY_CLIENT_ID });
    const context = 'owner:bluesky:bluesky:' + DID;
    expect(openToken(saved.access_token, context + ':access')).toBe('at-1');
    expect(openToken(saved.refresh_token, context + ':refresh')).toBe('rt-1');
    expect(JSON.parse(openToken(saved.id_token, context + ':session'))).toMatchObject({ did: DID, dpopKey: { d: pending.dpopKey.d } });
    expect(saved.id_token).not.toContain(pending.dpopKey.d);
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.bluesky.connect', target: 'bluesky:' + DID }) });

    // The state works once.
    const again = await callback(new Request(`https://tubeforge.co/api/v1/auth/bluesky/callback?state=${state}&iss=x&code=c-1`));
    expect(again.status).toBe(400);
  });

  it('explains an unknown handle without creating any state', async () => {
    m.start.mockRejectedValue(new IdentityError('handle_not_found'));
    const res = await start(request({ redirectUri: 'autopost://channels', handle: 'nobody.example.com' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('handle_not_found');
    expect(m.tokens.create).not.toHaveBeenCalled();
  });

  it('stays closed to people outside the test group until it is opened', async () => {
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    expect((await start(request({ redirectUri: 'autopost://channels' }))).status).toBe(503);
    vi.stubEnv('AUTOPOST_BLUESKY_PUBLIC', 'true');
    expect((await start(request({ redirectUri: 'autopost://channels' }))).status).toBe(200);
    expect(m.start).toHaveBeenCalledWith(null, expect.any(String));
  });

  it('reports a sign-in with another account than the typed one', async () => {
    const res = await start(request({ redirectUri: 'autopost://channels', handle: 'alice.bsky.social' }));
    const state = new URL((await res.json()).authorizationUrl).searchParams.get('test_state')!;
    m.finish.mockRejectedValue(new Error('bluesky_other_account'));
    const back = await tapOnConfirmPage(await callback(new Request(`https://tubeforge.co/api/v1/auth/bluesky/callback?state=${state}&iss=${encodeURIComponent(ISSUER)}&code=c`)));
    expect(Object.fromEntries(new URL(back.headers.get('location')!).searchParams)).toEqual({ status: 'error', reason: 'bluesky_other_account' });
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('serves the client metadata document with public keys only', async () => {
    const res = clientMetadata();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const doc = await res.json();
    expect(doc.client_id).toBe(BLUESKY_CLIENT_ID);
    // bsky.social refuses PAR with invalid_client_metadata unless client_uri is a parent URL of client_id.
    expect(BLUESKY_CLIENT_ID.startsWith(doc.client_uri.replace(/\/?$/, '/'))).toBe(true);
    for (const key of ['logo_uri', 'tos_uri', 'policy_uri', 'client_uri']) expect(new URL(doc[key]).origin).toBe(new URL(BLUESKY_CLIENT_ID).origin);
    expect(JSON.stringify(doc)).not.toContain(pending.dpopKey.d);
    vi.stubEnv('AUTOPOST_BLUESKY_CLIENT_KEYS', '');
    expect(clientMetadata().status).toBe(404);
  });
});
