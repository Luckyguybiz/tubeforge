/** Billing state for the app and the studio: plan, limits, usage and prices. */
import { currentPlan, limitsEnforced, usage } from './entitlement';
import { PLAN_LIMITS, PLAN_PRICES, TRIAL_DAYS, storeProductId, type PaidPlan } from './plans';
import { trialUsed, webBillingAvailable } from './stripe';

export async function billingState(userId: string, now = new Date()) {
  const [{ plan, limits, subscription }, used, hadTrial] = await Promise.all([currentPlan(userId, now), usage(userId), trialUsed(userId)]);
  const paid: PaidPlan[] = ['SOLO', 'STUDIO'];
  return {
    plan,
    limits,
    usage: used,
    enforced: limitsEnforced(),
    subscription: subscription && {
      source: subscription.source, status: subscription.status, interval: subscription.interval,
      willRenew: subscription.willRenew, periodEnd: subscription.periodEnd?.toISOString() ?? null,
      trialEnd: subscription.trialEnd?.toISOString() ?? null,
    },
    trialDays: TRIAL_DAYS,
    /** The free week is given once, on a yearly plan. */
    trialAvailable: !hadTrial,
    currency: 'USD' as const,
    webCheckout: webBillingAvailable(),
    plans: [
      { plan: 'FREE' as const, limits: PLAN_LIMITS.FREE, prices: null },
      ...paid.map(p => ({
        plan: p, limits: PLAN_LIMITS[p],
        prices: { month: { cents: PLAN_PRICES[p].month, productId: storeProductId(p, 'month') }, year: { cents: PLAN_PRICES[p].year, productId: storeProductId(p, 'year') } },
      })),
    ],
  };
}
