import { finishConnectionRoute } from '@/lib/autopost/connect-resume';

export const dynamic = 'force-dynamic';
/** The app that started a bound connection claims it with its code verifier. */
export function POST(req: Request) {
  return finishConnectionRoute(req);
}
