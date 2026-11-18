import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import middleware from '@/middleware';

describe('Autopost landing access', () => {
  it('serves the landing without a session', () => {
    const response = middleware(new NextRequest('https://tubeforge.co/autopost'));
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('allows signed-out visitors to send a support request', () => {
    const response = middleware(new NextRequest('https://tubeforge.co/api/contact', { method: 'POST' }));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('keeps the dashboard behind sign in', () => {
    const response = middleware(new NextRequest('https://tubeforge.co/dashboard'));
    expect(response.headers.get('location')).toContain('/login?callbackUrl=');
  });

  it('returns signed-out visitors to publishing after sign in', () => {
    const response = middleware(new NextRequest('https://tubeforge.co/publish'));
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/login');
    expect(location.searchParams.get('callbackUrl')).toBe('/publish');
  });
});
