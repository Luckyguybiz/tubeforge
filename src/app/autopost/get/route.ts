import { NextResponse, type NextRequest } from 'next/server';
import { appStoreUrl, googlePlayUrl } from '../store-links';

/**
 * The address behind the QR code on the landing: an iPhone or iPad goes to the App Store, an Android phone to Google Play,
 * anything else to the download section of the landing.
 */
export function GET(request: NextRequest) {
  const agent = request.headers.get('user-agent') ?? '';
  const target = /iPhone|iPad|iPod/i.test(agent) || (/Macintosh/i.test(agent) && /Mobile/i.test(agent))
    ? appStoreUrl
    // A fixed address: behind the proxy request.url carries the internal host.
    : /Android/i.test(agent) ? googlePlayUrl : 'https://tubeforge.co/autopost#download';
  return NextResponse.redirect(target, { status: 302, headers: { 'Cache-Control': 'no-store', Vary: 'User-Agent' } });
}
