/**
 * Threads profiles connected to the studio before Threads became a studio channel had a grant (Account row) and no
 * channel. Each such grant gets its channel once, without a new sign-in: named @username with the profile picture when
 * Threads still accepts the token, and marked "Reconnect required" when Threads rejects it.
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

const log = createLogger('autopost-threads-adopt');
const GRANT_ID = /^threads:\d{1,90}$/;
const Profile = z.object({ id: z.string().regex(/^\d+$/), username: z.string().regex(/^[\w.]{1,64}$/),
  threads_profile_picture_url: z.string().url().nullish() });

type Probe = { kind: 'ok'; title: string; thumbnail: string | null } | { kind: 'lost' } | { kind: 'unknown' };

/** Reads the profile with the stored token; a token Threads rejects is "lost", a failure to reach Threads is "unknown". */
async function probe(userId: string, accountId: string): Promise<Probe> {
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
  const picture = profile.data.threads_profile_picture_url ?? null;
  return { kind: 'ok', title: '@' + profile.data.username, thumbnail: picture && URL.parse(picture)?.protocol === 'https:' ? picture : null };
}

/** Creates the missing channels of this person's studio Threads grants. Returns how many were created. */
export async function adoptThreadsGrants(userId: string): Promise<number> {
  if (!studioGrantConfig('threads', userId)) return 0;
  const grants = await db.account.findMany({ where: { userId, provider: 'autopost_threads' }, select: { providerAccountId: true } });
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
      const limit = await rateLimit({ identifier: 'threads-adopt:' + userId + ':' + id, limit: 1, window: 600 });
      if (!limit.success) continue;
      const found = await probe(userId, id);
      // Threads did not answer: try again on a later visit instead of guessing the state.
      if (found.kind === 'unknown') continue;
      const title = found.kind === 'ok' ? found.title : 'Threads · #' + id.slice('threads:'.length);
      const made = await db.$transaction(async tx => {
        const [channel, grant] = await Promise.all([
          tx.channel.findUnique({ where: { id }, select: { id: true } }),
          tx.account.findFirst({ where: { userId, provider: 'autopost_threads', providerAccountId: id }, select: { id: true } }),
        ]);
        if (channel || !grant) return false;
        await assertPlanRoom(userId, 'channels', 1, tx);
        await tx.channel.create({ data: { id, userId, title, thumbnail: found.kind === 'ok' ? found.thumbnail : null, platform: 'THREADS' } });
        await tx.autopostChannel.create({ data: { channelId: id, timezone: zone?.timezone ?? 'UTC',
          connectionLostAt: found.kind === 'lost' ? new Date() : null } });
        await tx.auditLog.create({ data: { userId, action: 'autopost.threads.connect', target: id,
          metadata: { via: 'studio', adopted: true, connection: found.kind } } });
        return true;
      }, { isolationLevel: 'Serializable' });
      if (made) created += 1;
    } catch (error) {
      // A full plan or a concurrent visit leaves the grant as it is; the next visit tries again.
      log.warn('Threads grant adoption skipped', { reason: failureNote(error) });
    }
  }
  return created;
}
