// @vitest-environment node
/**
 * A connection belongs to whoever started it. The attack: somebody starts a
 * connection under their own key and sends the provider link to a victim;
 * the victim signs in and their channel must not land in the attacker's
 * account. Also covers the fixed return addresses of the YouTube start.
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tapOnConfirmPage } from './connect-confirm-helper';

const m = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), planRoom: vi.fn(), reconnect: vi.fn(), settings: vi.fn(), key: vi.fn(), person: vi.fn(),
  tokens: { create: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() },
  channel: { findUnique: vi.fn(), upsert: vi.fn() }, account: { findUnique: vi.fn(), upsert: vi.fn() },
  autopost: vi.fn(), audit: vi.fn(), external: { upsert: vi.fn(), update: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'fixture-auth', AUTH_GOOGLE_ID: 'google-client', AUTH_GOOGLE_SECRET: 'google-secret' } }));
vi.mock('@/lib/autopost/billing/entitlement', () => ({ assertPlanRoom: m.planRoom }));
vi.mock('@/lib/autopost/service', () => ({
  afterReconnect: m.reconnect, ensureSettings: m.settings,
  AutopostError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
}));
vi.mock('@/server/db', () => {
  const tx = { channel: m.channel, account: m.account, autopostChannel: { upsert: m.autopost }, auditLog: { create: m.audit },
    externalUser: { update: m.external.update } };
  return { db: { ...tx, verificationToken: m.tokens, apiKey: { findFirst: m.key }, user: { findUnique: m.person },
    externalUser: m.external, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});

const { POST: tumblrStart } = await import('@/app/api/v1/auth/tumblr/start/route');
const { GET: tumblrCallback } = await import('@/app/api/v1/auth/tumblr/callback/route');
const { POST: youtubeStart } = await import('@/app/api/v1/auth/youtube/start/route');
const { GET: youtubeCallback } = await import('@/app/api/v1/auth/youtube/callback/route');
const { POST: finish } = await import('@/app/api/v1/auth/connect/finish/route');
const { GET: confirm } = await import('@/app/api/v1/auth/connect/confirm/route');
const { signState, connectCallbackUrl, isAllowedRedirect } = await import('@/lib/autopost/youtube-connect');
const { verifierMatches, maskEmail } = await import('@/lib/autopost/connect-binding');

const UUID = 't:0aY0xL2Fi1OFJg4YxpmegQ';
const VERIFIER = 'v'.repeat(20) + '-attacker-kept-this-secret-0123456789';
const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
/** Two people: the attacker starts, the victim owns the channel. */
const KEYS: Record<string, string> = { 'attacker-key': 'attacker', 'victim-key': 'victim' };
const as = (apiKeyId: string) => m.user.mockResolvedValue({ userId: KEYS[apiKeyId], apiKeyId });
const json = (path: string, body: object) => new Request('https://tubeforge.co' + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const tumblrGrant = () => vi.fn()
  .mockResolvedValueOnce(Response.json({ access_token: 'at-1', refresh_token: 'rt-1', expires_in: 2520, scope: 'write offline_access' }))
  .mockResolvedValueOnce(Response.json({ meta: { status: 200 }, response: { user: { name: 'victim', blogs: [{ name: 'victim-blog', uuid: UUID, primary: true, type: 'public' }] } } }));
const googleGrant = () => vi.fn()
  .mockResolvedValueOnce(Response.json({ access_token: 'g-at', refresh_token: 'g-rt', expires_in: 3600, scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly' }))
  .mockResolvedValueOnce(Response.json({ items: [{ id: 'UCvictim', snippet: { title: 'Victim channel' } }] }));
const params = (response: Response) => new URL(response.headers.get('location')!).searchParams;

/** The attacker starts a Tumblr connection under their own key and copies the provider link. */
async function attackerLink(body: object = {}) {
  as('attacker-key');
  const res = await tumblrStart(json('/api/v1/auth/tumblr/start', { redirectUri: 'autopost://channels', timezone: 'UTC', ...body }));
  expect(res.status).toBe(200);
  return new URL((await res.json()).authorizationUrl).searchParams.get('state')!;
}
/** The victim signs in to Tumblr from that link; Tumblr sends their browser to our callback. */
const victimReturns = (state: string) => tumblrCallback(new Request(`https://tubeforge.co/api/v1/auth/tumblr/callback?code=victim-code&state=${state}`));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('CRON_SECRET', 'c'.repeat(40));
  vi.stubEnv('AUTOPOST_UNBOUND_CONNECT', '');
  vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_ID', 'consumer-key');
  vi.stubEnv('AUTOPOST_TUMBLR_CLIENT_SECRET', 'consumer-secret');
  vi.stubEnv('AUTOPOST_TUMBLR_PUBLIC', 'true');
  m.limit.mockResolvedValue({ success: true });
  const rows = new Map<string, { token: string; identifier: string; expires: Date }>();
  m.tokens.create.mockImplementation(async ({ data }) => { rows.set(data.token, data); });
  m.tokens.findUnique.mockImplementation(async ({ where }) => rows.get(where.token) ?? null);
  m.tokens.deleteMany.mockImplementation(async ({ where }) => {
    const row = rows.get(where.token);
    if (!row || (where.identifier && row.identifier !== where.identifier)) return { count: 0 };
    rows.delete(where.token);
    return { count: 1 };
  });
  m.key.mockImplementation(async ({ where }) => KEYS[where.id] && (!where.userId || where.userId === KEYS[where.id])
    ? { id: where.id, userId: KEYS[where.id] } : null);
  m.person.mockImplementation(async ({ where }) => ({ email: where.id === 'attacker' ? 'attacker@example.com' : 'victim@example.com' }));
  m.channel.findUnique.mockResolvedValue(null);
  m.account.findUnique.mockResolvedValue(null);
  m.account.upsert.mockResolvedValue({ id: 'account-1' });
  m.audit.mockResolvedValue({});
  m.reconnect.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('a provider link sent to someone else (apps up to 1.2.6, no binding)', () => {
  it('never connects the channel on the callback alone', async () => {
    const state = await attackerLink();
    const provider = tumblrGrant();
    vi.stubGlobal('fetch', provider);
    const page = await victimReturns(state);
    expect(page.status).toBe(200);
    expect(page.headers.get('location')).toBeNull();
    const html = await page.clone().text();
    // The page names the account the channel would join, so the victim sees it is not theirs.
    expect(html).toContain('a•••@example.com');
    expect(html).toContain('Tumblr');
    expect(page.headers.get('set-cookie')).toMatch(/^__Host-autopost-connect=[a-f0-9]{64}; .*HttpOnly; SameSite=Strict/);
    expect(provider).not.toHaveBeenCalled();
    expect(m.channel.upsert).not.toHaveBeenCalled();
    expect(m.account.upsert).not.toHaveBeenCalled();
  });

  it('refuses a confirmation without the cookie of the browser that saw the page', async () => {
    const state = await attackerLink();
    const page = await victimReturns(state);
    const id = page.headers.get('set-cookie')!.match(/=([a-f0-9]{64});/)![1];
    vi.stubGlobal('fetch', tumblrGrant());
    const url = `https://tubeforge.co/api/v1/auth/connect/confirm?connection=${id}&decision=connect`;
    // Even knowing the id: no cookie (another machine), or a cross-site request carrying it.
    expect((await confirm(new Request(url))).status).toBe(403);
    expect((await confirm(new Request(url, { headers: { cookie: `__Host-autopost-connect=${'0'.repeat(64)}` } }))).status).toBe(403);
    expect((await confirm(new Request(url, { headers: { cookie: `__Host-autopost-connect=${id}`, 'sec-fetch-site': 'cross-site' } }))).status).toBe(403);
    expect(m.channel.upsert).not.toHaveBeenCalled();
    // The id cannot be finished through the app API either: there is no verifier to match.
    as('attacker-key');
    const claimed = await finish(json('/api/v1/auth/connect/finish', { connection: id, codeVerifier: VERIFIER }));
    expect(claimed.status).toBe(403);
    expect(m.channel.upsert).not.toHaveBeenCalled();
  });

  it('cancel spends the connection without touching the provider', async () => {
    const state = await attackerLink();
    const provider = vi.fn();
    vi.stubGlobal('fetch', provider);
    const back = await tapOnConfirmPage(await victimReturns(state), 'cancel');
    expect(Object.fromEntries(params(back))).toEqual({ status: 'error', reason: 'cancelled' });
    expect(provider).not.toHaveBeenCalled();
    expect(m.channel.upsert).not.toHaveBeenCalled();
  });

  it('connects for the person who started, once, after their tap in the same browser', async () => {
    const state = await attackerLink();
    vi.stubGlobal('fetch', tumblrGrant());
    const page = await victimReturns(state);
    const back = await tapOnConfirmPage(page.clone());
    expect(back.headers.get('location')!.split('?')[0]).toBe('autopost://channels');
    expect(Object.fromEntries(params(back))).toEqual({ status: 'ok', channelId: 'tumblr:' + UUID, count: '1' });
    expect(back.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(m.channel.upsert.mock.calls[0][0].create.userId).toBe('attacker');
    expect((await tapOnConfirmPage(page)).status).toBe(400);
    expect(m.channel.upsert).toHaveBeenCalledTimes(1);
  });

  it('AUTOPOST_UNBOUND_CONNECT=off asks old apps to update instead of starting', async () => {
    vi.stubEnv('AUTOPOST_UNBOUND_CONNECT', 'off');
    as('attacker-key');
    const old = await tumblrStart(json('/api/v1/auth/tumblr/start', { redirectUri: 'autopost://channels' }));
    expect(old.status).toBe(426);
    expect((await old.json()).error.code).toBe('app_update_required');
    const youtube = await youtubeStart(json('/api/v1/auth/youtube/start', { redirectUri: 'autopost://channels' }));
    expect(youtube.status).toBe(426);
    expect(m.tokens.create).not.toHaveBeenCalled();
    expect((await attackerLink({ codeChallenge: challengeOf(VERIFIER) }))).toMatch(/^[a-f0-9]{64}$/);
  });

  it('AUTOPOST_UNBOUND_CONNECT=allow keeps the old immediate connection as an emergency switch', async () => {
    vi.stubEnv('AUTOPOST_UNBOUND_CONNECT', 'allow');
    const state = await attackerLink();
    vi.stubGlobal('fetch', tumblrGrant());
    expect(params(await victimReturns(state)).get('status')).toBe('ok');
  });
});

describe('a bound connection (codeChallenge)', () => {
  it('hands the provider answer only to the app that holds the verifier', async () => {
    const state = await attackerLink({ codeChallenge: challengeOf(VERIFIER) });
    const provider = tumblrGrant();
    vi.stubGlobal('fetch', provider);
    const back = await victimReturns(state);
    expect(back.headers.get('location')!.split('?')[0]).toBe('autopost://channels');
    const { status, connection } = Object.fromEntries(params(back));
    expect(status).toBe('confirm');
    expect(connection).toMatch(/^[a-f0-9]{64}$/);
    expect(provider).not.toHaveBeenCalled();
    expect(m.channel.upsert).not.toHaveBeenCalled();

    // The attacker holds the verifier, but the id went to the victim's device: a state they know does not help.
    as('attacker-key');
    expect((await finish(json('/api/v1/auth/connect/finish', { connection: state, codeVerifier: VERIFIER }))).status).toBe(404);
    // The victim's app holds the id, but not the attacker's verifier, and it is another account.
    as('victim-key');
    const victim = await finish(json('/api/v1/auth/connect/finish', { connection, codeVerifier: 'w'.repeat(43) }));
    expect(victim.status).toBe(403);
    expect((await victim.json()).error.code).toBe('connection_mismatch');
    expect((await finish(json('/api/v1/auth/connect/finish', { connection, codeVerifier: VERIFIER }))).status).toBe(403);
    // A bound connection cannot be confirmed in the browser instead.
    expect((await confirm(new Request(`https://tubeforge.co/api/v1/auth/connect/confirm?connection=${connection}&decision=connect`,
      { headers: { cookie: `__Host-autopost-connect=${connection}`, 'sec-fetch-site': 'same-origin' } }))).status).toBe(400);
    expect(m.channel.upsert).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
  });

  it('finishes for the initiator with the matching verifier, once', async () => {
    const state = await attackerLink({ codeChallenge: challengeOf(VERIFIER) });
    vi.stubGlobal('fetch', tumblrGrant());
    const connection = params(await victimReturns(state)).get('connection')!;
    as('attacker-key');
    const wrong = await finish(json('/api/v1/auth/connect/finish', { connection, codeVerifier: 'x'.repeat(43) }));
    expect(wrong.status).toBe(403);
    const done = await finish(json('/api/v1/auth/connect/finish', { connection, codeVerifier: VERIFIER }));
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual({ status: 'ok', channelId: 'tumblr:' + UUID, count: '1' });
    expect(m.channel.upsert.mock.calls[0][0].create.userId).toBe('attacker');
    expect((await finish(json('/api/v1/auth/connect/finish', { connection, codeVerifier: VERIFIER }))).status).toBe(404);
  });

  it('rejects malformed challenges and verifiers', async () => {
    as('attacker-key');
    expect((await tumblrStart(json('/api/v1/auth/tumblr/start', { redirectUri: 'autopost://channels', codeChallenge: 'short' }))).status).toBe(400);
    expect(verifierMatches(VERIFIER, challengeOf(VERIFIER))).toBe(true);
    expect(verifierMatches(VERIFIER + 'x', challengeOf(VERIFIER))).toBe(false);
    expect(verifierMatches('short', challengeOf('short'))).toBe(false);
    expect(maskEmail('person@example.com')).toBe('p•••@example.com');
    expect(maskEmail(null)).toBeNull();
  });
});

describe('YouTube from the phone app', () => {
  const youtubeState = async (body: object = {}) => {
    as('attacker-key');
    const res = await youtubeStart(json('/api/v1/auth/youtube/start', { redirectUri: 'autopost://channels', timezone: 'UTC', ...body }));
    expect(res.status).toBe(200);
    return new URL((await res.json()).authorizationUrl).searchParams.get('state')!;
  };
  const googleReturns = (state: string) =>
    youtubeCallback(new Request(`https://tubeforge.co/api/v1/auth/youtube/callback?code=victim-code&state=${encodeURIComponent(state)}`));

  it('asks before linking a channel reached through someone else\'s link', async () => {
    const state = await youtubeState();
    const google = googleGrant();
    vi.stubGlobal('fetch', google);
    const page = await googleReturns(state);
    expect(page.status).toBe(200);
    expect(await page.clone().text()).toContain('YouTube');
    expect(google).not.toHaveBeenCalled();
    expect(m.channel.upsert).not.toHaveBeenCalled();
    const back = await tapOnConfirmPage(page);
    expect(Object.fromEntries(params(back))).toEqual({ status: 'ok', channelId: 'UCvictim' });
    expect(m.channel.upsert.mock.calls[0][0].create.userId).toBe('attacker');
  });

  it('binds the connection to the verifier of the starting app', async () => {
    const state = await youtubeState({ codeChallenge: challengeOf(VERIFIER) });
    vi.stubGlobal('fetch', googleGrant());
    const back = await googleReturns(state);
    expect(params(back).get('status')).toBe('confirm');
    const connection = params(back).get('connection')!;
    as('victim-key');
    expect((await finish(json('/api/v1/auth/connect/finish', { connection, codeVerifier: VERIFIER }))).status).toBe(403);
    as('attacker-key');
    const done = await finish(json('/api/v1/auth/connect/finish', { connection, codeVerifier: VERIFIER }));
    expect(await done.json()).toEqual({ status: 'ok', channelId: 'UCvictim' });
  });
});

describe('YouTube start return address (open redirect)', () => {
  it('accepts only the fixed return addresses', async () => {
    expect(isAllowedRedirect('autopost://channels')).toBe(true);
    expect(isAllowedRedirect('https://tubeforge.co/autopost')).toBe(true);
    for (const target of ['https://evil.example/', 'http://tubeforge.co/autopost', 'https://tubeforge.co.evil.example/autopost',
      'https://tubeforge.co/autopost/../logout', 'autopost://other', 'javascript:alert(1)', '//evil.example', 'not a url']) {
      expect(isAllowedRedirect(target)).toBe(false);
    }
    as('attacker-key');
    const res = await youtubeStart(json('/api/v1/auth/youtube/start', { redirectUri: 'https://evil.example/phish' }));
    expect(res.status).toBe(400);
  });

  it('does not redirect anywhere for a state signed with another address before the fix', async () => {
    const state = signState({ k: 'attacker-key', e: null, r: 'https://evil.example/phish', cb: connectCallbackUrl(), tz: null });
    const google = vi.fn();
    vi.stubGlobal('fetch', google);
    const res = await youtubeCallback(new Request(`https://tubeforge.co/api/v1/auth/youtube/callback?error=access_denied&state=${encodeURIComponent(state)}`));
    expect(res.status).toBe(400);
    expect(res.headers.get('location')).toBeNull();
    expect(google).not.toHaveBeenCalled();
  });
});

describe('the phone app secret format (mobile connect-binding.ts)', () => {
  it('accepts a 64 hex verifier with its standard base64 SHA-256 made url-safe', async () => {
    const { CodeChallenge, CodeVerifier } = await import('@/lib/autopost/connect-binding');
    const verifier = createHash('sha256').update('phone').digest('hex');
    // The app gets the digest as standard base64 (expo-crypto) and replaces + and / and drops the padding.
    const challenge = createHash('sha256').update(verifier).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(CodeVerifier.safeParse(verifier).success).toBe(true);
    expect(CodeChallenge.safeParse(challenge).success).toBe(true);
    expect(verifierMatches(verifier, challenge)).toBe(true);
  });
});
