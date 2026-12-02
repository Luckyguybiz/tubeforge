/** Billing state for the app and the studio: plan, limits, usage and prices. */
import { currentPlan, limitsEnforced, usage } from './entitlement';
import { PLAN_LIMITS, PLAN_PRICES, TRIAL_DAYS, storeProductId, type PaidPlan } from './plans';
import { trialUsed, webBillingAvailable } from './stripe';
import { xMonth, xUnitsInMonth } from './x-quota';

export interface BillingStateOptions {
  /** Request from the Google Play build: no website checkout is offered (Play Payments policy). */
  play?: boolean;
}

export async function billingState(userId: string, now = new Date(), options: BillingStateOptions = {}) {
  const [{ plan, limits, subscription }, used, hadTrial, xUsed] = await Promise.all([
    currentPlan(userId, now), usage(userId), trialUsed(userId), xUnitsInMonth(userId, now, now),
  ]);
  const paid: PaidPlan[] = ['SOLO', 'STUDIO'];
  return {
    plan,
    limits,
    usage: used,
    /**
     * X posts this calendar month (UTC, month 'YYYY-MM'), in units: a post costs 1, or 10 with a link. Enforced always,
     * whatever `enforced` says, because X bills every post.
     */
    x: { used: xUsed, allowed: limits.xUnitsPerMonth, month: xMonth(now).key },
    enforced: limitsEnforced(),
    subscription: subscription && {
      source: subscription.source, status: subscription.status, interval: subscription.interval,
      willRenew: subscription.willRenew, periodEnd: subscription.periodEnd?.toISOString() ?? null,
      trialEnd: subscription.trialEnd?.toISOString() ?? null,
    },
    trialDays: TRIAL_DAYS,
    /** The free week is given once per person, on a yearly plan: false after any Stripe or store trial. */
    trialAvailable: !hadTrial,
    currency: 'USD' as const,
    /** Website checkout and the Stripe portal can be offered. Always false for the Google Play build. */
    webCheckout: !options.play && webBillingAvailable(),
    plans: [
      { plan: 'FREE' as const, limits: PLAN_LIMITS.FREE, prices: null },
      ...paid.map(p => ({
        plan: p, limits: PLAN_LIMITS[p],
        prices: { month: { cents: PLAN_PRICES[p].month, productId: storeProductId(p, 'month') }, year: { cents: PLAN_PRICES[p].year, productId: storeProductId(p, 'year') } },
      })),
    ],
  };
}
