import { db } from '@/server/db';
import { tiktokWebConnectOpen } from '@/lib/autopost/social/config';
import { landingNetworks, type LandingNetwork } from '../landing-networks';

export type HealthState = 'operational' | 'delayed' | 'down';

/** Posts that reached the network and posts that failed, counted in the publishing queue. */
export interface DeliveryCounts { done: number; failed: number }
export interface DeliveryWindows { day: DeliveryCounts; week: DeliveryCounts }

/**
 * What we know about one period. `none`: nothing was published, so there is nothing to claim. Below
 * DELIVERY_PERCENT_FROM posts there are only words, so the page gives away neither a volume nor a percentage that one
 * post would swing: `clean` (posts went out, none failed) or `some`. From the threshold on it is the share of posts
 * that went out, between 0 and 1.
 */
export type DeliveryNote = { kind: 'none' } | { kind: 'clean' } | { kind: 'some' } | { kind: 'share'; share: number };
export interface DeliveryHealth { day: DeliveryNote; week: DeliveryNote }

export interface NetworkHealth {
  id: LandingNetwork; name: string; web: boolean; app: boolean; state: HealthState;
  /** Null when the network does not publish through the queue or the database did not answer. */
  delivery: DeliveryHealth | null;
}

export interface ServiceHealth {
  checkedAt: Date;
  site: HealthState;
  queue: HealthState;
  /** Every platform of the queue together, the closed ones included. Null when the database did not answer. */
  delivery: DeliveryHealth | null;
  networks: NetworkHealth[];
  /** Networks that are not open to everyone yet (the landing's review flag), in display order. */
  waiting: string[];
  /** TikTok is public in the phone app while the web sign-in is not open yet. */
  tiktokWebPending: boolean;
}

/**
 * API host we call for each network. Any HTTP answer below 500 means the API is up (most roots answer 4xx without a token).
 * Networks on servers people run themselves (Mastodon, Ghost, Misskey and the rest) have no single host to check.
 */
export const networkProbe: Partial<Record<LandingNetwork, string>> = {
  youtube: 'https://www.googleapis.com/youtube/v3/',
  telegram: 'https://api.telegram.org/',
  x: 'https://api.x.com/',
  linkedin: 'https://api.linkedin.com/',
  bluesky: 'https://bsky.social/xrpc/_health',
  tumblr: 'https://api.tumblr.com/',
  discord: 'https://discord.com/api/v10/gateway',
  wordpress: 'https://public-api.wordpress.com/',
  blogger: 'https://www.googleapis.com/blogger/v3/',
  viber: 'https://chatapi.viber.com/',
  line: 'https://api.line.me/',
  tiktok: 'https://open.tiktokapis.com/',
  instagram: 'https://graph.instagram.com/',
  threads: 'https://graph.threads.net/',
  facebook: 'https://graph.facebook.com/',
  pinterest: 'https://api.pinterest.com/',
  vimeo: 'https://api.vimeo.com/',
  vk: 'https://api.vk.com/',
  ok: 'https://api.ok.ru/',
  smugmug: 'https://api.smugmug.com/',
};

/** A post this long past its time without being picked up counts as late. */
export const LATE_AFTER_MS = 20 * 60_000;
/** An upload running this long is stuck. */
export const STUCK_AFTER_MS = 60 * 60_000;
/** Thresholds, so that one broken channel of one person does not paint the whole service as delayed. */
export const QUEUE_LATE_LIMIT = 5;
export const QUEUE_STUCK_LIMIT = 3;
export const NETWORK_LATE_LIMIT = 3;
/** A share is shown from this many posts in the period: the same sample the plan asks for before it trusts the number. */
export const DELIVERY_PERCENT_FROM = 100;
const DAY_MS = 24 * 60 * 60_000;

/** Rounded down to a tenth of a percent: 9999 of 10000 must not read as 100 % while a post failed. */
export function deliveryNote({ done, failed }: DeliveryCounts): DeliveryNote {
  const total = done + failed;
  if (total === 0) return { kind: 'none' };
  if (total >= DELIVERY_PERCENT_FROM) return { kind: 'share', share: Math.floor(done * 1000 / total) / 1000 };
  return failed > 0 ? { kind: 'some' } : { kind: 'clean' };
}

/**
 * Whether a period is worth a line on the page. One network gets a line only when a post failed or the period is large
 * enough for a share: "no failed posts" under a network nobody published to would be a claim without data, and the
 * same words under some networks only would show which of them are in use. The queue as a whole (`whole`) may say it.
 */
export function deliveryTold(note: DeliveryNote, whole: boolean): boolean {
  return note.kind === 'some' || note.kind === 'share' || (whole && note.kind === 'clean');
}

export interface HealthInput {
  now: Date;
  databaseOk: boolean;
  lateTotal: number;
  stuckTotal: number;
  /** Late posts keyed by the upper case platform name of the job (YOUTUBE, TIKTOK...). */
  lateByPlatform: Record<string, number>;
  /** Probe result per network id; a missing id has no probe. */
  reachable: Partial<Record<LandingNetwork, boolean>>;
  /** Finished posts keyed like lateByPlatform. A platform without posts is simply missing. */
  delivered?: Record<string, DeliveryWindows>;
  tiktokWebOpen: boolean;
  networks?: ReturnType<typeof landingNetworks>;
}

const empty: DeliveryWindows = { day: { done: 0, failed: 0 }, week: { done: 0, failed: 0 } };
const notes = (counts: DeliveryWindows): DeliveryHealth => ({ day: deliveryNote(counts.day), week: deliveryNote(counts.week) });

/** Pure part of the check, kept apart from the database and the network for tests. */
export function summarizeHealth(input: HealthInput): ServiceHealth {
  const state = input.networks ?? landingNetworks();
  const delivered = input.delivered ?? {};
  const queue: HealthState = !input.databaseOk ? 'down'
    : input.lateTotal >= QUEUE_LATE_LIMIT || input.stuckTotal >= QUEUE_STUCK_LIMIT ? 'delayed' : 'operational';
  const networks = state.live.map((item): NetworkHealth => {
    const reachable = input.reachable[item.id];
    const late = input.lateByPlatform[item.id.toUpperCase()] ?? 0;
    const health: HealthState = reachable === false ? 'down' : late >= NETWORK_LATE_LIMIT ? 'delayed' : 'operational';
    // The queue carries what the phone app publishes (and YouTube from the studio). A network open only in the web
    // studio (Mastodon, Vimeo) is sent straight from there: we hold no results for it and claim none.
    const delivery = input.databaseOk && item.app ? notes(delivered[item.id.toUpperCase()] ?? empty) : null;
    return { id: item.id, name: item.name, web: item.web, app: item.app, state: health, delivery };
  });
  const total = Object.values(delivered).reduce<DeliveryWindows>((sum, one) => ({
    day: { done: sum.day.done + one.day.done, failed: sum.day.failed + one.day.failed },
    week: { done: sum.week.done + one.week.done, failed: sum.week.failed + one.week.failed },
  }), empty);
  return {
    checkedAt: input.now,
    site: input.databaseOk ? 'operational' : 'down',
    queue,
    delivery: input.databaseOk ? notes(total) : null,
    networks,
    waiting: state.soon.filter(item => item.review).map(item => item.name),
    tiktokWebPending: state.live.some(item => item.id === 'tiktok') && !input.tiktokWebOpen,
  };
}

async function answers(url: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(4000), headers: { 'user-agent': 'AutoPostScheduler-Status/1.0 (+https://tubeforge.co/autopost/en/status)' } });
      if (res.status < 500) return true;
    } catch { /* timeout or network error: try once more */ }
  }
  return false;
}

/** The mark of the phone app on its posts (AUTOPOST_REF in lib/autopost/service; a test keeps the two equal). */
export const PHONE_APP_REF = 'autopost-app';

/**
 * Posts the queue should have taken by now. The processor takes a post whose time has come, and a post without a time
 * unless the phone app owns it: the app keeps such posts in reserve until a slot opens, so they wait on purpose.
 */
export function lateWhere(now: Date) {
  const before = { lt: new Date(now.getTime() - LATE_AFTER_MS) };
  return { status: 'QUEUED' as const, OR: [
    { scheduledAt: before },
    { scheduledAt: null, createdAt: before, OR: [{ consumerRef: null }, { consumerRef: { not: PHONE_APP_REF } }] },
  ] };
}

/**
 * Uploads that run too long. A post YouTube has already accepted is left out: it waits for YouTube to confirm it,
 * which may take up to a day and is not a fault of the queue.
 */
export function stuckWhere(now: Date) {
  return { status: 'UPLOADING' as const, youtubeVideoId: null, startedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) } };
}

async function measure(now: Date): Promise<ServiceHealth> {
  const networks = landingNetworks();
  const day = new Date(now.getTime() - DAY_MS), week = new Date(now.getTime() - 7 * DAY_MS);
  const finished = (status: 'COMPLETED' | 'FAILED', since: Date) => db.uploadJob.groupBy({
    by: ['targetPlatform'], _count: { _all: true },
    // A failed post of the social worker has no completedAt (only YouTube sets it): its time is the first one we have.
    where: status === 'COMPLETED' ? { status, completedAt: { gte: since } } : { status, OR: [
      { completedAt: { gte: since } },
      { completedAt: null, startedAt: { gte: since } },
      { completedAt: null, startedAt: null, scheduledAt: { gte: since } },
      { completedAt: null, startedAt: null, scheduledAt: null, createdAt: { gte: since } },
    ] },
  });
  const [queueResult, probes] = await Promise.all([
    Promise.all([
      db.uploadJob.groupBy({ by: ['targetPlatform'], where: lateWhere(now), _count: { _all: true } }),
      db.uploadJob.count({ where: stuckWhere(now) }),
      finished('COMPLETED', day), finished('FAILED', day), finished('COMPLETED', week), finished('FAILED', week),
    ]).then(value => ({ ok: true as const, value }), () => ({ ok: false as const })),
    Promise.all(networks.live.flatMap(item => {
      const url = networkProbe[item.id];
      return url ? [answers(url).then(ok => [item.id, ok] as const)] : [];
    })),
  ]);
  const lateByPlatform: Record<string, number> = {};
  let lateTotal = 0, stuckTotal = 0;
  const delivered: Record<string, DeliveryWindows> = {};
  if (queueResult.ok) {
    const [groups, stuck, doneDay, failedDay, doneWeek, failedWeek] = queueResult.value;
    for (const group of groups) { lateByPlatform[group.targetPlatform] = group._count._all; lateTotal += group._count._all; }
    stuckTotal = stuck;
    const add = (rows: typeof doneDay, period: 'day' | 'week', outcome: 'done' | 'failed') => {
      for (const row of rows) {
        const counts = delivered[row.targetPlatform] ?? (delivered[row.targetPlatform] = { day: { done: 0, failed: 0 }, week: { done: 0, failed: 0 } });
        counts[period][outcome] = row._count._all;
      }
    };
    add(doneDay, 'day', 'done'); add(failedDay, 'day', 'failed'); add(doneWeek, 'week', 'done'); add(failedWeek, 'week', 'failed');
  }
  return summarizeHealth({
    now, databaseOk: queueResult.ok, lateTotal, stuckTotal, lateByPlatform, delivered,
    reachable: Object.fromEntries(probes), tiktokWebOpen: tiktokWebConnectOpen(), networks,
  });
}

/** One check a minute at most, shared by every visitor and language. */
const TTL_MS = 60_000;
let cached: { at: number; value: Promise<ServiceHealth> } | null = null;

export function serviceHealth(): Promise<ServiceHealth> {
  const now = Date.now();
  if (!cached || now - cached.at > TTL_MS) {
    const value = measure(new Date(now));
    cached = { at: now, value };
    value.catch(() => { if (cached?.value === value) cached = null; });
  }
  return cached.value;
}
