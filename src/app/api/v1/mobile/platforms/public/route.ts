/**
 * GET /api/v1/mobile/platforms/public  which networks are open to everyone right now.
 *
 * No sign-in: the app asks before the person has an account, so that onboarding and the plans
 * screen do not offer a network that is still waiting for the platform's approval.
 * Same shape as /api/v1/mobile/platforms, minus anything that depends on the account.
 */
import { clientIp, fail, ok } from '@/lib/autopost/http';
import { PUBLIC_VISITOR, platformList } from '@/lib/autopost/platform-list';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limit = await rateLimit({ identifier: `autopost:platforms-public:${clientIp(req)}`, limit: 60, window: 60 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many requests');
  const platforms = platformList(PUBLIC_VISITOR).map(({ platform, available }) => ({ platform, available }));
  const res = ok({ platforms });
  res.headers.set('Cache-Control', 'public, max-age=300');
  return res;
}
