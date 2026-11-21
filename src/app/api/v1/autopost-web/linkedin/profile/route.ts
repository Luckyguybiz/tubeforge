import { NextResponse } from 'next/server';
import { linkedInDeliveryAccess } from '@/lib/autopost/social/linkedin-delivery-access';
import { SocialApiError } from '@/lib/autopost/social/api';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok } from '@/lib/autopost/http';

export async function GET(req:Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const accountId = new URL(req.url).searchParams.get('accountId') ?? '';
  if (!/^urn:li:person:[\w-]{1,128}$/.test(accountId)) return fail(400,'invalid_account','Invalid profile');
  try {
    const access = await linkedInDeliveryAccess(user.userId,accountId);
    const name = await access.memberName();
    await access.assertCurrent();
    return ok({ accountId, name });
  } catch (err) {
    if (err instanceof SocialApiError && err.code==='auth') return fail(403,'unavailable','Profile unavailable');
    return fail(502,'provider_error','Could not load the LinkedIn profile');
  }
}
