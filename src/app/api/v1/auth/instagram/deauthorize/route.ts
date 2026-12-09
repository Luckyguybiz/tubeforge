import { instagramCallbackPing, instagramDeauthorize } from '@/lib/autopost/social/instagram-meta-callbacks';

export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return instagramDeauthorize(req);
}
export function GET() {
  return instagramCallbackPing();
}
