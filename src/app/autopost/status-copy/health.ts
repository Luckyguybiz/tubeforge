import { db } from '@/server/db';
import { tiktokWebConnectOpen } from '@/lib/autopost/social/config';
import { landingNetworks, type LandingNetwork } from '../landing-networks';

export type HealthState = 'operational' | 'delayed' | 'down';

export interface NetworkHealth { id: LandingNetwork; name: string; web: boolean; app: boolean; state: HealthState }

export interface ServiceHealth {
  checkedAt: Date;
  site: HealthState;
  queue: HealthState;
  networks: NetworkHealth[];
  /** Networks closed until the network itself approves our app, in display order. */
  waiting: string[];
  /** TikTok is public in the phone app while the web sign-in still waits for TikTok. */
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

export interface HealthInput {
  now: Date;
  databaseOk: boolean;
  lateTotal: number;
  stuckTotal: number;
  /** Late posts keyed by the upper case platform name of the job (YOUTUBE, TIKTOK...). */
  lateByPlatform: Record<string, number>;
  /** Probe result per network id; a missing id has no probe. */
  reachable: Partial<Record<LandingNetwork, boolean>>;
  tiktokWebOpen: boolean;
  networks?: ReturnType<typeof landingNetworks>;
}

/** Pure part of the check, kept apart from the database and the network for tests. */
export function summarizeHealth(input: HealthInput): ServiceHealth {
  const state = input.networks ?? landingNetworks();
  const queue: HealthState = !input.databaseOk ? 'down'
    : input.lateTotal >= QUEUE_LATE_LIMIT || input.stuckTotal >= QUEUE_STUCK_LIMIT ? 'delayed' : 'operational';
  const networks = state.live.map((item): NetworkHealth => {
    const reachable = input.reachable[item.id];
    const late = input.lateByPlatform[item.id.toUpperCase()] ?? 0;
    const health: HealthState = reachable === false ? 'down' : late >= NETWORK_LATE_LIMIT ? 'delayed' : 'operational';
    return { id: item.id, name: item.name, web: item.web, app: item.app, state: health };
  });
  return {
    checkedAt: input.now,
    site: input.databaseOk ? 'operational' : 'down',
    queue,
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

async function measure(now: Date): Promise<ServiceHealth> {
  const networks = landingNetworks();
  const late = { lt: new Date(now.getTime() - LATE_AFTER_MS) };
  const lateWhere = { status: 'QUEUED' as const, OR: [{ scheduledAt: late }, { scheduledAt: null, createdAt: late }] };
  const [queueResult, probes] = await Promise.all([
    Promise.all([
      db.uploadJob.groupBy({ by: ['targetPlatform'], where: lateWhere, _count: { _all: true } }),
      db.uploadJob.count({ where: { status: 'UPLOADING', startedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) } } }),
    ]).then(value => ({ ok: true as const, value }), () => ({ ok: false as const })),
    Promise.all(networks.live.flatMap(item => {
      const url = networkProbe[item.id];
      return url ? [answers(url).then(ok => [item.id, ok] as const)] : [];
    })),
  ]);
  const lateByPlatform: Record<string, number> = {};
  let lateTotal = 0, stuckTotal = 0;
  if (queueResult.ok) {
    const [groups, stuck] = queueResult.value;
    for (const group of groups) { lateByPlatform[group.targetPlatform] = group._count._all; lateTotal += group._count._all; }
    stuckTotal = stuck;
  }
  return summarizeHealth({
    now, databaseOk: queueResult.ok, lateTotal, stuckTotal, lateByPlatform,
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
