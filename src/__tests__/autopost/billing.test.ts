import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string; userId: string; source: string; externalId: string; status: string; periodEnd: Date | null; plan: string };
const state = vi.hoisted(() => ({ subs: [] as Row[], events: new Set<string>(), users: new Set<string>(['u1', 'u2']), channels: 0, queue: 0 }));

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'a'.repeat(40) } }));
vi.mock('@/server/db', () => {
  const subs = {
    findMany: vi.fn(async ({ where }: { where: { userId: string } }) => state.subs.filter(s => s.userId === where.userId && s.status !== 'expired')),
    count: vi.fn(async () => 0),
    upsert: vi.fn(async ({ where, create, update }: { where: { source_externalId: { source: string; externalId: string } }; create: Row; update: Partial<Row> }) => {
      const key = where.source_externalId;
      const found = state.subs.find(s => s.source === key.source && s.externalId === key.externalId);
      if (found) Object.assign(found, Object.fromEntries(Object.entries(update).filter(([, v]) => v !== undefined)));
      else state.subs.push({ ...create, id: 'row' + state.subs.length, updatedAt: new Date() } as Row);
    }),
    updateMany: vi.fn(async ({ where, data }: { where: { userId: string }; data: Partial<Row> }) => {
      state.subs.filter(s => s.userId === where.userId).forEach(s => Object.assign(s, data));
    }),
  };
  return { db: {
    autopostSubscription: subs,
    autopostBillingEvent: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (state.events.has(where.id) ? { id: where.id } : null)),
      create: vi.fn(async ({ data }: { data: { id: string } }) => { state.events.add(data.id); }),
    },
    user: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (state.users.has(where.id) ? { id: where.id, email: where.id + '@example.com' } : null)) },
    channel: { count: vi.fn(async () => state.channels) },
    uploadJob: { count: vi.fn(async () => state.queue) },
    auditLog: { create: vi.fn(async () => ({})) },
  } };
});

import { planFromProductId, storeProductId } from '@/lib/autopost/billing/plans';
import { assertPlanRoom, currentPlan } from '@/lib/autopost/billing/entitlement';
import { handleRevenueCatEvent, revenueCatAuthorized } from '@/lib/autopost/billing/revenuecat';
import { isAutopostStripeEvent } from '@/lib/autopost/billing/stripe';

const now = new Date('2026-12-01T12:00:00Z');
const later = now.getTime() + 30 * 86400_000;
const rc = (over: Record<string, unknown>) => ({
  id: 'e' + Math.random(), type: 'INITIAL_PURCHASE', app_user_id: 'u1', product_id: 'autopost.solo.month',
  original_transaction_id: 'tx1', store: 'APP_STORE', period_type: 'NORMAL', expiration_at_ms: later, environment: 'PRODUCTION', ...over,
});

beforeEach(() => {
  state.subs = []; state.events = new Set(); state.channels = 0; state.queue = 0;
  vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'true');
});
afterEach(() => vi.unstubAllEnvs());

describe('plans', () => {
  it('maps store products both ways, including Google base plans', () => {
    expect(storeProductId('STUDIO', 'year')).toBe('autopost.studio.year');
    expect(planFromProductId('autopost.solo.month')).toEqual({ plan: 'SOLO', interval: 'month' });
    expect(planFromProductId('autopost.studio.year:yearly')).toEqual({ plan: 'STUDIO', interval: 'year' });
    expect(planFromProductId('tubeforge.pro')).toBeNull();
  });
});

describe('store purchases', () => {
  it('gives the plan on purchase and keeps it after cancellation until expiry', async () => {
    expect(await handleRevenueCatEvent(rc({}) as never, now)).toBe('applied');
    expect((await currentPlan('u1', now)).plan).toBe('SOLO');
    await handleRevenueCatEvent(rc({ type: 'CANCELLATION' }) as never, now);
    const after = await currentPlan('u1', now);
    expect(after.plan).toBe('SOLO');
    expect(after.subscription?.willRenew).toBe(false);
    await handleRevenueCatEvent(rc({ type: 'EXPIRATION' }) as never, now);
    expect((await currentPlan('u1', now)).plan).toBe('FREE');
  });

  it('applies an event only once', async () => {
    const event = rc({ id: 'same' });
    expect(await handleRevenueCatEvent(event as never, now)).toBe('applied');
    expect(await handleRevenueCatEvent(event as never, now)).toBe('duplicate');
  });

  it('switches plan on product change', async () => {
    await handleRevenueCatEvent(rc({}) as never, now);
    await handleRevenueCatEvent(rc({ type: 'PRODUCT_CHANGE', new_product_id: 'autopost.studio.year' }) as never, now);
    expect((await currentPlan('u1', now)).plan).toBe('STUDIO');
  });

  it('ignores sandbox, anonymous buyers and foreign products', async () => {
    expect(await handleRevenueCatEvent(rc({ environment: 'SANDBOX' }) as never, now)).toBe('ignored');
    expect(await handleRevenueCatEvent(rc({ app_user_id: '$RCAnonymousID:abc' }) as never, now)).toBe('ignored');
    expect(await handleRevenueCatEvent(rc({ product_id: 'other.app' }) as never, now)).toBe('ignored');
    expect((await currentPlan('u1', now)).plan).toBe('FREE');
  });

  it('takes the plan away from the old account on transfer', async () => {
    await handleRevenueCatEvent(rc({}) as never, now);
    await handleRevenueCatEvent(rc({ type: 'TRANSFER', transferred_from: ['u1'], transferred_to: ['u2'] }) as never, now);
    expect((await currentPlan('u1', now)).plan).toBe('FREE');
  });

  it('checks the webhook secret in constant time', () => {
    vi.stubEnv('AUTOPOST_REVENUECAT_WEBHOOK_SECRET', 'secret-value');
    expect(revenueCatAuthorized('Bearer secret-value')).toBe(true);
    expect(revenueCatAuthorized('secret-value')).toBe(true);
    expect(revenueCatAuthorized('Bearer wrong')).toBe(false);
    expect(revenueCatAuthorized(null)).toBe(false);
  });
});

describe('limits', () => {
  it('stops the fourth channel on Free and allows it on Solo', async () => {
    state.channels = 3;
    await expect(assertPlanRoom('u1', 'channels', 1, undefined, now)).rejects.toMatchObject({ status: 402, code: 'plan_limit' });
    await handleRevenueCatEvent(rc({}) as never, now);
    await expect(assertPlanRoom('u1', 'channels', 1, undefined, now)).resolves.toBeUndefined();
  });

  it('stops the eleventh queued video on Free', async () => {
    state.queue = 10;
    await expect(assertPlanRoom('u1', 'queue', 1, undefined, now)).rejects.toMatchObject({ code: 'plan_limit' });
  });

  it('lets the review account connect every network it tests while others stay limited', async () => {
    vi.stubEnv('AUTOPOST_REVIEW_EMAIL', 'U2@example.com');
    vi.stubEnv('AUTOPOST_REVIEW_CODE', '123456');
    state.channels = 8; state.queue = 40;
    await expect(assertPlanRoom('u2', 'channels', 3, undefined, now)).resolves.toBeUndefined();
    await expect(assertPlanRoom('u2', 'queue', 1, undefined, now)).resolves.toBeUndefined();
    await expect(assertPlanRoom('u1', 'channels', 1, undefined, now)).rejects.toMatchObject({ code: 'plan_limit' });
    expect((await currentPlan('u2', now)).plan).toBe('FREE');
    vi.stubEnv('AUTOPOST_REVIEW_CODE', '');
    await expect(assertPlanRoom('u2', 'channels', 1, undefined, now)).rejects.toMatchObject({ code: 'plan_limit' });
  });

  it('lets staff accounts from AUTOPOST_STAFF_EMAILS past the limits and nobody else', async () => {
    vi.stubEnv('AUTOPOST_STAFF_EMAILS', ' someone@example.com, U2@Example.com ');
    state.channels = 8; state.queue = 40;
    await expect(assertPlanRoom('u2', 'channels', 1, undefined, now)).resolves.toBeUndefined();
    await expect(assertPlanRoom('u2', 'queue', 1, undefined, now)).resolves.toBeUndefined();
    await expect(assertPlanRoom('u1', 'channels', 1, undefined, now)).rejects.toMatchObject({ code: 'plan_limit' });
    expect((await currentPlan('u2', now)).plan).toBe('FREE');
    vi.stubEnv('AUTOPOST_STAFF_EMAILS', '');
    await expect(assertPlanRoom('u2', 'channels', 1, undefined, now)).rejects.toMatchObject({ code: 'plan_limit' });
  });

  it('does nothing while limits are switched off', async () => {
    vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'false');
    state.channels = 50;
    await expect(assertPlanRoom('u1', 'channels', 1, undefined, now)).resolves.toBeUndefined();
  });
});

describe('stripe events', () => {
  it('recognises Auto Post objects by metadata', () => {
    const ev = (object: unknown) => ({ data: { object } }) as never;
    expect(isAutopostStripeEvent(ev({ metadata: { product: 'autopost' } }))).toBe(true);
    expect(isAutopostStripeEvent(ev({ parent: { subscription_details: { metadata: { product: 'autopost' } } } }))).toBe(true);
    expect(isAutopostStripeEvent(ev({ metadata: { plan: 'PRO' } }))).toBe(false);
  });
});
