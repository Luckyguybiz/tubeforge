import { after } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import type { MobileChannel } from '../present';
import { socialConfig, socialEnabled, studioGrantConfig } from './config';
import { getTikTokProfile } from './oauth-api';
import { socialGrant, socialToken } from './tokens';
import { grantAccess } from './grant-delivery';

/**
 * Profile pictures are signed CDN links that expire: TikTok writes the expiry as x-expires (unix seconds), Meta
 * (Instagram, Threads) as oe (unix seconds in hex), LinkedIn (media.licdn.com) as e (unix seconds). An expired link
 * shows initials instead of the picture.
 */
export function portraitExpiry(value: string | null): number | null {
  if (!value) return null;
  const url = URL.parse(value);
  const tiktok = url?.searchParams.get('x-expires') ?? '';
  if (/^\d{10}$/.test(tiktok)) return Number(tiktok) * 1000;
  const meta = url?.searchParams.get('oe') ?? '';
  if (/^[0-9a-f]{8}$/i.test(meta)) return parseInt(meta, 16) * 1000;
  const linkedin = url?.hostname.endsWith('.licdn.com') ? url.searchParams.get('e') ?? '' : '';
  if (/^\d{10}$/.test(linkedin)) return Number(linkedin) * 1000;
  return null;
}

function expiringPortrait(value: string | null, leadMs: number) {
  const expires = portraitExpiry(value);
  return expires !== null && expires <= Date.now() + leadMs;
}

const MetaPicture = z.object({ id: z.string().optional(), user_id: z.string().optional(),
  profile_picture_url: z.string().url().nullish(), threads_profile_picture_url: z.string().url().nullish() });

async function metaPicture(url: URL, token: string, remoteId: string, field: 'profile_picture_url' | 'threads_profile_picture_url') {
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Profile picture request failed: HTTP ' + response.status);
  const body = MetaPicture.parse(await response.json());
  if ((body.user_id ?? body.id) !== remoteId) throw new Error('Profile picture of another account');
  return body[field] ?? null;
}

const LinkedInPicture = z.object({ sub: z.string(), picture: z.string().url().nullish() });

/** A fresh profile picture link of this channel, or null when the profile has none. */
async function freshPortrait(userId: string, channel: MobileChannel): Promise<string | null> {
  if (channel.platform === 'tiktok') return (await getTikTokProfile(await socialToken(userId, 'tiktok', channel.id), channel.id.slice(3))).avatar_url || null;
  if (channel.platform === 'linkedin') {
    const response = await fetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: 'Bearer ' + (await grantAccess(userId, 'linkedin', channel.id)).token },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Profile picture request failed: HTTP ' + response.status);
    const body = LinkedInPicture.parse(await response.json());
    if ('urn:li:person:' + body.sub !== channel.id) throw new Error('Profile picture of another account');
    return body.picture ?? null;
  }
  if (channel.platform === 'threads') {
    const remoteId = channel.id.slice('threads:'.length);
    const url = new URL('https://graph.threads.com/v1.0/me');
    url.searchParams.set('fields', 'id,threads_profile_picture_url');
    return metaPicture(url, (await grantAccess(userId, 'threads', channel.id)).token, remoteId, 'threads_profile_picture_url');
  }
  // Instagram: Instagram Login reads /me on graph.instagram.com; the Facebook Login channel reads its account through the Page token.
  const remoteId = channel.id.slice(3);
  const grant = await socialGrant(userId, 'instagram', channel.id);
  const version = socialConfig('instagram', grant.login)?.graphVersion ?? 'v27.0';
  const url = grant.login === 'instagram'
    ? new URL(`https://graph.instagram.com/${version}/me`) : new URL(`https://graph.facebook.com/${version}/${remoteId}`);
  url.searchParams.set('fields', grant.login === 'instagram' ? 'user_id,profile_picture_url' : 'id,profile_picture_url');
  return metaPicture(url, grant.token, remoteId, 'profile_picture_url');
}

const PLATFORM = { tiktok: 'TIKTOK', instagram: 'INSTAGRAM', threads: 'THREADS', linkedin: 'LINKEDIN' } as const;
const PREFIX = { tiktok: 'tt:', instagram: 'ig:', threads: 'threads:', linkedin: 'urn:li:person:' } as const;
/** Refresh a day ahead: the studio may stay open, and Meta and LinkedIn links can expire within days. */
const LEAD_MS = 24 * 3600_000;

export function refreshChannelPortraits(userId: string, channels: MobileChannel[]) {
  const enabled = {
    tiktok: socialEnabled('tiktok', userId), instagram: socialEnabled('instagram', userId), threads: !!studioGrantConfig('threads', userId),
    linkedin: !!studioGrantConfig('linkedin', userId),
  };
  const stale = channels.filter(c => (c.platform === 'tiktok' || c.platform === 'instagram' || c.platform === 'threads' || c.platform === 'linkedin')
    && enabled[c.platform]
    && c.connection === 'ok' && c.id.startsWith(PREFIX[c.platform]) && expiringPortrait(c.thumbnail, c.platform === 'tiktok' ? 3600_000 : LEAD_MS));
  if (!stale.length) return;
  after(async () => {
    for (const channel of stale) {
      try {
        const platform = channel.platform as keyof typeof PLATFORM;
        const limit = await rateLimit({identifier:platform + '-portrait:' + userId + ':' + channel.id, limit:1, window:600});
        if (!limit.success) continue;
        const thumbnail = await freshPortrait(userId, channel);
        if (thumbnail && (URL.parse(thumbnail)?.protocol !== 'https:' || expiringPortrait(thumbnail, 0))) continue;
        await db.channel.updateMany({
          where: { id:channel.id, userId, platform:PLATFORM[platform], thumbnail:channel.thumbnail },
          data: { thumbnail },
        });
      } catch {
        // A temporary provider failure must not change the channel or its connection state.
      }
    }
  });
}
