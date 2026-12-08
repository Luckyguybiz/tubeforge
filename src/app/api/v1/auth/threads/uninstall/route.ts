import { threadsUninstall } from '@/lib/autopost/social/threads-meta-callbacks';

export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return threadsUninstall(req);
}
