import { db } from '@/server/db';
import { SocialApiError } from './api';
import { blueskyEnabled } from './config';
import { BLUESKY_CLIENT_ID, BlueskySession, BlueskySessionRevoked, refreshBlueskyTokens, revokeBlueskyToken,
  type BlueskySession as Session } from './bluesky-oauth';
import { openToken, sealToken } from './security';

export const BLUESKY_PROVIDER = 'autopost_bluesky';
/** Renew a little before expiry: access tokens live minutes, and an upload can take a while. */
const RENEW_BEFORE = 300;

export function blueskyChannelId(did: string): string {
  if (!/^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]{3,253})$/.test(did)) throw new Error('Invalid Bluesky account identifier');
  return 'bluesky:' + did;
}

export function readBlueskySession(sealed: string | null, context: string): Session {
  if (!sealed) throw new SocialApiError('auth');
  try { return BlueskySession.parse(JSON.parse(openToken(sealed, context + ':session'))); }
  catch { throw new SocialApiError('auth'); }
}

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; id_token: string | null };

/** The channel's session, renewed under a row lock when it is about to expire. */
export async function blueskyAccess(userId: string, channelId: string) {
  if (!blueskyEnabled(userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const owner = { userId, provider: BLUESKY_PROVIDER, providerAccountId: channelId, session_state: BLUESKY_CLIENT_ID };
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true, id_token: true } as const;
  const context = userId + ':bluesky:' + channelId;
  const row: Row | null = await db.account.findFirst({ where: owner, select });
  if (!row?.access_token || !row.refresh_token) throw new SocialApiError('auth');
  const session = readBlueskySession(row.id_token, context);
  if ('bluesky:' + session.did !== channelId) throw new SocialApiError('auth');
  const due = (r: Row) => (r.expires_at ?? 0) - Math.floor(Date.now() / 1000) < RENEW_BEFORE;
  let current = row;
  if (due(row)) {
    current = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${row.id} FOR UPDATE`;
      const locked: Row | null = await tx.account.findFirst({ where: { ...owner, id: row.id }, select });
      if (!locked?.access_token || !locked.refresh_token) throw new SocialApiError('auth');
      if (!due(locked)) return locked;
      let token;
      try {
        token = await refreshBlueskyTokens(session, openToken(locked.refresh_token, context + ':refresh'));
      } catch (error) {
        if (error instanceof BlueskySessionRevoked || (error instanceof SocialApiError && error.code === 'auth')) throw new SocialApiError('auth');
        // The old refresh token may still be valid; the step is retried later.
        throw new SocialApiError('network', true);
      }
      const data = {
        access_token: sealToken(token.access_token, context + ':access'),
        refresh_token: sealToken(token.refresh_token, context + ':refresh'),
        expires_at: token.expiresAt, scope: token.scope,
      };
      await tx.account.update({ where: { id: locked.id }, data });
      return { ...locked, ...data };
    }, { timeout: 30_000, maxWait: 10_000 });
  }
  const accessToken = openToken(current.access_token!, context + ':access');
  return {
    session, accessToken, did: session.did,
    /** The channel may have been reconnected or removed while the step ran; never post on a replaced session. */
    async assertCurrent() {
      if (!blueskyEnabled(userId) || !await db.account.findFirst({
        where: { ...owner, id: current.id, id_token: row.id_token }, select: { id: true },
      })) throw new SocialApiError('auth');
    },
  };
}
export type BlueskyAccess = Awaited<ReturnType<typeof blueskyAccess>>;

/** Disconnect: the grant belongs to this channel only, so the session is ended at the authorization server too. */
export async function revokeBlueskyGrant(userId: string, channelId: string, account: { refresh_token: string | null; id_token: string | null }) {
  if (!account.refresh_token) return false;
  try {
    const context = userId + ':bluesky:' + channelId;
    return await revokeBlueskyToken(readBlueskySession(account.id_token, context), openToken(account.refresh_token, context + ':refresh'));
  } catch { return false; }
}
