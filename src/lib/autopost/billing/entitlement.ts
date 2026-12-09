/**
 * What a person may do right now. The best active subscription from any
 * source wins; without one the person is on Free.
 *
 * Limits stop only new things (a new channel, one more video in the queue).
 * Published, scheduled and paused videos, pause, cancel and disconnect are
 * never blocked, and nothing is deleted after a downgrade.
 */
import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
// service.ts imports this module too; its exports are used only inside functions.
import { AutopostError, AUTOPOST_REF } from '../service';
import { PLAN_LIMITS, betterPlan, type AutopostPlan, type BillingSource } from './plans';

type Reader = Pick<Prisma.TransactionClient, 'autopostSubscription' | 'channel' | 'uploadJob'>;

export interface ActiveSubscription {
  plan: Exclude<AutopostPlan, 'FREE'>;
  source: BillingSource;
  status: string;
  interval: string | null;
  willRenew: boolean;
  periodEnd: Date | null;
  trialEnd: Date | null;
}

/** Limits are switched on only after the stores sell the plans. */
export function limitsEnforced() {
  return process.env.AUTOPOST_LIMITS_ENFORCED === 'true';
}

export function isActive(row: { status: string; periodEnd: Date | null }, now: Date) {
  if (row.status === 'expired') return false;
  return !row.periodEnd || row.periodEnd.getTime() > now.getTime();
}

export async function activeSubscriptions(userId: string, now = new Date(), client: Reader = db): Promise<ActiveSubscription[]> {
  const rows = await client.autopostSubscription.findMany({ where: { userId, status: { not: 'expired' } }, orderBy: { updatedAt: 'desc' } });
  return rows.filter(row => isActive(row, now)).map(row => ({
    plan: row.plan as ActiveSubscription['plan'], source: row.source as BillingSource, status: row.status,
    interval: row.interval, willRenew: row.willRenew, periodEnd: row.periodEnd, trialEnd: row.trialEnd,
  }));
}

export async function currentPlan(userId: string, now = new Date(), client: Reader = db) {
  const subs = await activeSubscriptions(userId, now, client);
  const plan = subs.reduce<AutopostPlan>((best, sub) => betterPlan(best, sub.plan), 'FREE');
  const main = subs.find(sub => sub.plan === plan) ?? null;
  return { plan, limits: PLAN_LIMITS[plan], subscription: main, subscriptions: subs };
}

export async function usage(userId: string, client: Reader = db) {
  const [channels, queue] = await Promise.all([
    client.channel.count({ where: { userId, autopost: { isNot: null } } }),
    client.uploadJob.count({ where: { userId, consumerRef: AUTOPOST_REF, status: { in: ['QUEUED', 'UPLOADING'] } } }),
  ]);
  return { channels, queue };
}

const PLAN_NAME: Record<AutopostPlan, string> = { FREE: 'Free', SOLO: 'Solo', STUDIO: 'Studio' };

export type PlanLimitName = 'channels' | 'queue' | 'batch' | 'x' | 'x_posts';

function planLimitMessage(limit: PlanLimitName, plan: AutopostPlan, allowed: number) {
  if (limit === 'x') return 'X is included in the Solo and Studio plans. Upgrade to connect X.';
  if (limit === 'x_posts' && allowed <= 0) return 'X is included in the Solo and Studio plans. Upgrade to post to X.';
  // X is one network of the plan: its quota reads as a fair use limit of the network, not as a reason to upgrade.
  if (limit === 'x_posts') return 'This post does not fit the monthly fair use limit for X posts, where a post with a link counts as 10. The limit renews at the start of each month (UTC).';
  if (limit === 'batch') return `The ${PLAN_NAME[plan]} plan allows ${allowed} posts in one batch. Upgrade to add more.`;
  const what = limit === 'channels' ? 'channels' : 'videos in the queue';
  return `The ${PLAN_NAME[plan]} plan allows ${allowed} ${what}. Upgrade to add more.`;
}

/**
 * 402 plan_limit with what ran out, so the app can open the right paywall. The routes send `extra`, so the error
 * body carries { code: 'plan_limit', message, limit, plan, allowed }.
 */
export function planLimitError(limit: PlanLimitName, plan: AutopostPlan, allowed: number) {
  const error = new AutopostError(402, 'plan_limit', planLimitMessage(limit, plan, allowed), { limit, plan, allowed });
  return Object.assign(error, { limit, plan, allowed });
}

/**
 * Throws plan_limit when one more channel or queued video would go over
 * the plan. `adding` is how many new items the caller is about to create.
 */
/** Comma separated staff addresses from AUTOPOST_STAFF_EMAILS, normalised for comparison. */
function staffEmails() {
  return (process.env.AUTOPOST_STAFF_EMAILS ?? '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * The store and Meta reviewers' account (review.ts) and our own staff accounts (AUTOPOST_STAFF_EMAILS) connect every
 * network under review in one sitting and record the review screencasts, so channel and queue limits do not stop them.
 * Their plan and purchase screens stay as they are for any other Free account.
 */
async function isUnlimitedAccount(userId: string) {
  const staff = staffEmails();
  if (!process.env.AUTOPOST_REVIEW_EMAIL && staff.length === 0) return false;
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user?.email) return false;
  if (staff.includes(user.email.trim().toLowerCase())) return true;
  if (!process.env.AUTOPOST_REVIEW_EMAIL) return false;
  // Loaded on demand: review.ts pulls in the email code helpers and their environment checks.
  const { isReviewEmail } = await import('../review');
  return isReviewEmail(user.email);
}

export async function assertPlanRoom(userId: string, kind: 'channels' | 'queue', adding = 1, client: Reader = db, now = new Date()) {
  if (!limitsEnforced() || adding <= 0) return;
  if (await isUnlimitedAccount(userId)) return;
  const { plan, limits } = await currentPlan(userId, now, client);
  const allowed = limits[kind];
  if (allowed === null) return;
  const used = (await usage(userId, client))[kind];
  if (used + adding > allowed) throw planLimitError(kind, plan, allowed);
}

/**
 * How many posts one batch request may hold (plan `batch`), or null while limits are off. The batch counts the posts
 * it returns, including replays of posts an earlier try of the same call created, so a retry gets the same answer.
 */
export async function batchAllowance(userId: string, client: Reader = db, now = new Date()) {
  if (!limitsEnforced()) return null;
  const { plan, limits } = await currentPlan(userId, now, client);
  return { plan, allowed: limits.batch };
}

/** Statistics period the plan allows; longer requests are cut, never refused. */
export async function allowedStatsDays(userId: string, wanted: number) {
  if (!limitsEnforced()) return wanted;
  const { limits } = await currentPlan(userId);
  return Math.min(wanted, limits.statsDays);
}
