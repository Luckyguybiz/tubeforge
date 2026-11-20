import { disconnectStudioGrant } from '@/lib/autopost/social/disconnect-studio-grant';

export function POST(req:Request) {
  return disconnectStudioGrant(req, 'pinterest');
}
