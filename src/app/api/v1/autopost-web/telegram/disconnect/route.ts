import { disconnectStudioGrant } from '@/lib/autopost/social/disconnect-studio-grant';

/** Removes the channel from the studio. The bot stays in the channel until its owner removes it in Telegram. */
export function POST(req: Request) {
  return disconnectStudioGrant(req, 'telegram');
}
