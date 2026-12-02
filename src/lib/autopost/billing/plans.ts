/**
 * Auto Post Scheduler plans. Prices approved by the owner on 1 December 2026,
 * research: autopost-app/docs/research/2026-12-01-monetization.md.
 * The server is the only place that decides what a plan allows.
 */
export type PaidPlan = 'SOLO' | 'STUDIO';
export type AutopostPlan = 'FREE' | PaidPlan;
export type BillingInterval = 'month' | 'year';
export type BillingSource = 'STRIPE' | 'APP_STORE' | 'PLAY_STORE' | 'PROMO';

export interface PlanLimits {
  /** Connected channels across all networks. */
  channels: number;
  /** Videos waiting in the queue at the same time; null means no limit. */
  queue: number | null;
  /** Videos in one batch upload. */
  batch: number;
  /** How far back statistics go, in days. */
  statsDays: number;
  /** People in the workspace. */
  members: number;
  /**
   * X posts per calendar month (UTC), in units: a post costs 1, or 5 when its text holds a link (see billing/x-quota.ts).
   * X bills the app per request: post create $0.015, $0.200 with a URL in the text, media upload requests up to
   * $0.005 each. Worst case about $0.05 per plain post and $0.24 per link post, so Solo costs at most $1.50 a month
   * against $7.08 to $11.04 net, Studio at most $5 against $17.00 to $25.49 net. Free has no X.
   */
  xUnitsPerMonth: number;
}

export const PLAN_LIMITS: Record<AutopostPlan, PlanLimits> = {
  FREE: { channels: 3, queue: 10, batch: 5, statsDays: 7, members: 1, xUnitsPerMonth: 0 },
  SOLO: { channels: 10, queue: 300, batch: 100, statsDays: 90, members: 1, xUnitsPerMonth: 30 },
  STUDIO: { channels: 30, queue: null, batch: 500, statsDays: 730, members: 3, xUnitsPerMonth: 100 },
};

export const PLAN_RANK: Record<AutopostPlan, number> = { FREE: 0, SOLO: 1, STUDIO: 2 };

/** Prices in US cents. Store prices are set to the same tiers in App Store Connect and Google Play. */
export const PLAN_PRICES: Record<PaidPlan, Record<BillingInterval, number>> = {
  SOLO: { month: 1299, year: 9999 },
  STUDIO: { month: 2999, year: 23999 },
};

export const TRIAL_DAYS = 7;

/** Store product ids: autopost.solo.month, autopost.studio.year and so on. */
export function storeProductId(plan: PaidPlan, interval: BillingInterval) {
  return `autopost.${plan.toLowerCase()}.${interval}`;
}

export function planFromProductId(productId: string): { plan: PaidPlan; interval: BillingInterval } | null {
  // Google Play reports subscription:base-plan, keep the product part.
  const match = /^autopost\.(solo|studio)\.(month|year)$/.exec(productId.split(':')[0] ?? '');
  if (!match) return null;
  return { plan: match[1].toUpperCase() as PaidPlan, interval: match[2] as BillingInterval };
}

export function betterPlan(a: AutopostPlan, b: AutopostPlan): AutopostPlan {
  return PLAN_RANK[a] >= PLAN_RANK[b] ? a : b;
}
