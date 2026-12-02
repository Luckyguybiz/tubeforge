/**
 * POST /api/v1/mobile/line/connect { channelAccessToken, timezone? }: connects a LINE Official Account with the
 * long-lived channel access token its owner issues in the LINE Developers Console.
 */
import { connectLineRoute } from '@/lib/autopost/social/line-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return connectLineRoute(req);
}
