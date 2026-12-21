import { SALES_OPEN } from "@/lib/sales-availability";
/**
 * Web purchase of Auto Post plans through Stripe Checkout, and the webhook
 * that turns Stripe subscriptions into AutopostSubscription rows.
 *
 * Every Stripe object we create carries metadata.product = 'autopost', so the
 * TubeForge plan webhook can leave these subscriptions alone.
 */
import Stripe from 'stripe';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';
import { AutopostError } from '../service';
import { activeSubscriptions } from './entitlement';
import { TRIAL_DAYS, storeProductId, type BillingInterval, type PaidPlan } from './plans';

const log = createLogger('autopost-billing');
export const AUTOPOST_PRODUCT = 'autopost';

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new AutopostError(503, 'billing_unavailable', 'Payments are not available right now');
  return new Stripe(key, { apiVersion: '2026-02-25.clover' as Stripe.LatestApiVersion });
}

/** AUTOPOST_STRIPE_PRICE_SOLO_MONTH and so on. */
export function stripePriceId(plan: PaidPlan, interval: BillingInterval) {
  return process.env[`AUTOPOST_STRIPE_PRICE_${plan}_${interval.toUpperCase()}`] || null;
}

export function webBillingAvailable() {
  return SALES_OPEN && Boolean(process.env.STRIPE_SECRET_KEY && process.env.AUTOPOST_STRIPE_WEBHOOK_SECRET && stripePriceId('SOLO', 'month'));
}

const appUrl = () => new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'https://tubeforge.co').origin;

/** Where Stripe sends the person back: the app's return route or the studio. */
export function returnUrls(target: 'app' | 'web') {
  if (target === 'app') {
    const back = appUrl() + '/api/v1/mobile/billing/return';
    return { success: back + '?status=ok', cancel: back + '?status=cancelled', portal: back + '?status=portal' };
  }
  const plans = appUrl() + '/autopost/studio?view=plans';
  return { success: plans + '&status=success', cancel: plans + '&status=cancelled', portal: plans };
}

/** One free trial per person: true once any subscription of theirs had one, from Stripe or a store. */
export async function trialUsed(userId: string) {
  return (await db.autopostSubscription.count({ where: { userId, OR: [{ trialEnd: { not: null } }, { status: 'trialing' }] } })) > 0;
}

/**
 * Stripe's own record of Auto Post trials of this customer. Covers a trial whose webhook has not
 * reached us yet, so a second checkout opened meanwhile cannot start a second free week.
 */
async function stripeTrialUsed(stripe: Stripe, customer: string) {
  const subs = await stripe.subscriptions.list({ customer, status: 'all', limit: 100 });
  return subs.data.some(sub => sub.metadata?.product === AUTOPOST_PRODUCT && (sub.trial_end || sub.trial_start || sub.status === 'trialing'));
}

async function customerFor(stripe: Stripe, userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, stripeId: true } });
  if (!user) throw new AutopostError(404, 'not_found', 'Account not found');
  if (user.stripeId) return user.stripeId;
  const customer = await stripe.customers.create({ email: user.email ?? undefined, metadata: { userId: user.id } },
    { idempotencyKey: 'autopost-customer-' + user.id });
  // Only fill an empty stripeId: a TubeForge checkout may have set it meanwhile.
  await db.user.updateMany({ where: { id: user.id, stripeId: null }, data: { stripeId: customer.id } });
  const fresh = await db.user.findUnique({ where: { id: user.id }, select: { stripeId: true } });
  return fresh?.stripeId ?? customer.id;
}

export async function createCheckout(userId: string, plan: PaidPlan, interval: BillingInterval, target: 'app' | 'web', now = new Date()) {
  if (!SALES_OPEN) throw new AutopostError(403, 'checkout_unavailable', 'New purchases are paused');
  const price = stripePriceId(plan, interval);
  if (!price || !webBillingAvailable()) throw new AutopostError(503, 'billing_unavailable', 'Payments are not available right now');
  const active = await activeSubscriptions(userId, now);
  if (active.some(sub => sub.source !== 'STRIPE')) {
    throw new AutopostError(409, 'subscribed_in_store', 'You already have a plan from the App Store or Google Play. Change it in the store settings.');
  }
  if (active.length) {
    throw new AutopostError(409, 'already_subscribed', 'You already have a plan. Change it in subscription management.');
  }
  const stripe = stripeClient();
  const customer = await customerFor(stripe, userId);
  // One free trial per person, on yearly plans only: none after any Stripe or store trial.
  const trial = interval === 'year' && !(await trialUsed(userId)) && !(await stripeTrialUsed(stripe, customer));
  const urls = returnUrls(target);
  const metadata = { product: AUTOPOST_PRODUCT, userId, plan, interval };
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    client_reference_id: userId,
    line_items: [{ price, quantity: 1 }],
    allow_promotion_codes: true,
    metadata,
    subscription_data: { metadata, ...(trial ? { trial_period_days: TRIAL_DAYS } : {}) },
    success_url: urls.success,
    cancel_url: urls.cancel,
  });
  if (!session.url) throw new AutopostError(502, 'billing_unavailable', 'Payments are not available right now');
  return session.url;
}

export async function createPortal(userId: string, target: 'app' | 'web') {
  const user = await db.user.findUnique({ where: { id: userId }, select: { stripeId: true } });
  const own = await db.autopostSubscription.count({ where: { userId, source: 'STRIPE' } });
  if (!user?.stripeId || !own) throw new AutopostError(404, 'no_web_subscription', 'There is no plan bought on the website');
  const session = await stripeClient().billingPortal.sessions.create({ customer: user.stripeId, return_url: returnUrls(target).portal });
  return session.url;
}

/** Stripe error code without instanceof (class identity is not reliable in the server bundle). */
function stripeErrorCode(e: unknown) {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : null;
}

/**
 * Account deletion: ends every Auto Post subscription bought on the website right away, without a refund
 * and without proration. Each one is synced to its row and audited like a webhook state change.
 * Safe to repeat: a subscription Stripe already ended is only synced. Any failure throws
 * subscription_cancel_failed, and the caller must then keep the account.
 * Money is not moved here: no refund, no credit, no balance change.
 */
export async function cancelWebSubscriptionsForDeletion(userId: string): Promise<number> {
  const rows = await db.autopostSubscription.findMany({
    where: { userId, source: 'STRIPE', status: { not: 'expired' } },
    select: { externalId: true },
  });
  if (!rows.length) return 0;
  const failed = () => new AutopostError(503, 'subscription_cancel_failed',
    'We could not cancel your plan bought on the website, so the account was not deleted. Please try again later.');
  let stripe: Stripe;
  try {
    stripe = stripeClient();
  } catch {
    throw failed();
  }
  let cancelled = 0;
  for (const { externalId } of rows) {
    try {
      let sub: Stripe.Subscription;
      try {
        sub = await stripe.subscriptions.retrieve(externalId);
      } catch (e) {
        // A subscription Stripe does not know cannot charge anyone.
        if (stripeErrorCode(e) !== 'resource_missing') throw e;
        log.warn('Auto Post subscription missing in Stripe at account deletion', { subId: externalId });
        await db.autopostSubscription.updateMany({ where: { userId, source: 'STRIPE', externalId }, data: { status: 'expired', willRenew: false } });
        continue;
      }
      const ended = sub.status === 'canceled' || sub.status === 'incomplete_expired';
      if (!ended) {
        sub = await stripe.subscriptions.cancel(sub.id, {
          invoice_now: false,
          prorate: false,
          cancellation_details: { comment: 'Account deleted in Auto Post Scheduler' },
        }, { idempotencyKey: 'autopost-account-delete-' + sub.id });
        cancelled += 1;
      }
      await syncStripeSubscription(sub);
      await db.auditLog.create({ data: { userId, action: 'autopost.billing.stripe', target: sub.id,
        metadata: { event: 'account.delete', status: sub.status, cancelledNow: !ended } } });
    } catch (e) {
      log.error('Auto Post subscription cancel failed at account deletion', { subId: externalId, code: stripeErrorCode(e) });
      throw failed();
    }
  }
  return cancelled;
}

type StripeObject = { metadata?: Record<string, string> | null; subscription_details?: { metadata?: Record<string, string> | null } | null;
  parent?: { subscription_details?: { metadata?: Record<string, string> | null } | null } | null };

/** True for checkout sessions, subscriptions and invoices of Auto Post plans. */
export function isAutopostStripeEvent(event: Stripe.Event) {
  const object = event.data.object as StripeObject;
  const tagged = (m?: Record<string, string> | null) => m?.product === AUTOPOST_PRODUCT;
  return tagged(object.metadata) || tagged(object.subscription_details?.metadata) || tagged(object.parent?.subscription_details?.metadata);
}

function statusOf(sub: Stripe.Subscription): string {
  if (sub.status === 'trialing') return 'trialing';
  if (sub.status === 'active') return 'active';
  // Stripe retries a failed renewal; access stays until the paid period ends.
  if (sub.status === 'past_due') return 'grace';
  return 'expired';
}

function periodEnd(sub: Stripe.Subscription): Date | null {
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  const seconds = item?.current_period_end ?? legacy;
  return seconds ? new Date(seconds * 1000) : null;
}

/** Writes the subscription as Stripe has it now. Safe to repeat. */
export async function syncStripeSubscription(sub: Stripe.Subscription) {
  const userId = sub.metadata?.userId;
  const item = sub.items?.data?.[0];
  const interval = item?.price?.recurring?.interval === 'year' ? 'year' : 'month';
  const plan = sub.metadata?.plan === 'STUDIO' ? 'STUDIO' : sub.metadata?.plan === 'SOLO' ? 'SOLO' : null;
  if (!userId || !plan) {
    log.warn('Auto Post subscription without owner or plan', { subId: sub.id });
    return null;
  }
  const owner = await db.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!owner) return null;
  const data = {
    plan, interval, status: statusOf(sub), productId: storeProductId(plan, interval),
    willRenew: !sub.cancel_at_period_end && statusOf(sub) !== 'expired',
    periodEnd: periodEnd(sub), trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000) : null,
  };
  await db.autopostSubscription.upsert({
    where: { source_externalId: { source: 'STRIPE', externalId: sub.id } },
    create: { userId, source: 'STRIPE', externalId: sub.id, ...data },
    update: data,
  });
  return userId;
}

/** Applies one Stripe webhook event once. Returns false for a repeat. */
export async function handleStripeEvent(event: Stripe.Event, stripe: Stripe = stripeClient()) {
  if (!isAutopostStripeEvent(event)) return true;
  const seen = await db.autopostBillingEvent.findUnique({ where: { id: 'stripe:' + event.id } });
  if (seen) return false;
  let subscription: Stripe.Subscription | null = null;
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.subscription) subscription = await stripe.subscriptions.retrieve(String(session.subscription));
  } else if (event.type.startsWith('customer.subscription.')) {
    // Re-read: events can arrive out of order, the current state is the truth.
    subscription = await stripe.subscriptions.retrieve((event.data.object as Stripe.Subscription).id);
  }
  const userId = subscription ? await syncStripeSubscription(subscription) : null;
  await db.autopostBillingEvent.create({ data: { id: 'stripe:' + event.id, source: 'STRIPE', type: event.type, userId } })
    .catch(() => undefined);
  if (userId) {
    await db.auditLog.create({ data: { userId, action: 'autopost.billing.stripe', target: subscription!.id, metadata: { event: event.type, status: subscription!.status } } })
      .catch(() => undefined);
  }
  return true;
}
