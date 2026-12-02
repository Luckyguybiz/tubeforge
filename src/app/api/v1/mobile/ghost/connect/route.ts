/**
 * POST /api/v1/mobile/ghost/connect { siteUrl, adminKey, timezone? }: connects a Ghost site with the Admin API key of a
 * custom integration.
 */
import { connectGhostRoute } from '@/lib/autopost/social/ghost-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return connectGhostRoute(req);
}
