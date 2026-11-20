import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { openToken } from '@/lib/autopost/social/security';

const body = z.object({ accountId: z.string().regex(/^mastodon\.social:\d{1,90}$/) }).strict();

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const input = await readBody(req, body);
  if (!input.ok) return input.response;
  const owner = { userId: user.userId, provider: 'autopost_mastodon', providerAccountId: input.data.accountId };
  const account = await db.account.findFirst({ where: owner, select: { id: true, access_token: true, session_state: true } });
  if (!account) return ok({ disconnected: true });

  // Former testers must be able to revoke a previously authorized grant too.
  const clientId = process.env.AUTOPOST_MASTODON_CLIENT_ID;
  const secret = process.env.AUTOPOST_MASTODON_CLIENT_SECRET;
  if (!clientId || !secret || clientId !== account.session_state || !account.access_token) {
    return fail(503, 'revocation_unavailable', 'Mastodon revocation is unavailable');
  }
  try {
    const token = openToken(account.access_token, user.userId + ':mastodon:' + input.data.accountId + ':access');
    const result = await fetch('https://mastodon.social/oauth/revoke', {
      method: 'POST', body: new URLSearchParams({ client_id: clientId, client_secret: secret, token }),
      redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    if (!result.ok) return fail(502, 'provider_error', 'Mastodon did not confirm revocation');
  } catch {
    return fail(502, 'provider_error', 'Could not confirm revocation with Mastodon');
  }

  const removed = await db.account.deleteMany({ where: { ...owner, id: account.id, access_token: account.access_token } });
  if (!removed.count && await db.account.findFirst({ where: owner, select: { id: true } })) {
    return fail(409, 'connection_changed', 'The account was reconnected. Check the current connection.');
  }
  return ok({ disconnected: true });
}
