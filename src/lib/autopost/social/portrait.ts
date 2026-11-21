import { after } from 'next/server';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import type { MobileChannel } from '../present';
import { socialEnabled } from './config';
import { getTikTokProfile } from './oauth-api';
import { socialToken } from './tokens';

function expiringPortrait(value: string | null, leadMs: number) {
  if (!value) return false;
  const url = URL.parse(value);
  const expires = url?.searchParams.get('x-expires') ?? '';
  return /^\d{10}$/.test(expires) && Number(expires) * 1000 <= Date.now() + leadMs;
}

export function refreshChannelPortraits(userId: string, channels: MobileChannel[]) {
  if (!socialEnabled('tiktok', userId)) return;
  const stale = channels.filter(c => c.platform === 'tiktok' && c.connection === 'ok' && c.id.startsWith('tt:') && expiringPortrait(c.thumbnail, 3600_000));
  if (!stale.length) return;
  after(async () => {
    for (const channel of stale) {
      try {
        const limit = await rateLimit({identifier:'tiktok-portrait:' + userId + ':' + channel.id, limit:1, window:600});
        if (!limit.success) continue;
        const token = await socialToken(userId, 'tiktok', channel.id);
        const profile = await getTikTokProfile(token, channel.id.slice(3));
        const thumbnail = profile.avatar_url || null;
        if (thumbnail && (URL.parse(thumbnail)?.protocol !== 'https:' || expiringPortrait(thumbnail, 0))) continue;
        await db.channel.updateMany({
          where: { id:channel.id, userId, platform:'TIKTOK', thumbnail:channel.thumbnail },
          data: { thumbnail },
        });
      } catch {
        // A temporary provider failure must not change the channel or its connection state.
      }
    }
  });
}
