/**
 * A grant is bound to the OAuth app that issued it (session_state holds that app's client id). When this server now
 * signs in with another app, the stored token is refused before any request (client_changed in tokens.ts and
 * grant-delivery.ts): the channel must be reconnected, and it must say so instead of looking connected.
 */
import { db } from '@/server/db';
import { socialConfig, studioGrantConfig } from './config';

export interface GrantClientRow { provider: string; session_state: string | null; scope: string | null }

/** The client id a grant of this provider must carry now; undefined when the check does not apply or the network is closed. */
function currentClient(row: GrantClientRow, userId: string): string | undefined {
  switch (row.provider) {
    case 'autopost_instagram': {
      const direct = !!row.scope?.split(/[, ]+/).includes('instagram_business_basic');
      return socialConfig('instagram', direct ? 'instagram' : 'facebook')?.clientId;
    }
    case 'autopost_facebook': return socialConfig('facebook')?.clientId;
    case 'autopost_tiktok': return socialConfig('tiktok')?.clientId;
    case 'autopost_threads': return studioGrantConfig('threads', userId)?.clientId;
    case 'autopost_linkedin': return studioGrantConfig('linkedin', userId)?.clientId;
    case 'autopost_pinterest': return studioGrantConfig('pinterest', userId)?.clientId;
    default: return undefined;
  }
}

/** True when the grant was issued by another app than the one this server uses now. */
export function grantFromOtherApp(row: GrantClientRow, userId: string): boolean {
  const expected = currentClient(row, userId);
  return expected !== undefined && row.session_state !== expected;
}

const PROVIDER: Partial<Record<string, string>> = {
  INSTAGRAM: 'autopost_instagram', FACEBOOK: 'autopost_facebook', TIKTOK: 'autopost_tiktok',
  THREADS: 'autopost_threads', LINKEDIN: 'autopost_linkedin', PINTEREST: 'autopost_pinterest',
};

/** True when this channel's grant was issued by another app, so a post to it would fail at publishing time. */
export async function channelGrantFromOtherApp(userId: string, channel: { id: string; platform: string }): Promise<boolean> {
  const provider = PROVIDER[channel.platform];
  if (!provider) return false;
  const row = await db.account.findFirst({ where: { userId, provider, providerAccountId: channel.id },
    select: { provider: true, session_state: true, scope: true } });
  return !!row && grantFromOtherApp(row, userId);
}
