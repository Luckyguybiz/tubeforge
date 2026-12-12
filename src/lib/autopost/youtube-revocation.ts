import type { PrismaClient } from '@prisma/client';
import { isRuDataUnavailable } from '@/lib/ru-data/store';

/**
 * YouTube API Services Developer Policies: after a person removes access on Google's
 * security page, every piece of data we got through that consent is deleted within
 * 7 calendar days. Google does not tell us about such a revocation, so a daily check asks
 * Google whether each stored refresh token still works.
 *
 * Only Google's explicit `invalid_grant` answer counts as revoked: a network error, a
 * Google outage or a problem with our own client never removes anything.
 * The person's own work stays (schedule, videos, history); what came from YouTube goes:
 * tokens, the channel name, picture and subscriber count. The channel is marked as lost,
 * the same state other networks use, so the app asks to connect it again.
 */

export const REVOKED_CHANNEL_TITLE = 'YouTube channel';
/** A grant keyed by a channel id belongs to that channel only; sign-in grants carry a numeric Google id. */
const YOUTUBE_CHANNEL_ID = /^UC[\w-]{22}$/;
export const REVOCATION_AUDIT_ACTION = 'youtube.access_removed_cleanup';

export type GrantState = 'active' | 'revoked' | 'unknown';

export interface GrantProbe {
  state: GrantState;
  /** HTTP status from Google, 0 when the request did not complete. */
  status: number;
}

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

/** Asks Google to refresh the token. Nothing is stored: the probe only reads the answer. */
export async function probeGoogleGrant(
  refreshToken: string,
  client: { id: string; secret: string },
  fetcher: Fetcher = fetch,
): Promise<GrantProbe> {
  const { state, status } = await refreshGoogleAccess(refreshToken, client, fetcher);
  return { state, status };
}

/** The same refresh, also handing back the short-lived access token of an active grant (never stored here). */
export async function refreshGoogleAccess(
  refreshToken: string,
  client: { id: string; secret: string },
  fetcher: Fetcher = fetch,
): Promise<GrantProbe & { accessToken?: string }> {
  let response: Response;
  try {
    response = await fetcher('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: client.id,
        client_secret: client.secret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { state: 'unknown', status: 0 };
  }
  if (response.ok) {
    const body = (await response.json().catch(() => null)) as { access_token?: unknown } | null;
    return typeof body?.access_token === 'string' && body.access_token
      ? { state: 'active', status: response.status, accessToken: body.access_token }
      : { state: 'unknown', status: response.status };
  }
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  if (response.status === 400 && body?.error === 'invalid_grant') return { state: 'revoked', status: 400 };
  return { state: 'unknown', status: response.status };
}

export interface GoogleGrant {
  id: string;
  userId: string;
  providerAccountId: string;
}

type Db = Pick<PrismaClient, 'account' | 'channel' | '$transaction'>;

/**
 * Channels whose YouTube data came through this grant: the channel keyed by the grant
 * (a channel connected on its own), or, for the Google sign-in grant, the person's YouTube
 * channels that have no grant of their own.
 */
export async function channelsOfGrant(db: Db, grant: GoogleGrant): Promise<string[]> {
  if (YOUTUBE_CHANNEL_ID.test(grant.providerAccountId)) {
    const own = await db.channel.findFirst({
      where: { id: grant.providerAccountId, userId: grant.userId, platform: 'YOUTUBE' },
      select: { id: true },
    });
    return own ? [own.id] : [];
  }
  const channels = await db.channel.findMany({
    where: { userId: grant.userId, platform: 'YOUTUBE' },
    select: { id: true },
  });
  if (!channels.length) return [];
  const withOwnGrant = await db.account.findMany({
    where: { userId: grant.userId, provider: 'google', providerAccountId: { in: channels.map(c => c.id) } },
    select: { providerAccountId: true },
  });
  const separate = new Set(withOwnGrant.map(a => a.providerAccountId));
  return channels.map(c => c.id).filter(id => !separate.has(id));
}

export interface ChannelGrant extends GoogleGrant {
  refresh_token: string | null;
  access_token: string | null;
  id_token: string | null;
}

/**
 * The reverse of channelsOfGrant: the grant a channel's YouTube data comes through. `own` is the channel's own
 * Google row (even one whose tokens were removed); `grant` is the row that still holds a refresh token, if any.
 */
export async function grantOfChannel(db: Db, channel: { id: string; userId: string }):
  Promise<{ own: ChannelGrant | null; grant: ChannelGrant | null }> {
  const select = { id: true, userId: true, providerAccountId: true, refresh_token: true, access_token: true, id_token: true } as const;
  const own = await db.account.findFirst({
    where: { provider: 'google', providerAccountId: channel.id, userId: channel.userId },
    select,
  });
  if (own) return { own, grant: own.refresh_token ? own : null };
  const signIn = await db.account.findMany({
    where: { provider: 'google', userId: channel.userId, refresh_token: { not: null } },
    select,
    orderBy: { id: 'asc' },
  });
  return { own: null, grant: signIn.find(a => !YOUTUBE_CHANNEL_ID.test(a.providerAccountId)) ?? null };
}

/** Removes the tokens of a revoked grant and the YouTube data of its channels, in one transaction. */
export async function removeRevokedGrantData(db: Db, grant: GoogleGrant, now = new Date()): Promise<number> {
  const channels = await channelsOfGrant(db, grant);
  await db.$transaction(async tx => {
    await tx.account.update({
      where: { id: grant.id },
      data: { access_token: null, refresh_token: null, id_token: null, expires_at: null, scope: null },
    });
    for (const id of channels) {
      await tx.channel.update({ where: { id }, data: { title: REVOKED_CHANNEL_TITLE, thumbnail: null, subscribers: 0 } });
      await tx.autopostChannel.updateMany({ where: { channelId: id, connectionLostAt: null }, data: { connectionLostAt: now } });
    }
    await tx.auditLog.create({
      data: {
        userId: grant.userId,
        action: REVOCATION_AUDIT_ACTION,
        target: grant.id,
        metadata: { channels: channels.length, reason: 'google_invalid_grant' },
      },
    });
  });
  return channels.length;
}

export interface RevocationSummary {
  checked: number;
  active: number;
  revoked: number;
  unknown: number;
  channelsCleaned: number;
  /** Revoked, but not cleaned because ru_data did not answer: tried again the next night. */
  waiting: number;
}

/** Checks every stored Google grant once. With dryRun nothing is written. */
export async function checkGoogleGrants(
  db: Db,
  client: { id: string; secret: string },
  options: { dryRun?: boolean; fetcher?: Fetcher; now?: Date; pauseMs?: number } = {},
): Promise<RevocationSummary> {
  const grants = await db.account.findMany({
    where: { provider: 'google', refresh_token: { not: null } },
    select: { id: true, userId: true, providerAccountId: true, refresh_token: true },
    orderBy: { id: 'asc' },
  });
  const summary: RevocationSummary = { checked: 0, active: 0, revoked: 0, unknown: 0, channelsCleaned: 0, waiting: 0 };
  for (const grant of grants) {
    if (!grant.refresh_token) continue;
    summary.checked += 1;
    const probe = await probeGoogleGrant(grant.refresh_token, client, options.fetcher);
    summary[probe.state] += 1;
    if (probe.state === 'revoked') {
      try {
        summary.channelsCleaned += options.dryRun
          ? (await channelsOfGrant(db, grant)).length
          : await removeRevokedGrantData(db, grant, options.now);
      } catch (error) {
        // One person from Russia waits for ru_data; the other revoked grants are cleaned tonight.
        if (!isRuDataUnavailable(error)) throw error;
        summary.waiting += 1;
      }
    }
    if (options.pauseMs) await new Promise(resolve => setTimeout(resolve, options.pauseMs));
  }
  return summary;
}
