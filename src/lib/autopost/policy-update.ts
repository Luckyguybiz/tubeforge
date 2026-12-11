/**
 * Privacy policy update of 10 December 2026.
 *
 * The rewritten policy describes Google and YouTube data more fully: the Google sign-in token kept
 * with a connected channel, how YouTube tokens are stored, and backup copies on a second server in
 * the United States. YouTube API Services Developer Policies (III.E.3.c) and the Google API Services
 * User Data Policy ask us to prompt people who gave Google data under the older text to accept the
 * new one. The answer is kept in the audit log, so the schema stays as it is.
 */
import { db } from '@/server/db';
import { isReviewEmail } from '@/lib/autopost/review';

export const POLICY_UPDATE_VERSION = '2026-12-10';
/** The rewritten policy went live at this moment (site commit c4767fd). Accounts created later accepted it at sign-up. */
export const POLICY_UPDATE_LIVE_AT = new Date('2026-12-10T21:47:07Z');
export const POLICY_ACCEPTED = 'privacy.policy_accepted';

export interface PolicyUpdateFacts {
  /** The account existed before the new policy went live. */
  createdBefore: boolean;
  /** Google data reached us: a Google sign-in, or a YouTube or Blogger channel. */
  hasGoogleData: boolean;
  /** Versions this person already accepted, from the audit log. */
  acceptedVersions: readonly (string | null)[];
}

/** People who gave Google data under the older policy accept the new one once. */
export function policyUpdateDue(facts: PolicyUpdateFacts): boolean {
  return facts.createdBefore && facts.hasGoogleData && !facts.acceptedVersions.includes(POLICY_UPDATE_VERSION);
}

export async function policyUpdateNeeded(userId: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { createdAt: true, email: true } });
  if (!user || user.createdAt >= POLICY_UPDATE_LIVE_AT) return false;
  // The store and platform reviewers' account is ours: nothing to accept, and a dialog would get in the way of a review.
  if (user.email && isReviewEmail(user.email)) return false;
  const [google, channel, accepted] = await Promise.all([
    db.account.findFirst({ where: { userId, provider: 'google' }, select: { provider: true } }),
    db.channel.findFirst({ where: { userId, platform: { in: ['YOUTUBE', 'BLOGGER'] } }, select: { id: true } }),
    db.auditLog.findMany({ where: { userId, action: POLICY_ACCEPTED }, select: { target: true }, take: 20 }),
  ]);
  return policyUpdateDue({
    createdBefore: true,
    hasGoogleData: Boolean(google || channel),
    acceptedVersions: accepted.map((row) => row.target),
  });
}

/** Records the acceptance once; a second click changes nothing. */
export async function acceptPolicyUpdate(userId: string, ipAddress: string, userAgent: string | null): Promise<void> {
  const seen = await db.auditLog.findFirst({ where: { userId, action: POLICY_ACCEPTED, target: POLICY_UPDATE_VERSION }, select: { id: true } });
  if (seen) return;
  await db.auditLog.create({
    data: {
      userId,
      action: POLICY_ACCEPTED,
      target: POLICY_UPDATE_VERSION,
      metadata: { document: 'privacy' },
      ipAddress,
      userAgent: userAgent?.slice(0, 300) ?? null,
    },
  });
}
