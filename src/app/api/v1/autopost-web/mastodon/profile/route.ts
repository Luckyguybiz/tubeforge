import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { openToken } from '@/lib/autopost/social/security';

const body = z.object({ accountId: z.string().regex(/^mastodon\.social:\d{1,90}$/) }).strict();
const profile = z.object({ id: z.string().regex(/^\d+$/), acct: z.string().regex(/^[\w.-]{1,120}$/) });

/**
 * The name of a connected mastodon.social account, for the list of accounts in the studio. The grant holds the number
 * of the account only, so the name is read from mastodon.social with the grant's own token (the profile permission)
 * each time the list opens. Nothing is stored.
 */
export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const input = await readBody(req, body);
  if (!input.ok) return input.response;
  const limit = await rateLimit({ identifier: 'mastodon-profile:' + user.userId, limit: 60, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const account = await db.account.findFirst({
    where: { userId: user.userId, provider: 'autopost_mastodon', providerAccountId: input.data.accountId },
    select: { access_token: true, expires_at: true },
  });
  if (!account?.access_token || (account.expires_at && account.expires_at <= Date.now() / 1000)) {
    return fail(404, 'channel_lost', 'Reconnect this Mastodon account');
  }
  try {
    const token = openToken(account.access_token, user.userId + ':mastodon:' + input.data.accountId + ':access');
    // Credentials are issued by this instance and must never follow a redirect.
    const response = await fetch('https://mastodon.social/api/v1/accounts/verify_credentials', {
      headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return fail(502, 'provider_error', 'Mastodon did not return the account');
    const data = profile.parse(await response.json());
    if ('mastodon.social:' + data.id !== input.data.accountId) return fail(502, 'provider_error', 'Mastodon returned another account');
    return ok({ acct: data.acct });
  } catch {
    return fail(502, 'provider_error', 'Could not read the account from Mastodon');
  }
}
