/**
 * Statistics for videos the app published: views, likes and comments by network,
 * compared with the previous period of the same length.
 * Numbers come from the networks themselves; nothing is estimated.
 */
import type { UploadJob } from '@prisma/client';
import { z } from 'zod';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';
import { AUTOPOST_REF, mobileV1Platforms } from './service';
import { socialGrant } from './social/tokens';
import { mastodonCounts } from './social/mastodon-instance-delivery';

const log = createLogger('autopost-stats');

export type StatsNetwork = 'youtube' | 'instagram' | 'tiktok' | 'telegram' | 'facebook' | 'threads' | 'linkedin' | 'pinterest' | 'bluesky' | 'tumblr'
  | 'vk' | 'ok' | 'discord' | 'x' | 'misskey' | 'pixelfed' | 'wordpress' | 'viber' | 'ghost' | 'line' | 'blogger'
  | 'nostr' | 'peertube' | 'lemmy' | 'mastodon' | 'smugmug';
/** Why a network has no numbers yet. */
export type StatsGap = 'pending_access' | 'not_available' | 'reconnect';

export interface Metric { views: number | null; likes: number | null; comments: number | null }
export interface NetworkStats extends Metric {
  platform: StatsNetwork;
  channels: number;
  published: number;
  followers: number | null;
  previous: Metric & { published: number };
  gap: StatsGap | null;
  /** Same days as MobileStats.daily, for this network only. */
  daily: DayStats[];
  previousDaily: DayStats[];
}
export interface DayStats extends Metric { date: string; published: number }
export interface TopPost extends Metric {
  postId: string; channelId: string; platform: StatsNetwork; title: string;
  thumbnailUrl: string | null; url: string | null; publishedAt: string;
}
export interface MobileStats {
  days: number;
  from: string;
  to: string;
  updatedAt: string;
  totals: Metric & { published: number; followers: number | null };
  previous: Metric & { published: number };
  networks: NetworkStats[];
  daily: DayStats[];
  /** Days of the previous period, oldest first, for the dashed comparison line. */
  previousDaily: DayStats[];
  top: TopPost[];
}

type Counts = { views: number | null; likes: number | null; comments: number | null };
export type Fetcher = typeof fetch;

const ytStats = z.object({ items: z.array(z.object({
  id: z.string(), statistics: z.object({
    viewCount: z.string().optional(), likeCount: z.string().optional(), commentCount: z.string().optional(),
    subscriberCount: z.string().optional(), hiddenSubscriberCount: z.boolean().optional(),
  }),
})).default([]) });

const num = (value?: string) => (value && /^\d+$/.test(value) ? Number(value) : null);

/** Public counters through the Data API key: one unit per 50 videos. */
export async function youtubeVideoCounts(ids: string[], key: string, fetcher: Fetcher = fetch) {
  const out = new Map<string, Counts>();
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50).filter(id => /^[\w-]{6,20}$/.test(id));
    if (!batch.length) continue;
    const url = new URL('https://www.googleapis.com/youtube/v3/videos');
    url.search = new URLSearchParams({ part: 'statistics', id: batch.join(','), key }).toString();
    const res = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error('YouTube statistics returned HTTP ' + res.status);
    for (const item of ytStats.parse(await res.json()).items) {
      out.set(item.id, { views: num(item.statistics.viewCount), likes: num(item.statistics.likeCount), comments: num(item.statistics.commentCount) });
    }
  }
  return out;
}

export async function youtubeSubscribers(channelIds: string[], key: string, fetcher: Fetcher = fetch) {
  const out = new Map<string, number>();
  const ids = channelIds.filter(id => /^UC[\w-]{22}$/.test(id));
  if (!ids.length) return out;
  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.search = new URLSearchParams({ part: 'statistics', id: ids.join(','), key }).toString();
  const res = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error('YouTube channel statistics returned HTTP ' + res.status);
  for (const item of ytStats.parse(await res.json()).items) {
    const count = item.statistics.hiddenSubscriberCount ? null : num(item.statistics.subscriberCount);
    if (count !== null) out.set(item.id, count);
  }
  return out;
}

const igMedia = z.object({ like_count: z.number().int().nonnegative().optional(), comments_count: z.number().int().nonnegative().optional() });
const igUser = z.object({ followers_count: z.number().int().nonnegative().optional() });

/** Likes and comments come with basic access; views need the insights permission. */
export async function instagramCounts(token: string, login: 'facebook' | 'instagram', mediaIds: string[], accountId: string, fetcher: Fetcher = fetch) {
  const graph = (login === 'instagram' ? 'https://graph.instagram.com' : 'https://graph.facebook.com') + '/v27.0/';
  const get = async (id: string, fields: string) => {
    const url = new URL(graph + encodeURIComponent(id));
    url.searchParams.set('fields', fields);
    const res = await fetcher(url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error('Instagram statistics returned HTTP ' + res.status);
    return res.json();
  };
  const media = new Map<string, Counts>();
  for (const id of mediaIds.slice(0, 100)) {
    if (!/^\d{1,40}$/.test(id)) continue;
    try {
      const m = igMedia.parse(await get(id, 'like_count,comments_count'));
      media.set(id, { views: null, likes: m.like_count ?? null, comments: m.comments_count ?? null });
    } catch { /* A deleted or private Reel is skipped instead of failing the screen. */ }
  }
  let followers: number | null = null;
  try { followers = igUser.parse(await get(accountId, 'followers_count')).followers_count ?? null; } catch { followers = null; }
  return { media, followers };
}

const remoteId = (job: UploadJob) => {
  const social = (job.metadata as { social?: { remoteId?: unknown } } | null)?.social;
  return typeof social?.remoteId === 'string' ? social.remoteId : null;
};
const urlOf = (job: UploadJob) => {
  if (job.targetPlatform === 'YOUTUBE' && job.youtubeVideoId) return 'https://www.youtube.com/watch?v=' + encodeURIComponent(job.youtubeVideoId);
  const social = (job.metadata as { social?: { externalUrl?: unknown } } | null)?.social;
  return typeof social?.externalUrl === 'string' ? social.externalUrl : null;
};

function add(target: Counts, value: Counts) {
  for (const key of ['views', 'likes', 'comments'] as const) {
    if (value[key] === null) continue;
    target[key] = (target[key] ?? 0) + (value[key] as number);
  }
}
const empty = (): Counts => ({ views: null, likes: null, comments: null });

const cache = new Map<string, { at: number; data: MobileStats }>();
const CACHE_MS = 10 * 60_000;

export async function buildStats(userId: string, days: number, now = new Date(), fetcher: Fetcher = fetch): Promise<MobileStats> {
  const hit = cache.get(userId + ':' + days);
  if (hit && now.getTime() - hit.at < CACHE_MS) return hit.data;

  const day = 86_400_000;
  const to = now;
  const from = new Date(now.getTime() - days * day);
  const previousFrom = new Date(now.getTime() - 2 * days * day);
  const [channels, jobs] = await Promise.all([
    db.channel.findMany({ where: { userId, platform: { in: mobileV1Platforms } }, select: { id: true, platform: true } }),
    db.uploadJob.findMany({
      where: { userId, consumerRef: AUTOPOST_REF, status: 'COMPLETED', targetPlatform: { in: mobileV1Platforms }, completedAt: { gte: previousFrom, lte: to } },
      orderBy: { completedAt: 'desc' }, take: 1000,
    }),
  ]);

  const counts = new Map<string, Counts>();
  const followers = new Map<string, number>();
  const gaps = new Map<StatsNetwork, StatsGap>();
  const key = process.env.YOUTUBE_API_KEY ?? '';

  const youtube = jobs.filter(job => job.targetPlatform === 'YOUTUBE' && job.youtubeVideoId);
  if (key) {
    try {
      const stats = await youtubeVideoCounts(youtube.map(job => job.youtubeVideoId!), key, fetcher);
      for (const job of youtube) { const c = stats.get(job.youtubeVideoId!); if (c) counts.set(job.id, c); }
      const subs = await youtubeSubscribers(channels.filter(c => c.platform === 'YOUTUBE').map(c => c.id), key, fetcher);
      subs.forEach((value, id) => followers.set(id, value));
    } catch (error) { log.warn('YouTube statistics unavailable', { error: String(error).slice(0, 120) }); }
  } else gaps.set('youtube', 'not_available');

  for (const channel of channels.filter(c => c.platform === 'INSTAGRAM')) {
    const own = jobs.filter(job => job.channelId === channel.id && remoteId(job));
    try {
      const grant = await socialGrant(userId, 'instagram', channel.id);
      const result = await instagramCounts(grant.token, grant.login, own.map(job => remoteId(job)!), channel.id.slice(3), fetcher);
      for (const job of own) { const c = result.media.get(remoteId(job)!); if (c) counts.set(job.id, c); }
      if (result.followers !== null) followers.set(channel.id, result.followers);
    } catch { gaps.set('instagram', 'reconnect'); }
  }
  // TikTok counters need the video.list permission, Telegram bots cannot read post views.
  gaps.set('tiktok', 'pending_access');
  gaps.set('telegram', 'not_available');
  // A webhook can post but cannot read anything back.
  gaps.set('discord', 'not_available');
  // Viber channel posts and LINE broadcasts return no post id to count views by; the Ghost Admin API has no view counts.
  for (const network of ['viber', 'ghost', 'line'] as const) gaps.set(network, 'not_available');
  // Insights for the newer networks need their own permissions after app review.
  // X post metrics are billed per post read, so they are not fetched yet.
  // Misskey, Pixelfed and WordPress.com reactions and views are not read yet; nor are Nostr, PeerTube, Lemmy and SmugMug ones.
  for (const network of ['facebook', 'threads', 'linkedin', 'pinterest', 'bluesky', 'tumblr', 'vk', 'ok', 'x', 'misskey', 'pixelfed', 'wordpress',
    'blogger', 'nostr', 'peertube', 'lemmy', 'smugmug'] as const) {
    gaps.set(network, 'pending_access');
  }
  // Mastodon answers favourites, replies and followers to the channel's own token; it has no view counts.
  for (const channel of channels.filter(c => c.platform === 'MASTODON').slice(0, 10)) {
    const own = jobs.filter(job => job.channelId === channel.id && remoteId(job));
    const result = await mastodonCounts(userId, channel.id, own.map(job => remoteId(job)!));
    for (const job of own) { const c = result.media.get(remoteId(job)!); if (c) counts.set(job.id, c); }
    if (result.followers !== null) followers.set(channel.id, result.followers);
    if (result.reconnect) gaps.set('mastodon', 'reconnect');
  }

  const networks = new Map<StatsNetwork, NetworkStats>();
  const totals = { ...empty(), published: 0, followers: null as number | null };
  const previous = { ...empty(), published: 0 };
  const blankDays = (offset: number) => {
    const out = new Map<string, DayStats>();
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now.getTime() - (i + offset) * day).toISOString().slice(0, 10);
      out.set(date, { date, published: 0, ...empty() });
    }
    return out;
  };
  const daily = blankDays(0);
  const previousDaily = blankDays(days);
  const networkDaily = new Map<StatsNetwork, { now: Map<string, DayStats>; before: Map<string, DayStats> }>();
  const daysOf = (platform: StatsNetwork) => {
    let found = networkDaily.get(platform);
    if (!found) { found = { now: blankDays(0), before: blankDays(days) }; networkDaily.set(platform, found); }
    return found;
  };
  for (const channel of channels) {
    const platform = channel.platform.toLowerCase() as StatsNetwork;
    const entry = networks.get(platform) ?? {
      platform, channels: 0, published: 0, followers: null, ...empty(), previous: { ...empty(), published: 0 }, gap: gaps.get(platform) ?? null,
      daily: [], previousDaily: [],
    };
    entry.channels += 1;
    const f = followers.get(channel.id);
    if (f !== undefined) { entry.followers = (entry.followers ?? 0) + f; totals.followers = (totals.followers ?? 0) + f; }
    networks.set(platform, entry);
  }
  const top: TopPost[] = [];
  for (const job of jobs) {
    const platform = job.targetPlatform.toLowerCase() as StatsNetwork;
    const entry = networks.get(platform);
    if (!entry || !job.completedAt) continue;
    const c = counts.get(job.id) ?? empty();
    if (job.completedAt >= from) {
      entry.published += 1; totals.published += 1;
      add(entry, c); add(totals, c);
      const key = job.completedAt.toISOString().slice(0, 10);
      for (const d of [daily.get(key), daysOf(platform).now.get(key)]) if (d) { d.published += 1; add(d, c); }
      top.push({ postId: job.id, channelId: job.channelId, platform, title: job.title, thumbnailUrl: job.thumbnailUrl, url: urlOf(job), publishedAt: job.completedAt.toISOString(), ...c });
    } else {
      entry.previous.published += 1; previous.published += 1;
      add(entry.previous, c); add(previous, c);
      const key = job.completedAt.toISOString().slice(0, 10);
      for (const d of [previousDaily.get(key), daysOf(platform).before.get(key)]) if (d) { d.published += 1; add(d, c); }
    }
  }
  top.sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || (b.likes ?? -1) - (a.likes ?? -1));
  // The ten best overall plus the five best of every network, so a smaller network still has its own top.
  const picked = new Set(top.slice(0, 10).map(t => t.postId));
  for (const platform of networks.keys()) top.filter(t => t.platform === platform).slice(0, 5).forEach(t => picked.add(t.postId));
  for (const [platform, entry] of networks) {
    const own = networkDaily.get(platform);
    entry.daily = own ? [...own.now.values()] : [...blankDays(0).values()];
    entry.previousDaily = own ? [...own.before.values()] : [...blankDays(days).values()];
  }
  const order: StatsNetwork[] = ['instagram', 'tiktok', 'youtube', 'facebook', 'threads', 'pinterest', 'linkedin', 'bluesky', 'tumblr', 'vk', 'ok', 'x',
    'mastodon', 'misskey', 'pixelfed', 'wordpress', 'blogger', 'smugmug', 'peertube', 'lemmy', 'nostr', 'telegram', 'discord', 'viber',
    'line', 'ghost'];
  const data: MobileStats = {
    days, from: from.toISOString(), to: to.toISOString(), updatedAt: now.toISOString(),
    totals, previous,
    networks: [...networks.values()].sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform)),
    daily: [...daily.values()],
    previousDaily: [...previousDaily.values()],
    top: top.filter(t => picked.has(t.postId)).slice(0, 30),
  };
  cache.set(userId + ':' + days, { at: now.getTime(), data });
  return data;
}

export function clearStatsCache() { cache.clear(); }
