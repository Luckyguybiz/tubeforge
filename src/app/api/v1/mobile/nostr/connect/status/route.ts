/** POST /api/v1/mobile/nostr/connect/status { id }: waits up to 20 seconds for the signer, then answers the state. */
import { nostrConnectStatusRoute } from '@/lib/autopost/social/nostr-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export function POST(req: Request) {
  return nostrConnectStatusRoute(req);
}
