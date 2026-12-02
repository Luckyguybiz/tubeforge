/**
 * POST /api/v1/mobile/viber/connect { token, timezone? }: connects a Viber channel with the token its super admin copies
 * from Developer Tools.
 */
import { connectViberRoute } from '@/lib/autopost/social/viber-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return connectViberRoute(req);
}
