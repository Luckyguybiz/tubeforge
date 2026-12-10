/**
 * Access that ends: some networks give a token for a fixed time and no way for us to renew it.
 * LinkedIn is the one today, a member token lives 60 days. The person is warned a week and a day
 * before the end, so the channel is connected again before a video is missed.
 */
import { db } from '@/server/db';
import { DAY } from './time';

/** Providers of the Account table whose access we cannot renew, with the network id of each. */
export const ENDING_PROVIDERS: Record<string, string> = { autopost_linkedin: 'linkedin' };

/** The first warning goes out this many days before the end. */
export const ACCESS_WARN_DAYS = 7;

export type AccessStage = 'week' | 'day';

/** Which warning is due for an access that ends at this Unix time, or null outside the warning window. */
export function accessStage(expiresAtSec: number, now: Date): AccessStage | null {
  const left = expiresAtSec * 1000 - now.getTime();
  if (left <= 0 || left > ACCESS_WARN_DAYS * DAY) return null;
  return left <= DAY ? 'day' : 'week';
}

/** When the access of a grant ends, for the networks we cannot renew. null: no end, or we renew it ourselves. */
export function accessEndsAt(account: { provider: string; expires_at: number | null }): Date | null {
  return account.provider in ENDING_PROVIDERS && account.expires_at ? new Date(account.expires_at * 1000) : null;
}

/** Queues the warnings that are due. One per channel, end of access and stage: the dedupe key keeps repeats out. */
export async function scanAccessEnding(now = new Date()): Promise<{ events: number }> {
  const nowSec = Math.floor(now.getTime() / 1000);
  const grants = await db.account.findMany({
    where: {
      provider: { in: Object.keys(ENDING_PROVIDERS) },
      access_token: { not: null },
      expires_at: { gt: nowSec, lte: nowSec + ACCESS_WARN_DAYS * 86400 },
    },
    select: { userId: true, provider: true, providerAccountId: true, expires_at: true },
    take: 2000,
  });
  if (!grants.length) return { events: 0 };
  const userIds = [...new Set(grants.map((g) => g.userId))];
  const [owners, channels] = await Promise.all([
    db.autopostPushToken.findMany({ where: { userId: { in: userIds }, disabledAt: null }, distinct: ['userId'], select: { userId: true } }),
    db.channel.findMany({
      where: { userId: { in: userIds }, id: { in: grants.map((g) => g.providerAccountId) } },
      select: { id: true, userId: true, autopost: { select: { connectionLostAt: true } } },
    }),
  ]);
  const reachable = new Set(owners.map((o) => o.userId));
  // A channel that was removed has nothing to warn about, and a lost one already shows its own notice.
  const live = new Set(channels.filter((c) => !c.autopost?.connectionLostAt).map((c) => `${c.userId}\n${c.id}`));
  const events: { userId: string; kind: string; dedupeKey: string; channelId: string; title: string; reason: string }[] = [];
  for (const g of grants) {
    const stage = g.expires_at ? accessStage(g.expires_at, now) : null;
    if (!stage || !reachable.has(g.userId) || !live.has(`${g.userId}\n${g.providerAccountId}`)) continue;
    events.push({
      userId: g.userId,
      kind: 'access_ending',
      dedupeKey: `access_ending:${g.providerAccountId}:${g.expires_at}:${stage}`,
      channelId: g.providerAccountId,
      // The network id: the notification turns it into the name. The stage goes into the reason code.
      title: ENDING_PROVIDERS[g.provider],
      reason: stage,
    });
  }
  if (!events.length) return { events: 0 };
  const created = await db.autopostPushEvent.createMany({ data: events, skipDuplicates: true });
  return { events: created.count };
}
