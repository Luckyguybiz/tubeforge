import { confirmConnectionRoute } from '@/lib/autopost/connect-resume';

export const dynamic = 'force-dynamic';
/** The confirmation page shown to apps without the connection binding links here. */
export function GET(req: Request) {
  return confirmConnectionRoute(req);
}
