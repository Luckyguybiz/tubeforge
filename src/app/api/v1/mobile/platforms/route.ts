import { NextResponse } from 'next/server';
import { ok, requireUser } from '@/lib/autopost/http';
import { platformList } from '@/lib/autopost/platform-list';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return ok({ platforms: platformList(auth.userId) });
}
