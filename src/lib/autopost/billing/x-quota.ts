/**
 * X is a paid-plan feature with a monthly quota, because X bills the app for every request (PlanLimits.xUnitsPerMonth).
 * A post to X costs 1 unit, or 10 when its text holds a link (the same detection the X weighted counter uses).
 * The quota counts per calendar month in UTC.
 *
 * Unlike the store limits these checks are a cost guard: they apply whether or not AUTOPOST_LIMITS_ENFORCED is on.
 * Testers (AUTOPOST_SOCIAL_TEST_USER_IDS) are exempt.
 *
 * - Connect: Free cannot start or finish an X sign-in (402 plan_limit, limit 'x').
 * - Scheduling: a post whose units would take its month over the quota is refused (402 plan_limit, limit 'x_posts').
 *   Published, waiting and running X posts count in the month they are published or scheduled for; a post without a
 *   time yet counts in the current month.
 * - Delivery: the worker asks xDeliveryBlock before any X request of a step.
 */
import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
// service.ts imports this module too; its exports are used only inside functions.
import { AUTOPOST_REF } from '../service';
import { isSocialTester } from '../social/config';
import { xHasLink, xPostText } from '../social/x-post';
import { currentPlan, planLimitError } from './entitlement';

export const X_POST_UNITS = 1;
export const X_LINK_POST_UNITS = 10;

type Reader = Pick<Prisma.TransactionClient, 'autopostSubscription' | 'channel' | 'uploadJob'>;

/** Units one post to X costs against the monthly quota. */
export function xPostUnits(title: string, description?: string | null): number {
  return xHasLink(xPostText(title, description)) ? X_LINK_POST_UNITS : X_POST_UNITS;
}

/** The calendar month (UTC) that holds `at`: its first moment, the first moment of the next one and its key. */
export function xMonth(at: Date) {
  const start = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
  const end = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));
  return { start, end, key: start.toISOString().slice(0, 7) };
}

const sumUnits = (rows: { title: string; description: string | null }[]) =>
  rows.reduce((total, row) => total + xPostUnits(row.title, row.description), 0);

/**
 * Units of the person's X posts in the month that holds `at`: published ones by the time they went out, waiting and
 * running ones by their scheduled time, and the ones without a time in the current month. Failed and cancelled posts
 * do not count; they count again once retried or restored.
 */
export async function xUnitsInMonth(userId: string, at: Date, now = new Date(), client: Reader = db, exceptId?: string) {
  const { start, end, key } = xMonth(at);
  const inMonth = { gte: start, lt: end };
  const rows = await client.uploadJob.findMany({
    where: {
      userId, consumerRef: AUTOPOST_REF, targetPlatform: 'X', status: { in: ['COMPLETED', 'QUEUED', 'UPLOADING'] },
      ...(exceptId ? { id: { not: exceptId } } : {}),
      OR: [
        { completedAt: inMonth },
        { completedAt: null, scheduledAt: inMonth },
        ...(key === xMonth(now).key ? [{ completedAt: null, scheduledAt: null }] : []),
      ],
    },
    select: { title: true, description: true },
  });
  return sumUnits(rows);
}

/** The 402 for an X sign-in on a plan without X; null when the person may connect X. */
export async function xConnectRefusal(userId: string, now = new Date(), client: Reader = db) {
  if (isSocialTester(userId)) return null;
  const { plan, limits } = await currentPlan(userId, now, client);
  return limits.xUnitsPerMonth > 0 ? null : planLimitError('x', plan, 0);
}

/**
 * Throws 402 plan_limit (limit 'x_posts') when this post would take its month over the plan's X quota.
 * `post.scheduledAt` is the time the post is scheduled for (null: not placed yet, counted in the current month);
 * `exceptId` is the post itself when it already exists.
 */
export async function assertXRoom(userId: string, post: { title: string; description: string | null; scheduledAt: Date | null },
  options: { client?: Reader; now?: Date; exceptId?: string } = {}) {
  if (isSocialTester(userId)) return;
  const { client = db, now = new Date(), exceptId } = options;
  const { plan, limits } = await currentPlan(userId, now, client);
  const allowed = limits.xUnitsPerMonth;
  if (allowed <= 0) throw planLimitError('x_posts', plan, allowed);
  const used = await xUnitsInMonth(userId, post.scheduledAt ?? now, now, client, exceptId);
  if (used + xPostUnits(post.title, post.description) > allowed) throw planLimitError('x_posts', plan, allowed);
}

export type XDeliveryBlock = 'x_plan_required' | 'x_quota_exhausted';

/**
 * Checked by the worker before any X request of a delivery step. On Free nothing is sent (x_plan_required). A post
 * that has not started yet (stage new) is held when the posts already published this month plus the deliveries
 * running now leave no room for it (x_quota_exhausted, for example after a downgrade). Posts merely scheduled later
 * in the month do not hold back an earlier one. Neither reason marks the channel broken; the person retries after
 * upgrading.
 */
export async function xDeliveryBlock(job: { id: string; userId: string; title: string; description: string | null },
  stage: string, now = new Date(), client: Reader = db): Promise<XDeliveryBlock | null> {
  if (isSocialTester(job.userId)) return null;
  const { limits } = await currentPlan(job.userId, now, client);
  const allowed = limits.xUnitsPerMonth;
  if (allowed <= 0) return 'x_plan_required';
  if (stage !== 'new') return null;
  const { start, end } = xMonth(now);
  const rows = await client.uploadJob.findMany({
    where: {
      userId: job.userId, consumerRef: AUTOPOST_REF, targetPlatform: 'X', id: { not: job.id },
      OR: [{ status: 'COMPLETED', completedAt: { gte: start, lt: end } }, { status: 'UPLOADING' }],
    },
    select: { title: true, description: true, status: true, metadata: true },
  });
  // A running delivery that is still at stage new has spent nothing and is checked on its own turn.
  const spent = rows.filter(row => row.status === 'COMPLETED'
    || (row.metadata as { social?: { stage?: unknown } } | null)?.social?.stage !== 'new');
  return sumUnits(spent) + xPostUnits(job.title, job.description) > allowed ? 'x_quota_exhausted' : null;
}
