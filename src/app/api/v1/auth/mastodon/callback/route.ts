import { completeSocialConnection } from '@/lib/autopost/social/connect';
import { completeStudioGrant } from '@/lib/autopost/social/studio-grant';

/**
 * One callback for both Mastodon sign-ins. A phone channel (any server) comes back with the 64 hex digits of its
 * connection state; everything else is the web studio's mastodon.social grant, exactly as before.
 */
export function GET(req: Request) {
  const state = new URL(req.url).searchParams.get('state');
  return state && /^[a-f0-9]{64}$/.test(state) ? completeSocialConnection(req, 'mastodon') : completeStudioGrant(req, 'mastodon');
}
