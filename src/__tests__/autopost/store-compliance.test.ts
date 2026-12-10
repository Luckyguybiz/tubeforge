// @vitest-environment node
/**
 * Store compliance of Auto Post billing, with the database and Stripe mocked (no Stripe calls leave the test):
 * account deletion with website and store plans, the Google Play build guard on every checkout and portal
 * route, and one free trial per person.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eligibleRequest } from './eligible-request';

vi.hoisted(() => {
  process.env.AUTOPOST_MEDIA_DIR = '/tmp/autopost-test-media';
});

type Sub = {
  userId: string; source: string; externalId: string; status: string; plan: string; interval: string | null;
  willRenew: boolean; periodEnd: Date | null; trialEnd: Date | null; productId?: string; updatedAt?: Date;
};
type Where = { userId?: string; source?: string | { in: string[] }; externalId?: string; status?: { not: string }; OR?: unknown[] };

const m = vi.hoisted(() => ({
  auth: vi.fn(), rate: vi.fn(), sendEmail: vi.fn(),
  checkout: vi.fn(), portal: vi.fn(), customer: vi.fn(),
  retrieve: vi.fn(), cancel: vi.fn(), list: vi.fn(),
  subs: [] as Sub[],
  user: null as Record<string, unknown> | null,
  userDelete: vi.fn(), keysRevoke: vi.fn(), audit: vi.fn(),
}));

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'test-secret', AUTH_GOOGLE_ID: 'cid', AUTH_GOOGLE_SECRET: 'gsecret' } }));
vi.mock('@/server/auth', () => ({ auth: m.auth }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => ({ userId: 'u1', apiKeyId: 'key_1', monthlyQuota: 1000, monthlyUsage: 0 }) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.rate }));
vi.mock('@/lib/email', () => ({ sendEmail: m.sendEmail, sendEmailWithReceipt: vi.fn(async () => true) }));
vi.mock('stripe', () => ({ default: class {
  checkout = { sessions: { create: m.checkout } };
  billingPortal = { sessions: { create: m.portal } };
  customers = { create: m.customer };
  subscriptions = { retrieve: m.retrieve, cancel: m.cancel, list: m.list };
} }));

function matches(s: Sub, where: Where) {
  if (where.userId && s.userId !== where.userId) return false;
  if (typeof where.source === 'string' && s.source !== where.source) return false;
  if (where.source && typeof where.source === 'object' && !where.source.in.includes(s.source)) return false;
  if (where.externalId && s.externalId !== where.externalId) return false;
  if (where.status?.not && s.status === where.status.not) return false;
  if (where.OR && !(s.trialEnd !== null || s.status === 'trialing')) return false;
  return true;
}

vi.mock('@/server/db', () => ({ db: {
  user: {
    findUnique: vi.fn(async () => m.user),
    updateMany: vi.fn(async () => ({ count: 1 })),
    delete: m.userDelete,
  },
  apiKey: { updateMany: m.keysRevoke },
  auditLog: { create: m.audit },
  account: { findMany: vi.fn(async () => []) },
  channel: { count: vi.fn(async () => 1), findMany: vi.fn(async () => []) },
  uploadJob: { count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
  verificationToken: { findUnique: vi.fn(async () => null), deleteMany: vi.fn(async () => ({ count: 0 })) },
  autopostSubscription: {
    findMany: vi.fn(async ({ where }: { where: Where }) => m.subs.filter(s => matches(s, where))),
    count: vi.fn(async ({ where }: { where: Where }) => m.subs.filter(s => matches(s, where)).length),
    upsert: vi.fn(async ({ where, update }: { where: { source_externalId: { source: string; externalId: string } }; update: Partial<Sub> }) => {
      const row = m.subs.find(s => s.source === where.source_externalId.source && s.externalId === where.source_externalId.externalId);
      if (row) Object.assign(row, update);
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Where; data: Partial<Sub> }) => {
      m.subs.filter(s => matches(s, where)).forEach(s => Object.assign(s, data));
    }),
  },
} }));

import { DELETE as deleteAccountRoute } from '@/app/api/v1/mobile/account/route';
import { GET as mobileBilling } from '@/app/api/v1/mobile/billing/route';
import { POST as mobileCheckout } from '@/app/api/v1/mobile/billing/checkout/route';
import { POST as mobilePortal } from '@/app/api/v1/mobile/billing/portal/route';
import { GET as webBilling, POST as webBillingAction } from '@/app/api/v1/autopost-web/billing/route';
import { POST as webCheckout } from '@/app/api/v1/autopost-web/billing/checkout/route';
import { POST as webPortal } from '@/app/api/v1/autopost-web/billing/portal/route';

const later = () => new Date(Date.now() + 30 * 86400_000);
const sub = (over: Partial<Sub>): Sub => ({
  userId: 'u1', source: 'STRIPE', externalId: 'sub_1', status: 'active', plan: 'SOLO', interval: 'year',
  willRenew: true, periodEnd: later(), trialEnd: null, ...over,
});
const stripeSub = (status: string) => ({
  id: 'sub_1', status, cancel_at_period_end: false, trial_end: null, trial_start: null,
  metadata: { product: 'autopost', userId: 'u1', plan: 'SOLO', interval: 'year' },
  items: { data: [{ price: { recurring: { interval: 'year' } }, current_period_end: Math.floor(later().getTime() / 1000) }] },
});

const PLAY = { 'x-autopost-distribution': 'play' };
function app(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request('https://tubeforge.co/api/v1/mobile' + path, {
    method, headers: { 'content-type': 'application/json', 'x-forge-key': 'tf_devicekey', 'x-real-ip': '1.2.3.4', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
function web(path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  return eligibleRequest('https://tubeforge.co/api/v1/autopost-web/billing' + path, {
    method, headers: { origin: 'https://tubeforge.co', 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const deleteNow = () => deleteAccountRoute(app('/account', 'DELETE', { confirm: 'DELETE' }));

beforeEach(() => {
  vi.clearAllMocks();
  m.subs = [];
  m.user = {
    id: 'u1', email: 'person@example.com', plan: 'FREE', stripeId: 'cus_1', referralEarnings: 0,
    _count: { payouts: 0, ownedTeams: 0, channels: 1, uploadJobs: 2 },
  };
  m.auth.mockResolvedValue({ user: { id: 'u1' } });
  m.rate.mockResolvedValue({ success: true });
  m.sendEmail.mockResolvedValue(undefined);
  m.audit.mockResolvedValue({});
  m.keysRevoke.mockResolvedValue({ count: 1 });
  m.userDelete.mockResolvedValue({});
  m.checkout.mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/test' });
  m.portal.mockResolvedValue({ url: 'https://billing.stripe.com/p/session/test' });
  m.list.mockResolvedValue({ data: [] });
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://tubeforge.co');
  vi.stubEnv('AUTH_SECRET', 'test-only-eligibility-signing-secret');
  vi.stubEnv('STRIPE_SECRET_KEY', 'test-key');
  vi.stubEnv('AUTOPOST_STRIPE_WEBHOOK_SECRET', 'test-webhook');
  for (const plan of ['SOLO', 'STUDIO']) for (const period of ['MONTH', 'YEAR']) {
    vi.stubEnv(`AUTOPOST_STRIPE_PRICE_${plan}_${period}`, `price_${plan}_${period}`.toLowerCase());
  }
});
afterEach(() => vi.unstubAllEnvs());

describe('account deletion with a plan bought on the website', () => {
  it('cancels the Stripe subscription at once without refund or proration, records it, then deletes', async () => {
    m.subs = [sub({})];
    m.retrieve.mockResolvedValue(stripeSub('active'));
    m.cancel.mockResolvedValue(stripeSub('canceled'));
    const res = await deleteNow();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true, channels: 1, jobs: 2, webSubscriptionCancelled: true, storeSubscription: null });
    expect(m.cancel).toHaveBeenCalledWith('sub_1', expect.objectContaining({ invoice_now: false, prorate: false }),
      { idempotencyKey: 'autopost-account-delete-sub_1' });
    // The row is synced like a webhook change and the change is audited.
    expect(m.subs[0]).toMatchObject({ status: 'expired', willRenew: false });
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({
      userId: 'u1', action: 'autopost.billing.stripe', target: 'sub_1', metadata: expect.objectContaining({ event: 'account.delete', cancelledNow: true }),
    }) });
    expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.account.delete',
      metadata: expect.objectContaining({ webSubscriptionsCancelled: 1, storeSubscription: null }) }) });
    expect(m.cancel.mock.invocationCallOrder[0]).toBeLessThan(m.keysRevoke.mock.invocationCallOrder[0]);
    expect(m.cancel.mock.invocationCallOrder[0]).toBeLessThan(m.userDelete.mock.invocationCallOrder[0]);
    expect(m.userDelete).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('keeps the account when the cancel call fails', async () => {
    m.subs = [sub({})];
    m.retrieve.mockResolvedValue(stripeSub('active'));
    m.cancel.mockRejectedValue(Object.assign(new Error('Stripe is down'), { code: 'api_error' }));
    const res = await deleteNow();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe('subscription_cancel_failed');
    expect(body.error.message).toMatch(/not deleted/);
    expect(m.userDelete).not.toHaveBeenCalled();
    expect(m.keysRevoke).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.account.delete' }) });
    expect(m.subs[0]).toMatchObject({ status: 'active', willRenew: true });
  });

  it('keeps the account when Stripe is not configured', async () => {
    m.subs = [sub({})];
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    const res = await deleteNow();
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('subscription_cancel_failed');
    expect(m.userDelete).not.toHaveBeenCalled();
  });

  it('is safe on retry: a subscription Stripe already ended is not cancelled again', async () => {
    m.subs = [sub({})];
    m.retrieve.mockResolvedValue(stripeSub('canceled'));
    const res = await deleteNow();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ deleted: true, webSubscriptionCancelled: false });
    expect(m.cancel).not.toHaveBeenCalled();
    expect(m.subs[0].status).toBe('expired');
    expect(m.userDelete).toHaveBeenCalled();
  });

  it('cancels a plan already set to end at period end, so nothing stays open after the account is gone', async () => {
    m.subs = [sub({ willRenew: false })];
    m.retrieve.mockResolvedValue({ ...stripeSub('active'), cancel_at_period_end: true });
    m.cancel.mockResolvedValue(stripeSub('canceled'));
    const res = await deleteNow();
    expect(res.status).toBe(200);
    expect(m.cancel).toHaveBeenCalledTimes(1);
  });

  it('does not call Stripe when there is no website plan', async () => {
    m.subs = [sub({ status: 'expired', willRenew: false })];
    const res = await deleteNow();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ webSubscriptionCancelled: false, storeSubscription: null });
    expect(m.retrieve).not.toHaveBeenCalled();
    expect(m.cancel).not.toHaveBeenCalled();
  });
});

describe('account deletion with a store plan', () => {
  it.each(['APP_STORE', 'PLAY_STORE'])('deletes the account and names %s so the app can send the person there', async (source) => {
    m.subs = [sub({ source, externalId: 'store_1' })];
    const res = await deleteNow();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true, channels: 1, jobs: 2, webSubscriptionCancelled: false, storeSubscription: source });
    expect(m.userDelete).toHaveBeenCalled();
    expect(m.retrieve).not.toHaveBeenCalled();
    expect(m.cancel).not.toHaveBeenCalled();
  });

  it('does not name a store plan that will not renew', async () => {
    m.subs = [sub({ source: 'APP_STORE', externalId: 'store_1', willRenew: false })];
    expect(await (await deleteNow()).json()).toMatchObject({ deleted: true, storeSubscription: null });
  });
});

describe('Google Play build guard', () => {
  const nothingMade = () => {
    expect(m.checkout).not.toHaveBeenCalled();
    expect(m.portal).not.toHaveBeenCalled();
    expect(m.customer).not.toHaveBeenCalled();
  };
  const refused = async (res: Response) => {
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('checkout_unavailable');
  };

  it('refuses every checkout and portal route for the Play build', async () => {
    m.subs = [sub({})];
    await refused(await mobileCheckout(app('/billing/checkout', 'POST', { plan: 'SOLO', interval: 'year' }, PLAY)));
    await refused(await mobilePortal(app('/billing/portal', 'POST', undefined, PLAY)));
    await refused(await webCheckout(web('/checkout', 'POST', { plan: 'solo', period: 'year' }, PLAY)));
    await refused(await webPortal(web('/portal', 'POST', {}, PLAY)));
    await refused(await webBillingAction(web('', 'POST', { action: 'checkout', plan: 'SOLO', interval: 'year' }, PLAY)));
    await refused(await webBillingAction(web('', 'POST', { action: 'portal' }, PLAY)));
    // The header value is read without regard to case or spaces.
    await refused(await mobileCheckout(app('/billing/checkout', 'POST', { plan: 'SOLO', interval: 'year' }, { 'X-Autopost-Distribution': ' Play ' })));
    nothingMade();
  });

  it('reports no website checkout and no portal link to the Play build', async () => {
    for (const res of [await mobileBilling(app('/billing', 'GET', undefined, PLAY)), await webBilling(web('', 'GET', undefined, PLAY))]) {
      const body = await res.json();
      expect(body.webCheckout).toBe(false);
      expect(JSON.stringify(body)).not.toMatch(/stripe\.com|portal/i);
    }
    nothingMade();
  });

  it('leaves requests without the header as before', async () => {
    expect((await (await mobileBilling(app('/billing', 'GET'))).json()).webCheckout).toBe(true);
    expect((await (await mobileBilling(app('/billing', 'GET', undefined, { 'x-autopost-distribution': 'app-store' }))).json()).webCheckout).toBe(true);
    const res = await mobileCheckout(app('/billing/checkout', 'POST', { plan: 'SOLO', interval: 'month' }));
    expect(await res.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/test' });
    m.subs = [sub({})];
    const portal = await mobilePortal(app('/billing/portal', 'POST'));
    expect(await portal.json()).toEqual({ url: 'https://billing.stripe.com/p/session/test' });
  });
});

describe('one free trial per person', () => {
  const trialOffered = () => m.checkout.mock.calls.at(-1)?.[0].subscription_data.trial_period_days;

  it('reports trialAvailable false after a Stripe or a store trial', async () => {
    expect((await (await mobileBilling(app('/billing', 'GET'))).json()).trialAvailable).toBe(true);
    m.subs = [sub({ status: 'expired', willRenew: false, trialEnd: new Date('2026-11-01T00:00:00Z') })];
    expect((await (await mobileBilling(app('/billing', 'GET'))).json()).trialAvailable).toBe(false);
    m.subs = [sub({ source: 'PLAY_STORE', externalId: 'gpa_1', status: 'trialing', trialEnd: later() })];
    expect((await (await mobileBilling(app('/billing', 'GET'))).json()).trialAvailable).toBe(false);
    m.subs = [sub({ source: 'APP_STORE', externalId: 'tx_1', status: 'expired', willRenew: false, trialEnd: new Date('2026-10-01T00:00:00Z') })];
    expect((await (await webBilling(web('', 'GET'))).json()).trialAvailable).toBe(false);
  });

  it('offers the free week on a first yearly checkout only', async () => {
    await mobileCheckout(app('/billing/checkout', 'POST', { plan: 'SOLO', interval: 'year' }));
    expect(trialOffered()).toBe(7);
    m.subs = [sub({ source: 'APP_STORE', externalId: 'tx_1', status: 'expired', willRenew: false, trialEnd: new Date('2026-10-01T00:00:00Z') })];
    await webCheckout(web('/checkout', 'POST', { plan: 'solo', period: 'year' }));
    expect(trialOffered()).toBeUndefined();
  });

  it('does not offer a second trial while the first one has not reached us from Stripe yet', async () => {
    m.list.mockResolvedValue({ data: [{ ...stripeSub('canceled'), trial_end: 1_790_000_000, trial_start: 1_789_000_000 }] });
    await mobileCheckout(app('/billing/checkout', 'POST', { plan: 'STUDIO', interval: 'year' }));
    expect(m.list).toHaveBeenCalledWith({ customer: 'cus_1', status: 'all', limit: 100 });
    expect(trialOffered()).toBeUndefined();
    // A TubeForge (not Auto Post) trial of the same customer does not count.
    m.list.mockResolvedValue({ data: [{ ...stripeSub('canceled'), metadata: { plan: 'PRO' }, trial_end: 1_790_000_000 }] });
    await mobileCheckout(app('/billing/checkout', 'POST', { plan: 'STUDIO', interval: 'year' }));
    expect(trialOffered()).toBe(7);
  });
});
