import { threadsDataDeletion } from '@/lib/autopost/social/threads-meta-callbacks';

export const dynamic = 'force-dynamic';
export function POST(req: Request) {
  return threadsDataDeletion(req);
}
