/**
 * POST /api/v1/mobile/discord/connect { webhookUrl, timezone? }: connects a Discord text channel through its webhook.
 */
import { connectDiscordRoute } from '@/lib/autopost/social/discord-connect';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return connectDiscordRoute(req);
}
