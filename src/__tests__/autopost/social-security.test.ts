// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { openToken, sealToken, allowedReturn } from '@/lib/autopost/social/security';

describe('social token isolation', () => {
  const secret = 'a'.repeat(40);
  it('encrypts and binds tokens to their account context', () => {
    const sealed = sealToken('private-token', 'owner:tiktok:account', secret);
    expect(sealed).not.toContain('private-token');
    expect(openToken(sealed, 'owner:tiktok:account', secret)).toBe('private-token');
    expect(() => openToken(sealed, 'other:tiktok:account', secret)).toThrow();
    expect(() => openToken(sealed, 'owner:instagram:account', secret)).toThrow();
    expect(() => openToken(sealed.slice(0, -5), 'owner:tiktok:account', secret)).toThrow();
  });
  it('rejects missing encryption configuration and arbitrary callback targets', () => {
    expect(() => sealToken('token', 'owner', '')).toThrow();
    expect(allowedReturn('autopost://channels')).toBe(true);
    expect(allowedReturn('https://tubeforge.co/autopost')).toBe(true);
    expect(allowedReturn('https://evil.example/autopost')).toBe(false);
    expect(allowedReturn('autopost://steal')).toBe(false);
    expect(allowedReturn('javascript:alert(1)')).toBe(false);
  });
});
