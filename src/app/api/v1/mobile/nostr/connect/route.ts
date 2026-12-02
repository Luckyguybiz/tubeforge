/**
 * POST /api/v1/mobile/nostr/connect { bunker?, timezone? }: starts connecting a Nostr account through a remote signer
 * (NIP-46). With a bunker:// link we call the signer; without one the answer carries a nostrconnect:// link for the
 * signer app. Poll /api/v1/mobile/nostr/connect/status until the channel is saved.
 */
import { startNostrConnectRoute } from '@/lib/autopost/social/nostr-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return startNostrConnectRoute(req);
}
