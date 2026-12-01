import { NextResponse } from 'next/server';
import { ok, requireUser } from '@/lib/autopost/http';
import { preferredInstagramLogin, socialEnabled } from '@/lib/autopost/social/config';
import { telegramStudioConfig } from '@/lib/autopost/social/telegram';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return ok({ platforms: [
    { platform: 'youtube', available: true },
    { platform: 'instagram', available: socialEnabled('instagram', auth.userId), login: preferredInstagramLogin() },
    { platform: 'tiktok', available: socialEnabled('tiktok', auth.userId) },
    { platform: 'telegram', available: telegramStudioConfig(auth.userId) !== null },
  ] });
}
