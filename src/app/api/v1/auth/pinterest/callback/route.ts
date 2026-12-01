import { grantCallbackRoute } from '@/lib/autopost/social/connect-route';

export const dynamic = 'force-dynamic';
export function GET(req: Request) {
  return grantCallbackRoute(req, 'pinterest');
}
