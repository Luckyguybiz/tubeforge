import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Retired in December 2026. TikTok Content Sharing Guidelines forbid tools that download
 * TikTok videos or strip its watermark, and Auto Post publishes to TikTok through the
 * official Content Posting API. The route stays only to answer old clients clearly.
 */
function gone() {
  return NextResponse.json(
    { error: 'This tool has been retired.' },
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET() {
  return gone();
}

export async function POST() {
  return gone();
}
