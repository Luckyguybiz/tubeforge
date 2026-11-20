// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/android-test/route';
import { readAndroidTestRequest } from '@/lib/autopost/android-test';
import { consentTarget, requestAction, withdrawAction } from '@/lib/autopost/android-test-consent.mjs';

const m = vi.hoisted(() => ({ auth: vi.fn(), rate: vi.fn(), findUser: vi.fn(), last: vi.fn(), append: vi.fn(), lock: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: m.auth }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.rate }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));
vi.mock('@/server/db', () => {
  const auditLog = { findFirst: m.last, create: m.append };
  const tx = { auditLog, $queryRaw: m.lock };
  return { db: { auditLog, user: { findUnique: m.findUser }, $transaction: (fn: (value: typeof tx) => unknown) => fn(tx) } };
});

const origin = 'https://tubeforge.co';
const userId = 'qa-account';
const email = 'Tester@example.com';
const tag = consentTarget(userId, email);
const ask = { action: 'request', consent: true, tag, locale: 'en' };
const withdraw = { action: 'withdraw', tag, locale: 'en' };
function send(body: unknown, from = origin) {
  return POST(eligibleRequest(origin + '/api/v1/autopost-web/android-test', {
    method: 'POST', headers: { origin: from, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NEXT_PUBLIC_APP_URL', origin);
  m.auth.mockResolvedValue({ user: { id: userId } });
  m.rate.mockResolvedValue({ success: true });
  m.findUser.mockResolvedValue({ email });
  m.lock.mockResolvedValue([{ email }]);
  let last: { action: string; target: string; createdAt: Date } | null = null;
  m.last.mockImplementation(async () => last);
  m.append.mockImplementation(async ({ data }) => { last = data; return last; });
});
afterEach(() => vi.unstubAllEnvs());

describe('Android closed-test invitation requests', () => {
  it.each(['en', 'ru', 'es', 'kk', 'de', 'fr', 'pt-br'])('accepts requests and withdrawals in the rendered locale %s', async locale => {
    const saved = await send({ ...ask, locale });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ requested: true });
    const removed = await send({ ...withdraw, locale });
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ requested: false });
    expect(m.append.mock.calls.map(([{ data }]) => data.metadata.locale)).toEqual([locale, locale]);
  });
  it('shows the account address privately with no default request', async () => {
    expect(await readAndroidTestRequest(userId)).toEqual({ email, tag, requested: false });
    expect(m.append).not.toHaveBeenCalled();
  });
  it('requires the correct origin and an authenticated account', async () => {
    expect((await send(ask, 'https://example.com')).status).toBe(403);
    m.auth.mockResolvedValue(null);
    expect((await send(ask)).status).toBe(401);
    expect(m.append).not.toHaveBeenCalled();
  });
  it('requires explicit consent and refuses a caller-supplied destination address', async () => {
    expect((await send({ ...ask, consent: false })).status).toBe(400);
    expect((await send({ ...ask, email: 'other@example.com' })).status).toBe(400);
    expect(m.append).not.toHaveBeenCalled();
  });
  it('binds a request to both the current account and the displayed address', async () => {
    expect((await send({ ...ask, tag: consentTarget('other-account', email) })).status).toBe(409);
    m.lock.mockResolvedValue([{ email: 'new@example.com' }]);
    expect((await send(ask)).status).toBe(409);
    expect(m.append).not.toHaveBeenCalled();
  });
  it('retains a single consent decision on retry and excludes a changed address', async () => {
    expect(await (await send(ask)).json()).toEqual({ requested: true });
    await send(ask);
    expect(m.append).toHaveBeenCalledTimes(1);
    expect(m.append.mock.calls[0][0].data).toMatchObject({ action: requestAction, userId, target: tag, metadata: { locale: 'en', consentVersion: 1 } });
    expect(JSON.stringify(m.append.mock.calls[0][0])).not.toContain(email);
    expect((await readAndroidTestRequest(userId))?.requested).toBe(true);
    m.findUser.mockResolvedValue({ email: 'changed@example.com' });
    expect((await readAndroidTestRequest(userId))?.requested).toBe(false);
  });
  it('supports withdrawal and a later fresh request', async () => {
    await send(ask);
    await send(withdraw);
    await send(withdraw);
    expect((await readAndroidTestRequest(userId))?.requested).toBe(false);
    await send(ask);
    expect(m.append.mock.calls.map(([{ data }]) => data.action)).toEqual([requestAction, withdrawAction, requestAction]);
    const times = m.append.mock.calls.map(([{ data }]) => +data.createdAt);
    expect(times[0]).toBeLessThan(times[1]); expect(times[1]).toBeLessThan(times[2]);
  });
  it('allows withdrawal even when a new invitation request is rate-limited', async () => {
    await send(ask); m.rate.mockResolvedValue({ success: false });
    expect((await send(ask)).status).toBe(429);
    expect((await send(withdraw)).status).toBe(200);
    expect((await readAndroidTestRequest(userId))?.requested).toBe(false);
  });
});
