import { NextResponse } from 'next/server';
import { ok, requireUser } from '@/lib/autopost/http';
import { blueskyEnabled, discordEnabled, preferredInstagramLogin, socialEnabled, studioGrantConfig, tumblrConfig, vkConfig,
  xConfig } from '@/lib/autopost/social/config';
import { telegramStudioConfig } from '@/lib/autopost/social/telegram';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return ok({ platforms: [
    { platform: 'youtube', available: true },
    { platform: 'instagram', available: socialEnabled('instagram', auth.userId), login: preferredInstagramLogin() },
    { platform: 'tiktok', available: socialEnabled('tiktok', auth.userId) },
    { platform: 'facebook', available: socialEnabled('facebook', auth.userId) },
    { platform: 'threads', available: studioGrantConfig('threads', auth.userId) !== null },
    { platform: 'pinterest', available: studioGrantConfig('pinterest', auth.userId) !== null },
    { platform: 'linkedin', available: studioGrantConfig('linkedin', auth.userId) !== null },
    { platform: 'bluesky', available: blueskyEnabled(auth.userId) },
    { platform: 'tumblr', available: tumblrConfig(auth.userId) !== null },
    { platform: 'vk', available: vkConfig(auth.userId) !== null },
    { platform: 'discord', available: discordEnabled(auth.userId) },
    { platform: 'x', available: xConfig(auth.userId) !== null },
    { platform: 'telegram', available: telegramStudioConfig(auth.userId) !== null },
  ] });
}
