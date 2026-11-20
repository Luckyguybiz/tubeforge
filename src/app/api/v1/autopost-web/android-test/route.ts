import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isMarketLocale } from '@/app/autopost/market-locales';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { saveAndroidTestRequest } from '@/lib/autopost/android-test';
import { rateLimit } from '@/lib/rate-limit';

const common = z.object({ tag: z.string().regex(/^[0-9a-f]{64}$/), locale: z.string().refine(isMarketLocale) });
const Input = z.discriminatedUnion('action', [
  common.extend({ action: z.literal('request'), consent: z.literal(true) }).strict(),
  common.extend({ action: z.literal('withdraw') }).strict(),
]);

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const { action, tag, locale } = body.data;
  if (action === 'request') {
    const limit = await rateLimit({ identifier: 'android-test:' + user.userId, limit: 10, window: 900 });
    if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  }
  const result = await saveAndroidTestRequest(user.userId, tag, action === 'request', locale);
  if (!result) return fail(409, 'account_changed', 'Reload the page to check the current account');
  return ok(result);
}
