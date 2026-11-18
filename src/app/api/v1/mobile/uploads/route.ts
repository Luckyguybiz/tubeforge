/**
 * POST /api/v1/mobile/uploads
 * Body: the video bytes as is (Content-Type: video/mp4 | video/quicktime | video/webm).
 *
 * Streams the file to the media disk and answers with a fileId for
 * POST /api/v1/mobile/posts. The path is excluded from the middleware
 * matcher (src/middleware.ts), so its 100 MB body buffer does not apply.
 */
import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/autopost/http';
import { uploadVideoRequest } from '@/lib/autopost/upload-request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 900;

export async function POST(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return uploadVideoRequest(req, auth.userId);
}
