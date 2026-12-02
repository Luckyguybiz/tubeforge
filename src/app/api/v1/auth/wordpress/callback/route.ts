import { completeSocialConnection } from '@/lib/autopost/social/connect';

export const dynamic = 'force-dynamic';
export function GET(req: Request) {
  return completeSocialConnection(req, 'wordpress');
}
