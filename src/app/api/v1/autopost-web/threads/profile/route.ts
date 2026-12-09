import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok } from '@/lib/autopost/http';
import { SocialApiError } from '@/lib/autopost/social/api';
import { grantAccess } from '@/lib/autopost/social/grant-delivery';

/** Username of a connected Threads profile, so the studio can show a name instead of a number. */
export async function GET(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const accountId = new URL(req.url).searchParams.get('accountId') ?? '';
  if (!/^threads:\d{1,90}$/.test(accountId)) return fail(400, 'invalid_account', 'Invalid profile');
  try {
    const access = await grantAccess(user.userId, 'threads', accountId);
    const me = new URL('https://graph.threads.com/v1.0/me');
    me.searchParams.set('fields', 'id,username');
    const response = await fetch(me, { headers: { Authorization: 'Bearer ' + access.token }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (response.status === 401 || response.status === 403) return fail(409, 'reconnect', 'Reconnect this Threads profile');
    if (!response.ok) return fail(502, 'provider_error', 'Could not load the Threads profile');
    const profile = z.object({ id: z.string(), username: z.string().regex(/^[\w.]{1,64}$/) }).parse(await response.json());
    if ('threads:' + profile.id !== accountId) return fail(403, 'unavailable', 'Profile unavailable');
    return ok({ accountId, name: '@' + profile.username });
  } catch (err) {
    // A revoked or dead token: the studio must say so instead of showing the profile as connected.
    if (err instanceof SocialApiError && err.code === 'auth') return fail(409, 'reconnect', 'Reconnect this Threads profile');
    return fail(502, 'provider_error', 'Could not load the Threads profile');
  }
}
