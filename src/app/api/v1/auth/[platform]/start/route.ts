import { startConnectRoute } from '@/lib/autopost/social/connect-route';

export const dynamic = 'force-dynamic';
export async function POST(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  return startConnectRoute(req, (await ctx.params).platform);
}
