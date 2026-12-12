import { Prisma, type PrismaClient } from '@prisma/client';
import { isRuDataUnavailable } from '@/lib/ru-data/store';
import {
  REVOKED_CHANNEL_TITLE,
  grantOfChannel,
  refreshGoogleAccess,
  removeRevokedGrantData,
  type ChannelGrant,
} from './youtube-revocation';

/**
 * YouTube API Services Developer Policies III.E.4: data we got from YouTube (a channel's name, picture and
 * subscriber count) is refreshed or deleted within 30 days. The nightly job refreshes every YouTube channel row
 * that was not updated for 27 days, so a Google outage or an exhausted quota still leaves three more nights.
 *
 * - A working grant (the channel's own, else the person's Google sign-in grant): channels.list, one quota unit.
 * - Google refuses the grant (invalid_grant): tokens and YouTube data go, as in the revocation check.
 * - No grant, or the channel can no longer be read: the YouTube data is replaced with a placeholder and the row
 *   stays, with the person's own schedule and history. A row that is only a cache of the TubeForge dashboard (no
 *   Auto Post settings, no upload jobs) is deleted, together with its own Google row once that holds no token.
 * - A network, quota or server error changes nothing: the row is tried again the next night.
 */

export const REFRESH_AFTER_DAYS = 27;
export const RETENTION_DAYS = 30;
export const EXPIRED_AUDIT_ACTION = 'youtube.data_expired_cleanup';

const DAY_MS = 24 * 60 * 60 * 1000;
const SCOPE_REASONS = new Set(['insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT']);

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
type Db = Pick<PrismaClient, 'account' | 'channel' | 'autopostChannel' | 'auditLog' | '$transaction'>;

export interface RetentionSummary {
  stale: number;
  refreshed: number;
  scrubbed: number;
  deleted: number;
  alreadyClean: number;
  /** Not refreshed because of a network, quota or server error, or ru_data not answering: tried again the next night. */
  left: number;
  /** Rows of `left` already past the 30-day limit. */
  overdue: number;
}

export type ChannelRead =
  | { kind: 'ok'; title: string; thumbnail: string | null; subscribers: number }
  | { kind: 'gone' }
  | { kind: 'no_access' }
  | { kind: 'error' };

/** channels.list for one channel id with the person's own access token. */
export async function readYouTubeChannel(channelId: string, accessToken: string, fetcher: Fetcher = fetch): Promise<ChannelRead> {
  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.searchParams.set('part', 'snippet,statistics');
  url.searchParams.set('id', channelId);
  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { kind: 'error' };
  }
  const body = (await response.json().catch(() => null)) as {
    items?: Array<{
      id?: string;
      snippet?: { title?: unknown; thumbnails?: { default?: { url?: unknown }; medium?: { url?: unknown } } };
      statistics?: { subscriberCount?: unknown; hiddenSubscriberCount?: unknown };
    }>;
    error?: { errors?: Array<{ reason?: unknown }>; details?: Array<{ reason?: unknown }> };
  } | null;
  if (!response.ok) {
    const reasons = [...(body?.error?.errors ?? []), ...(body?.error?.details ?? [])].map(item => item?.reason);
    return response.status === 403 && reasons.some(reason => typeof reason === 'string' && SCOPE_REASONS.has(reason))
      ? { kind: 'no_access' }
      : { kind: 'error' };
  }
  if (!body || !Array.isArray(body.items)) return { kind: 'error' };
  const item = body.items.find(candidate => candidate?.id === channelId);
  if (!item) return { kind: 'gone' };
  const title = item.snippet?.title;
  if (typeof title !== 'string' || !title.trim()) return { kind: 'error' };
  const pictures = item.snippet?.thumbnails;
  const picture = [pictures?.medium?.url, pictures?.default?.url].find(value => typeof value === 'string' && value);
  const count = item.statistics?.subscriberCount;
  const subscribers = item.statistics?.hiddenSubscriberCount === true || typeof count !== 'string' || !/^\d+$/.test(count)
    ? 0
    : Math.min(Number(count), 2_147_483_647);
  return { kind: 'ok', title, thumbnail: (picture as string | undefined) ?? null, subscribers };
}

interface StaleChannel {
  id: string;
  userId: string;
  title: string;
  thumbnail: string | null;
  subscribers: number;
  updatedAt: Date;
  autopost: { channelId: string } | null;
  _count: { uploadJobs: number };
}

const isScrubbed = (c: StaleChannel) => c.title === REVOKED_CHANNEL_TITLE && c.thumbnail === null && c.subscribers === 0;
const holdsToken = (a: ChannelGrant) => !!(a.refresh_token || a.access_token || a.id_token);

/** Refreshes or removes the YouTube data of every stale YouTube channel row. With dryRun nothing is written. */
export async function refreshStaleYouTubeChannels(
  db: Db,
  client: { id: string; secret: string },
  options: { dryRun?: boolean; fetcher?: Fetcher; now?: Date; pauseMs?: number } = {},
): Promise<RetentionSummary> {
  const now = options.now ?? new Date();
  const fetcher = options.fetcher ?? fetch;
  const overdueBefore = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
  const channels: StaleChannel[] = await db.channel.findMany({
    where: { platform: 'YOUTUBE', updatedAt: { lt: new Date(now.getTime() - REFRESH_AFTER_DAYS * DAY_MS) } },
    select: {
      id: true, userId: true, title: true, thumbnail: true, subscribers: true, updatedAt: true,
      autopost: { select: { channelId: true } },
      _count: { select: { uploadJobs: true } },
    },
    orderBy: { updatedAt: 'asc' },
  });
  const summary: RetentionSummary = { stale: channels.length, refreshed: 0, scrubbed: 0, deleted: 0, alreadyClean: 0, left: 0, overdue: 0 };
  // One token refresh per grant and night: the sign-in grant can cover several channels.
  const access = new Map<string, Awaited<ReturnType<typeof refreshGoogleAccess>>>();
  const revokedGrants = new Set<string>();

  const scrub = async (channel: StaleChannel, reason: string) => {
    summary.scrubbed += 1;
    if (options.dryRun) return;
    await db.$transaction(async tx => {
      await tx.channel.update({ where: { id: channel.id }, data: { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 } });
      await tx.autopostChannel.updateMany({ where: { channelId: channel.id, connectionLostAt: null }, data: { connectionLostAt: now } });
      await tx.auditLog.create({ data: { userId: channel.userId, action: EXPIRED_AUDIT_ACTION, target: channel.id, metadata: { reason } } });
    });
  };

  const handle = async (channel: StaleChannel) => {
    const { own, grant } = await grantOfChannel(db, channel);
    let revoked = false;
    if (grant?.refresh_token) {
      let probe = access.get(grant.id);
      if (!probe) {
        probe = await refreshGoogleAccess(grant.refresh_token, client, fetcher);
        access.set(grant.id, probe);
        if (options.pauseMs) await new Promise(resolve => setTimeout(resolve, options.pauseMs));
      }
      if (probe.state === 'unknown' || (probe.state === 'active' && !probe.accessToken)) {
        summary.left += 1;
        if (channel.updatedAt < overdueBefore) summary.overdue += 1;
        return;
      }
      if (probe.state === 'revoked') {
        revoked = true;
        if (!options.dryRun && !revokedGrants.has(grant.id)) await removeRevokedGrantData(db, grant, now);
        revokedGrants.add(grant.id);
      } else {
        const read = await readYouTubeChannel(channel.id, probe.accessToken!, fetcher);
        if (read.kind === 'error') {
          summary.left += 1;
          if (channel.updatedAt < overdueBefore) summary.overdue += 1;
          return;
        }
        if (read.kind === 'ok') {
          summary.refreshed += 1;
          if (!options.dryRun) {
            await db.channel.update({
              where: { id: channel.id },
              data: { title: read.title, thumbnail: read.thumbnail, subscribers: read.subscribers },
            });
          }
          return;
        }
        await scrub(channel, read.kind === 'gone' ? 'youtube_channel_not_found' : 'youtube_read_scope_missing');
        return;
      }
    }

    // No working grant from here on. A revoked own grant has just lost its tokens.
    const ownEmpty = !own || (revoked && own.id === grant?.id) || !holdsToken(own);
    if (!channel.autopost && channel._count.uploadJobs === 0 && ownEmpty) {
      summary.deleted += 1;
      if (!options.dryRun) {
        await db.$transaction(async tx => {
          await tx.channel.delete({ where: { id: channel.id } });
          if (own) await tx.account.delete({ where: { id: own.id } });
        });
      }
      return;
    }
    if (revoked) {
      // removeRevokedGrantData already replaced the data and wrote the audit row.
      summary.scrubbed += 1;
      return;
    }
    if (isScrubbed(channel)) {
      summary.alreadyClean += 1;
      return;
    }
    await scrub(channel, 'no_google_grant');
  };

  for (const channel of channels) {
    const before = { ...summary };
    try {
      await handle(channel);
    } catch (error) {
      // ru_data did not answer for a person from Russia: their row waits for the next night, everybody else goes on.
      if (!isRuDataUnavailable(error)) throw error;
      Object.assign(summary, before);
      summary.left += 1;
      if (channel.updatedAt < overdueBefore) summary.overdue += 1;
    }
  }
  return summary;
}

/** Messages the TubeForge dashboard wrote when it first saw a channel: they quote the YouTube channel name. */
const CONNECTED_NOTICE = { title: 'Channel connected', startsWith: 'YouTube channel "', endsWith: '" has been connected' };
export const CONNECTED_NOTICE_WITHOUT_NAME = 'A YouTube channel has been connected';

/**
 * Channel names copied from YouTube into rows kept longer than 30 days: audit rows of a disconnected YouTube channel
 * (kept a year) and the dashboard's "channel connected" notices. After 30 days the name is removed; the rest stays.
 */
export async function forgetOldYouTubeNames(
  db: Pick<PrismaClient, '$executeRaw' | '$queryRaw' | 'notification'>,
  options: { dryRun?: boolean; now?: Date } = {},
): Promise<{ auditRows: number; notices: number }> {
  const before = new Date((options.now ?? new Date()).getTime() - RETENTION_DAYS * DAY_MS);
  const audit = Prisma.sql`"createdAt" < ${before} AND (
    (action = 'channel.disconnected' AND metadata ->> 'channelTitle' IS NOT NULL)
    OR (action = 'autopost.channel.disconnect' AND target ~ '^UC[A-Za-z0-9_-]{22}$' AND metadata ->> 'title' IS NOT NULL))`;
  const notices = {
    createdAt: { lt: before },
    title: CONNECTED_NOTICE.title,
    message: { startsWith: CONNECTED_NOTICE.startsWith, endsWith: CONNECTED_NOTICE.endsWith },
  };
  if (options.dryRun) {
    const [row] = await db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "AuditLog" WHERE ${audit}`;
    return { auditRows: row?.n ?? 0, notices: await db.notification.count({ where: notices }) };
  }
  const auditRows = await db.$executeRaw`UPDATE "AuditLog" SET metadata = metadata - 'channelTitle' - 'title' WHERE ${audit}`;
  const updated = await db.notification.updateMany({ where: notices, data: { message: CONNECTED_NOTICE_WITHOUT_NAME } });
  return { auditRows, notices: updated.count };
}
