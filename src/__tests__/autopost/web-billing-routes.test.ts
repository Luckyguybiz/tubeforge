// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eligibleRequest } from './eligible-request';

type Sub = { userId: string; source: string; status: string; plan: string; interval: string | null; willRenew: boolean; periodEnd: Date | null; trialEnd: Date | null };
const m = vi.hoisted(() => ({
  auth: vi.fn(), rate: vi.fn(), checkout: vi.fn(), portal: vi.fn(), customer: vi.fn(),
  subs: [] as Sub[], trials: 0, stripeId: 'cus_1' as string | null,
}));

vi.mock('@/server/auth', () => ({ auth: m.auth }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.rate }));
vi.mock('stripe', () => ({ default: class {
  checkout = { sessions: { create: m.checkout } };
  billingPortal = { sessions: { create: m.portal } };
  customers = { create: m.customer };
  // No earlier Auto Post trial at Stripe.
  subscriptions = { list: vi.fn(async () => ({ data: [] })) };
} }));
vi.mock('@/server/db', () => ({ db: {
  autopostSubscription: {
    findMany: vi.fn(async ({ where }: { where: { userId: string } }) => m.subs.filter(s => s.userId === where.userId && s.status !== 'expired')),
    count: vi.fn(async ({ where }: { where: { userId: string; source?: string } }) => (
      where.source ? m.subs.filter(s => s.userId === where.userId && s.source === where.source).length : m.trials
    )),
  },
  user: {
    findUnique: vi.fn(async () => ({ id: 'u1', email: 'person@example.com', stripeId: m.stripeId })),
    updateMany: vi.fn(async () => ({ count: 1 })),
  },
  channel: { count: vi.fn(async () => 2) },
  uploadJob: {
    count: vi.fn(async () => 4),
    // X posts of this month: one plain, one with a link.
    findMany: vi.fn(async () => [{ title: 'Plain', description: null }, { title: 'Link', description: 'https://tubeforge.co' }]),
  },
  verificationToken: { findUnique: vi.fn(async () => null) },
} }));

import { GET as state } from '@/app/api/v1/autopost-web/billing/route';
import { POST as checkout } from '@/app/api/v1/autopost-web/billing/checkout/route';
import { POST as portal } from '@/app/api/v1/autopost-web/billing/portal/route';

const base = 'https://tubeforge.co/api/v1/autopost-web/billing';
const post = (path: string, body: unknown, origin = 'https://tubeforge.co') => eligibleRequest(base + path, {
  method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const sub = (over: Partial<Sub>): Sub => ({
  userId: 'u1', source: 'STRIPE', status: 'active', plan: 'SOLO', interval: 'year', willRenew: true,
  periodEnd: new Date(Date.now() + 30 * 86400_000), trialEnd: null, ...over,
});

beforeEach(() => {
  m.subs = []; m.trials = 0; m.stripeId = 'cus_1';
  for (const mock of [m.auth, m.rate, m.checkout, m.portal, m.customer]) mock.mockReset();
  m.auth.mockResolvedValue({ user: { id: 'u1' } });
  m.rate.mockResolvedValue({ success: true });
  m.checkout.mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/test' });
  m.portal.mockResolvedValue({ url: 'https://billing.stripe.com/p/session/test' });
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://tubeforge.co');
  vi.stubEnv('STRIPE_SECRET_KEY', 'test-key');
  vi.stubEnv('AUTOPOST_STRIPE_WEBHOOK_SECRET', 'test-webhook');
  for (const plan of ['SOLO', 'STUDIO']) for (const period of ['MONTH', 'YEAR']) {
    vi.stubEnv(`AUTOPOST_STRIPE_PRICE_${plan}_${period}`, `price_${plan}_${period}`.toLowerCase());
  }
});
afterEach(() => vi.unstubAllEnvs());

describe('studio checkout', () => {
  it('needs a signed-in browser on the TubeForge origin', async () => {
    const foreign = await checkout(post('/checkout', { plan: 'solo', period: 'year' }, 'https://elsewhere.example'));
    expect(foreign.status).toBe(403);
    expect(m.auth).not.toHaveBeenCalled();
    m.auth.mockResolvedValue(null);
    expect((await checkout(post('/checkout', { plan: 'solo', period: 'year' }))).status).toBe(401);
    expect((await portal(post('/portal', {}))).status).toBe(401);
    expect(m.checkout).not.toHaveBeenCalled();
    expect(m.portal).not.toHaveBeenCalled();
  });

  it('accepts only a known plan and period', async () => {
    const bad = [{ plan: 'SOLO', period: 'year' }, { plan: 'pro', period: 'month' }, { plan: 'solo', period: 'week' },
      { plan: 'solo', interval: 'month' }, { plan: 'solo', period: 'month', price: 1 }, {}];
    for (const body of bad) {
      const response = await checkout(post('/checkout', body));
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe('invalid_input');
    }
    const broken = await checkout(eligibleRequest(base + '/checkout', { method: 'POST', headers: { origin: 'https://tubeforge.co' }, body: '{' }));
    expect(broken.status).toBe(400);
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it('opens Stripe with the chosen price and brings the person back to the Plans view', async () => {
    const response = await checkout(post('/checkout', { plan: 'studio', period: 'year' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/test' });
    const args = m.checkout.mock.calls[0][0];
    expect(args.line_items).toEqual([{ price: 'price_studio_year', quantity: 1 }]);
    expect(args.success_url).toBe('https://tubeforge.co/autopost/studio?view=plans&status=success');
    expect(args.cancel_url).toBe('https://tubeforge.co/autopost/studio?view=plans&status=cancelled');
    expect(args.metadata).toMatchObject({ product: 'autopost', userId: 'u1', plan: 'STUDIO', interval: 'year' });
    expect(args.subscription_data.trial_period_days).toBe(7);
  });

  it('gives the free week once and never on monthly plans', async () => {
    await checkout(post('/checkout', { plan: 'solo', period: 'month' }));
    expect(m.checkout.mock.calls[0][0].subscription_data.trial_period_days).toBeUndefined();
    m.trials = 1;
    await checkout(post('/checkout', { plan: 'solo', period: 'year' }));
    expect(m.checkout.mock.calls[1][0].subscription_data.trial_period_days).toBeUndefined();
  });

  it('does not send an App Store subscriber to Stripe', async () => {
    m.subs = [sub({ source: 'APP_STORE' })];
    const response = await checkout(post('/checkout', { plan: 'studio', period: 'year' }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('subscribed_in_store');
    const manage = await portal(post('/portal', {}));
    expect(manage.status).toBe(404);
    expect((await manage.json()).error.code).toBe('no_web_subscription');
    expect(m.checkout).not.toHaveBeenCalled();
    expect(m.portal).not.toHaveBeenCalled();
    expect(m.customer).not.toHaveBeenCalled();
  });

  it('sends a website subscriber to the portal instead of a second checkout', async () => {
    m.subs = [sub({})];
    const again = await checkout(post('/checkout', { plan: 'studio', period: 'month' }));
    expect(again.status).toBe(409);
    expect((await again.json()).error.code).toBe('already_subscribed');
    expect(m.checkout).not.toHaveBeenCalled();
    const response = await portal(post('/portal', {}));
    expect(await response.json()).toEqual({ url: 'https://billing.stripe.com/p/session/test' });
    expect(m.portal).toHaveBeenCalledWith({ customer: 'cus_1', return_url: 'https://tubeforge.co/autopost/studio?view=plans' });
  });

  it('refuses a portal body with unexpected fields and a foreign origin', async () => {
    m.subs = [sub({})];
    expect((await portal(post('/portal', { customer: 'cus_other' }))).status).toBe(400);
    expect((await portal(post('/portal', {}, 'https://elsewhere.example'))).status).toBe(403);
    expect(m.portal).not.toHaveBeenCalled();
  });

  it('slows repeated attempts down', async () => {
    m.rate.mockResolvedValue({ success: false });
    expect((await checkout(post('/checkout', { plan: 'solo', period: 'year' }))).status).toBe(429);
    m.subs = [sub({})];
    expect((await portal(post('/portal', {}))).status).toBe(429);
    expect(m.checkout).not.toHaveBeenCalled();
    expect(m.portal).not.toHaveBeenCalled();
  });

  it('answers 503 while website payments are not configured', async () => {
    vi.stubEnv('AUTOPOST_STRIPE_WEBHOOK_SECRET', '');
    const response = await checkout(post('/checkout', { plan: 'solo', period: 'year' }));
    expect(response.status).toBe(503);
    expect(m.checkout).not.toHaveBeenCalled();
  });
});

describe('studio billing state', () => {
  it('returns prices, usage and whether the free week is still available', async () => {
    const response = await state(eligibleRequest(base));
    const body = await response.json();
    expect(body).toMatchObject({ plan: 'FREE', usage: { channels: 2, queue: 4 }, trialDays: 7, trialAvailable: true, currency: 'USD', webCheckout: true, subscription: null });
    expect(body.x).toEqual({ used: 11, allowed: 0, month: new Date().toISOString().slice(0, 7) });
    expect(body.plans.map((p: { plan: string; prices: { month: { cents: number }; year: { cents: number } } | null }) => [p.plan, p.prices?.month.cents ?? 0, p.prices?.year.cents ?? 0]))
      .toEqual([['FREE', 0, 0], ['SOLO', 1299, 9999], ['STUDIO', 2999, 23999]]);
    m.trials = 1;
    m.subs = [sub({ source: 'APP_STORE', plan: 'STUDIO' })];
    const store = await (await state(eligibleRequest(base))).json();
    expect(store).toMatchObject({ plan: 'STUDIO', trialAvailable: false, subscription: { source: 'APP_STORE', status: 'active', interval: 'year' },
      x: { used: 11, allowed: 600 }, limits: { xUnitsPerMonth: 600 } });
  });
});


// Existing purchase-flow specs exercise the enabled product. Verify the
// paused release separately with the same components and provider mocks.
const availability = vi.hoisted(() => ({ SALES_OPEN: true }));
vi.mock('@/lib/sales-availability', () => availability);

it('respects the paused storefront', async () => {
  availability.SALES_OPEN = false;
  try {
    const { POST: combined } = await import('@/app/api/v1/autopost-web/billing/route');
    const { POST: mobile } = await import('@/app/api/v1/mobile/billing/checkout/route');
    const { createCheckout, webBillingAvailable } = await import('@/lib/autopost/billing/stripe');
    expect(webBillingAvailable()).toBe(false);
    expect((await checkout(post('/checkout', { plan: 'solo', period: 'year' }))).status).toBe(403);
    expect((await combined(post('', { action: 'checkout', plan: 'SOLO', interval: 'month' }))).status).toBe(403);
    expect((await mobile(post('/checkout', { plan: 'SOLO', interval: 'month' }))).status).toBe(403);
    await expect(createCheckout('u1','SOLO','month','web')).rejects.toMatchObject({status:403});
    expect(m.checkout).not.toHaveBeenCalled();
    expect(m.customer).not.toHaveBeenCalled();
  } finally { availability.SALES_OPEN = true; }
});
