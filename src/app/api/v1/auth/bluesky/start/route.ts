import { startBlueskyConnectRoute } from '@/lib/autopost/social/connect-route';

export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return startBlueskyConnectRoute(req);
}
