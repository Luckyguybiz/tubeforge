import { NextResponse } from 'next/server';
import { blueskyClientMetadata } from '@/lib/autopost/social/bluesky-oauth';

export const dynamic = 'force-dynamic';
/**
 * atproto OAuth client metadata. Its URL is our client_id, so it must answer 200 with JSON, without redirects.
 * Public keys only; a short cache lets a removed key stop working soon (servers then end its sessions).
 */
export function GET() {
  const metadata = blueskyClientMetadata();
  if (!metadata) return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json(metadata, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
