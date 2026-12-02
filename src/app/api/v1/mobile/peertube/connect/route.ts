/**
 * POST /api/v1/mobile/peertube/connect { instance, username, password, otp?, timezone? }: connects the first video
 * channel of a PeerTube account. The password is used for one sign-in request and never stored.
 */
import { connectPeertubeRoute } from '@/lib/autopost/social/peertube-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return connectPeertubeRoute(req);
}
