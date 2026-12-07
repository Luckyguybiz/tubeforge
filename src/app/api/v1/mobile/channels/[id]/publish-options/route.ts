import { NextResponse } from 'next/server';
import { fail, ok, requireUser } from '@/lib/autopost/http';
import { AutopostError, ownedChannel } from '@/lib/autopost/service';
import { socialToken } from '@/lib/autopost/social/tokens';
import { SocialApi, SocialApiError, TIKTOK_CANNOT_POST, TIKTOK_CANNOT_POST_MESSAGE, tikTokCannotPost } from '@/lib/autopost/social/api';

export const dynamic = 'force-dynamic';
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await ctx.params;
    const channel = await ownedChannel(auth.userId, id);
    if (channel.platform !== 'TIKTOK') return fail(400, 'unsupported', 'Creator settings apply to TikTok');
    const token = await socialToken(auth.userId, 'tiktok', channel.id);
    return ok({ creator: await new SocialApi().creatorInfo(token) });
  } catch (error) {
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message, error.extra);
    if (tikTokCannotPost(error)) return fail(403, TIKTOK_CANNOT_POST, TIKTOK_CANNOT_POST_MESSAGE);
    if (error instanceof SocialApiError) return fail(error.code === 'auth' ? 409 : 502, error.code === 'auth' ? 'channel_lost' : 'provider_error', error.message);
    return fail(502, 'provider_error', 'Could not load TikTok publishing options');
  }
}
