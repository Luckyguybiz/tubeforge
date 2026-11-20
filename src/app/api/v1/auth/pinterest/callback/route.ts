import { completeStudioGrant } from '@/lib/autopost/social/studio-grant';

export function GET(req: Request) {
  return completeStudioGrant(req, 'pinterest');
}
