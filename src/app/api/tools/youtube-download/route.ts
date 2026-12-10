import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Moved in December 2026 to /api/tools/video-inspector. The tool only reads public video details through the YouTube
 * Data API and never downloaded videos; the old path answers 410 so nothing on the site is named after downloading.
 */
function gone() {
  return NextResponse.json(
    { error: 'This endpoint has moved. Reload the page to use Video Inspector.' },
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET() {
  return gone();
}

export async function POST() {
  return gone();
}
