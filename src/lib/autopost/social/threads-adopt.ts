/**
 * Threads, LinkedIn and Pinterest profiles connected to the studio before they became studio channels had a grant (Account row) and
 * no channel. Each such grant gets its channel once, without a new sign-in: named after the profile, with its picture, when
 * the network still accepts the token, and marked "Reconnect required" when it rejects it.
 */
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { assertPlanRoom } from '../billing/entitlement';
import { SocialApiError } from './api';
import { studioGrantConfig } from './config';
import { failureNote } from './failure-note';
import { grantAccess } from './grant-delivery';

const log = createLogger('autopost-grant-adopt');
const Profile = z.object({ id: z.string().regex(/^\d+$/), username: z.string().regex(/^[\w.]{1,64}$/),
  threads_profile_picture_url: z.string().url().nullish() });

type Probe = { kind: 'ok'; title: string; thumbnail: string | null } | { kind: 'lost' } | { kind: 'unknown' };
const httpsPicture = (picture: string | null | undefined) => picture && URL.parse(picture)?.protocol === 'https:' ? picture : null;

/** Reads the profile with the stored token; a token Threads rejects is "lost", a failure to reach Threads is "unknown". */
async function probeThreads(userId: string, accountId: string): Promise<Probe> {
  let token: string;
  try { token = (await grantAccess(userId, 'threads', accountId)).token; }
  catch (error) { return error instanceof SocialApiError && error.code === 'auth' ? { kind: 'lost' } : { kind: 'unknown' }; }
  const me = new URL('https://graph.threads.com/v1.0/me');
  me.searchParams.set('fields', 'id,username,threads_profile_picture_url');
  let response: Response;
  try {
    response = await fetch(me, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000) });
  } catch { return { kind: 'unknown' }; }
  const body: unknown = await response.json().catch(() => null);
  // Graph answers an invalid or revoked token with 401/403, or with 400 and OAuthException code 190.
  const oauthCode = (body as { error?: { code?: unknown } } | null)?.error?.code;
  if (response.status === 401 || response.status === 403 || (response.status === 400 && oauthCode === 190)) return { kind: 'lost' };
  if (!response.ok) return { kind: 'unknown' };
  const profile = Profile.safeParse(body);
  if (!profile.success || 'threads:' + profile.data.id !== accountId) return { kind: 'unknown' };
  return { kind: 'ok', title: '@' + profile.data.username, thumbnail: httpsPicture(profile.data.threads_profile_picture_url) };
}

const LinkedInProfile = z.object({ sub: z.string().regex(/^[\w-]+$/), name: z.string().min(1).max(200), picture: z.string().url().nullish() });

/** The OpenID userinfo of the member; LinkedIn answers a revoked or expired token with 401. */
async function probeLinkedIn(userId: string, accountId: string): Promise<Probe> {
  let token: string;
  try { token = (await grantAccess(userId, 'linkedin', accountId)).token; }
  catch (error) { return error instanceof SocialApiError && error.code === 'auth' ? { kind: 'lost' } : { kind: 'unknown' }; }
  let response: Response;
  try {
    response = await fetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: 'Bearer ' + token }, redirect: 'error',
      cache: 'no-store', signal: AbortSignal.timeout(5000) });
  } catch { return { kind: 'unknown' }; }
  if (response.status === 401) return { kind: 'lost' };
  if (!response.ok) return { kind: 'unknown' };
  const profile = LinkedInProfile.safeParse(await response.json().catch(() => null));
  if (!profile.success || 'urn:li:person:' + profile.data.sub !== accountId) return { kind: 'unknown' };
  return { kind: 'ok', title: profile.data.name, thumbnail: httpsPicture(profile.data.picture) };
}

const PinterestProfile = z.object({ id: z.string().regex(/^\d+$/), username: z.string().min(1).max(100), profile_image: z.string().url().nullish() });

/** The Pinterest user account; Pinterest answers a revoked or expired token with 401. */
async function probePinterest(userId: string, accountId: string): Promise<Probe> {
  let token: string;
  try { token = (await grantAccess(userId, 'pinterest', accountId)).token; }
  catch (error) { return error instanceof SocialApiError && error.code === 'auth' ? { kind: 'lost' } : { kind: 'unknown' }; }
  let response: Response;
  try {
    response = await fetch('https://api.pinterest.com/v5/user_account', { headers: { Authorization: 'Bearer ' + token }, redirect: 'error',
      cache: 'no-store', signal: AbortSignal.timeout(5000) });
  } catch { return { kind: 'unknown' }; }
  if (response.status === 401) return { kind: 'lost' };
  if (!response.ok) return { kind: 'unknown' };
  const profile = PinterestProfile.safeParse(await response.json().catch(() => null));
  if (!profile.success || 'pinterest:' + profile.data.id !== accountId) return { kind: 'unknown' };
  return { kind: 'ok', title: profile.data.username, thumbnail: httpsPicture(profile.data.profile_image) };
}

const NETWORKS = {
  threads: { id: /^threads:\d{1,90}$/, platform: 'THREADS', probe: probeThreads,
    fallback: (id: string) => 'Threads · #' + id.slice('threads:'.length) },
  linkedin: { id: /^urn:li:person:[\w-]{1,200}$/, platform: 'LINKEDIN', probe: probeLinkedIn,
    fallback: (id: string) => 'LinkedIn · #' + id.slice('urn:li:person:'.length) },
  pinterest: { id: /^pinterest:\d{1,90}$/, platform: 'PINTEREST', probe: probePinterest,
    fallback: (id: string) => 'Pinterest · #' + id.slice('pinterest:'.length) },
} as const;

/** Creates the missing channels of this person's studio Threads grants. Returns how many were created. */
export function adoptThreadsGrants(userId: string): Promise<number> {
  return adoptGrants(userId, 'threads');
}

/** Creates the missing channels of this person's studio LinkedIn grants. Returns how many were created. */
export function adoptLinkedInGrants(userId: string): Promise<number> {
  return adoptGrants(userId, 'linkedin');
}

/** Creates the missing channels of this person's studio Pinterest grants. Returns how many were created. */
export function adoptPinterestGrants(userId: string): Promise<number> {
  return adoptGrants(userId, 'pinterest');
}

async function adoptGrants(userId: string, network: keyof typeof NETWORKS): Promise<number> {
  if (!studioGrantConfig(network, userId)) return 0;
  const { id: GRANT_ID, platform, probe, fallback } = NETWORKS[network];
  const provider = 'autopost_' + network;
  const grants = await db.account.findMany({ where: { userId, provider }, select: { providerAccountId: true } });
  const ids = grants.map(grant => grant.providerAccountId).filter(id => GRANT_ID.test(id));
  if (!ids.length) return 0;
  const existing = new Set((await db.channel.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(channel => channel.id));
  const orphans = ids.filter(id => !existing.has(id));
  if (!orphans.length) return 0;
  // The new channel keeps the time zone the person already schedules in.
  const zone = await db.autopostChannel.findFirst({ where: { channel: { userId } }, orderBy: { channelId: 'asc' }, select: { timezone: true } });
  let created = 0;
  for (const id of orphans) {
    try {
      const limit = await rateLimit({ identifier: network + '-adopt:' + userId + ':' + id, limit: 1, window: 600 });
      if (!limit.success) continue;
      const found = await probe(userId, id);
      // The network did not answer: try again on a later visit instead of guessing the state.
      if (found.kind === 'unknown') continue;
      const title = found.kind === 'ok' ? found.title : fallback(id);
      const made = await db.$transaction(async tx => {
        const [channel, grant] = await Promise.all([
          tx.channel.findUnique({ where: { id }, select: { id: true } }),
          tx.account.findFirst({ where: { userId, provider, providerAccountId: id }, select: { id: true } }),
        ]);
        if (channel || !grant) return false;
        await assertPlanRoom(userId, 'channels', 1, tx);
        await tx.channel.create({ data: { id, userId, title, thumbnail: found.kind === 'ok' ? found.thumbnail : null, platform } });
        await tx.autopostChannel.create({ data: { channelId: id, timezone: zone?.timezone ?? 'UTC',
          connectionLostAt: found.kind === 'lost' ? new Date() : null } });
        await tx.auditLog.create({ data: { userId, action: 'autopost.' + network + '.connect', target: id,
          metadata: { via: 'studio', adopted: true, connection: found.kind } } });
        return true;
      }, { isolationLevel: 'Serializable' });
      if (made) created += 1;
    } catch (error) {
      // A full plan or a concurrent visit leaves the grant as it is; the next visit tries again.
      log.warn('Studio grant adoption skipped', { network, reason: failureNote(error) });
    }
  }
  return created;
}
