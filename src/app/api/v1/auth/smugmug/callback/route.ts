import { completeSocialConnection } from '@/lib/autopost/social/connect';

/** SmugMug (OAuth 1.0a) returns oauth_token, which is the connection state, and oauth_verifier. Phone app only. */
export const dynamic = 'force-dynamic';
export function GET(req: Request) {
  return completeSocialConnection(req, 'smugmug');
}
