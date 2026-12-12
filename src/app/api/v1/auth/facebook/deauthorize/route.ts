import { facebookDeauthorize, metaCallbackPing } from '@/lib/autopost/social/meta-callbacks';

export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return facebookDeauthorize(req);
}
export function GET() {
  return metaCallbackPing('Facebook');
}
