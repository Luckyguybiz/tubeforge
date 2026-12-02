/**
 * POST /api/v1/mobile/lemmy/connect { instance, username, password, totp?, community, timezone? }: connects a Lemmy
 * account to one community. The password is used for one sign-in request and never stored.
 */
import { connectLemmyRoute } from '@/lib/autopost/social/lemmy-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return connectLemmyRoute(req);
}
