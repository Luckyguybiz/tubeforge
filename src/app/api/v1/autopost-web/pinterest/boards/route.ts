import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok } from '@/lib/autopost/http';
import { studioGrantConfig } from '@/lib/autopost/social/config';
import { PinterestApiError, PinterestVideo } from '@/lib/autopost/social/pinterest-video';
import { openToken } from '@/lib/autopost/social/security';

export async function GET(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const config = studioGrantConfig('pinterest', user.userId);
  if (!config) return fail(403, 'unavailable', 'Pinterest is unavailable for this account');
  const params = new URL(req.url).searchParams;
  const accountId = params.get('accountId') ?? '';
  const bookmark = params.get('bookmark') ?? '';
  if (!/^pinterest:\d{1,90}$/.test(accountId) || bookmark.length > 4096) {
    return fail(400, 'invalid_input', 'Invalid Pinterest account or page');
  }
  const account = await db.account.findFirst({
    where: {userId:user.userId, provider:'autopost_pinterest', providerAccountId:accountId, session_state:config.clientId,
      OR:[{expires_at:null},{expires_at:{gt:Math.floor(Date.now()/1000)}}]},
    select: {access_token:true, scope:true},
  });
  if (!account?.access_token || !account.scope?.split(/[ ,]+/).includes('boards:read')) {
    return fail(409, 'channel_lost', 'Reconnect the Pinterest account');
  }
  try {
    const token = openToken(account.access_token, user.userId+':pinterest:'+accountId+':access');
    return ok(await new PinterestVideo(token,account.scope).boards(bookmark));
  } catch (error) {
    if (error instanceof PinterestApiError && (error.status === 401 || error.status === 403)) {
      return fail(409, 'channel_lost', 'Reconnect Pinterest and check board permissions');
    }
    if (error instanceof PinterestApiError && error.status === 429) {
      return fail(429, 'rate_limited', 'Try loading Pinterest boards later');
    }
    return fail(502, 'provider_error', 'Could not load Pinterest boards');
  }
}
