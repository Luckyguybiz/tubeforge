import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { GET } from '@/app/autopost/get/route';
import { appStoreUrl, googlePlayUrl } from '@/app/autopost/store-links';

const open = (agent: string) => GET(new NextRequest('https://tubeforge.co/autopost/get', { headers: agent ? { 'user-agent': agent } : {} }));

describe('the address behind the QR code on the landing', () => {
  it('sends an iPhone to the App Store, an Android phone to Google Play and anything else to the download section', () => {
    expect(open('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148').headers.get('location')).toBe(appStoreUrl);
    expect(open('Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148').headers.get('location')).toBe(appStoreUrl);
    expect(open('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36').headers.get('location')).toBe(googlePlayUrl);
    expect(open('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15').headers.get('location')).toBe('https://tubeforge.co/autopost#download');
    const blank = open('');
    expect(blank.status).toBe(302);
    expect(blank.headers.get('location')).toBe('https://tubeforge.co/autopost#download');
    expect(blank.headers.get('cache-control')).toBe('no-store');
  });
});
