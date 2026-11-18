import { NextResponse } from 'next/server';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { uploadVideoRequest } from '@/lib/autopost/upload-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 900;

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  return uploadVideoRequest(req, user.userId);
}
