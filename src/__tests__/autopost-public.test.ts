import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import middleware from '@/middleware';

describe('Autopost landing access', () => {
  it('serves the landing without a session', () => {
    const response = middleware(new NextRequest('https://tubeforge.co/autopost'));
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('keeps the dashboard behind sign in', () => {
    const response = middleware(new NextRequest('https://tubeforge.co/dashboard'));
    expect(response.headers.get('location')).toContain('/login?callbackUrl=');
  });
});
