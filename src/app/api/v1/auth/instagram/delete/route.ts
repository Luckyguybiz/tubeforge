import { instagramCallbackPing, instagramDataDeletion } from '@/lib/autopost/social/instagram-meta-callbacks';

export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return instagramDataDeletion(req);
}
export function GET() {
  return instagramCallbackPing();
}
