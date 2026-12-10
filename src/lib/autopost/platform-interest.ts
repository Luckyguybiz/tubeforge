/**
 * «Tell me when it opens»: a person asks to hear about a network that is still closed.
 * The audit log keeps it, so the schema stays as it is: one row when the person asks and one
 * more when the notification about the opened network was queued.
 */
import { db } from '@/server/db';
import { platformList } from '@/lib/autopost/platform-list';

export const INTEREST_ASKED = 'autopost.platform.interest';
export const INTEREST_TOLD = 'autopost.platform.interest_told';

/** Rows of both kinds read in one scan. Far above what the closed networks can collect today. */
const SCAN_ROWS = 20_000;

export type NetworkState = 'open' | 'closed' | 'unknown';

export function networkState(userId: string, platform: string): NetworkState {
  const entry = platformList(userId).find((p) => p.platform === platform);
  if (!entry) return 'unknown';
  return entry.available ? 'open' : 'closed';
}

export interface InterestRow {
  userId: string | null;
  action: string;
  target: string | null;
  createdAt: Date;
}

export interface WaitingPair {
  userId: string;
  platform: string;
  askedAt: Date;
}

/** Person and network pairs that asked and were not told since. Asking again after a notification counts again. */
export function waitingPairs(rows: InterestRow[]): WaitingPair[] {
  const asked = new Map<string, WaitingPair>();
  const told = new Map<string, Date>();
  for (const row of rows) {
    if (!row.userId || !row.target) continue;
    const key = `${row.userId}\n${row.target}`;
    if (row.action === INTEREST_ASKED) {
      const seen = asked.get(key);
      if (!seen || row.createdAt > seen.askedAt) asked.set(key, { userId: row.userId, platform: row.target, askedAt: row.createdAt });
    } else if (row.action === INTEREST_TOLD) {
      const seen = told.get(key);
      if (!seen || row.createdAt > seen) told.set(key, row.createdAt);
    }
  }
  return [...asked.entries()]
    .filter(([key, pair]) => {
      const toldAt = told.get(key);
      return !toldAt || toldAt < pair.askedAt;
    })
    .map(([, pair]) => pair);
}

async function waitingOf(userId: string): Promise<WaitingPair[]> {
  const rows = await db.auditLog.findMany({
    where: { userId, action: { in: [INTEREST_ASKED, INTEREST_TOLD] } },
    orderBy: { createdAt: 'asc' },
    take: 1000,
    select: { userId: true, action: true, target: true, createdAt: true },
  });
  return waitingPairs(rows);
}

/** Networks this account still waits for: asked, not told, and closed right now. */
export async function waitingNetworks(userId: string): Promise<string[]> {
  const pairs = await waitingOf(userId);
  return pairs.map((p) => p.platform).filter((platform) => networkState(userId, platform) === 'closed');
}

export type SaveResult = 'saved' | 'already_open' | 'unknown';

/** Safe to repeat: a network the person already waits for gets no second row. */
export async function saveInterest(userId: string, platform: string): Promise<SaveResult> {
  const state = networkState(userId, platform);
  if (state === 'unknown') return 'unknown';
  if (state === 'open') return 'already_open';
  const pairs = await waitingOf(userId);
  if (!pairs.some((p) => p.platform === platform)) {
    await db.auditLog.create({ data: { userId, action: INTEREST_ASKED, target: platform } });
  }
  return 'saved';
}

/**
 * Queues one notification for every person whose awaited network is open now.
 * A person without a phone that takes notifications stays waiting, so the promise is kept once a phone appears.
 */
export async function scanOpenedNetworks(): Promise<{ events: number }> {
  const rows = await db.auditLog.findMany({
    where: { action: { in: [INTEREST_ASKED, INTEREST_TOLD] }, userId: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: SCAN_ROWS,
    select: { userId: true, action: true, target: true, createdAt: true },
  });
  const opened = waitingPairs(rows).filter((p) => networkState(p.userId, p.platform) === 'open');
  if (!opened.length) return { events: 0 };
  const owners = await db.autopostPushToken.findMany({
    where: { userId: { in: [...new Set(opened.map((p) => p.userId))] }, disabledAt: null },
    distinct: ['userId'],
    select: { userId: true },
  });
  const reachable = new Set(owners.map((o) => o.userId));
  const ready = opened.filter((p) => reachable.has(p.userId));
  if (!ready.length) return { events: 0 };
  const created = await db.autopostPushEvent.createMany({
    data: ready.map((p) => ({
      userId: p.userId,
      kind: 'network_open',
      dedupeKey: `network_open:${p.platform}:${p.userId}:${p.askedAt.getTime()}`,
      // The network id: the notification turns it into the name in the language of the phone.
      title: p.platform,
    })),
    skipDuplicates: true,
  });
  await db.auditLog.createMany({ data: ready.map((p) => ({ userId: p.userId, action: INTEREST_TOLD, target: p.platform })) });
  return { events: created.count };
}
