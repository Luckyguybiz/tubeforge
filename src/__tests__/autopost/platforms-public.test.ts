import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'test-secret' } }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => null }));
vi.mock('@/server/db', () => ({ db: {} }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'user_tester');
  for (const flag of ['AUTOPOST_DISCORD_PUBLIC', 'AUTOPOST_BLUESKY_PUBLIC', 'AUTOPOST_TIKTOK_PUBLIC', 'AUTOPOST_INSTAGRAM_DIRECT_PUBLIC',
    'AUTOPOST_INSTAGRAM_PUBLIC', 'AUTOPOST_VIBER_PUBLIC']) vi.stubEnv(flag, '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function get(url: string, headers: Record<string, string> = {}) {
  return new Request(`https://tubeforge.co${url}`, { headers });
}

describe('GET /api/v1/mobile/platforms/public', () => {
  it('answers without sign-in with the networks open to everyone', async () => {
    vi.stubEnv('AUTOPOST_DISCORD_PUBLIC', 'true');
    const { GET } = await import('@/app/api/v1/mobile/platforms/public/route');
    const res = await GET(get('/api/v1/mobile/platforms/public', { 'x-real-ip': '203.0.113.10' }));
    expect(res.status).toBe(200);
    const body: { platforms: { platform: string; available: boolean }[] } = await res.json();
    const open = new Set(body.platforms.filter((p) => p.available).map((p) => p.platform));
    expect(open.has('youtube')).toBe(true);
    expect(open.has('discord')).toBe(true);
    expect(open.has('tiktok')).toBe(false);
    expect(open.has('instagram')).toBe(false);
    expect(open.has('viber')).toBe(false);
    expect(body.platforms).toHaveLength(26);
    // Nothing that depends on an account leaves this route.
    expect(body.platforms.every((p) => Object.keys(p).sort().join() === 'available,platform')).toBe(true);
    expect(res.headers.get('cache-control')).toContain('max-age=300');
  });

  it('never opens a network because some account is a tester', async () => {
    const { platformList, PUBLIC_VISITOR } = await import('@/lib/autopost/platform-list');
    const open = (userId: string) => platformList(userId).filter((p) => p.available).map((p) => p.platform);
    expect(open('user_tester')).toContain('discord');
    expect(open(PUBLIC_VISITOR)).not.toContain('discord');
    expect(open(PUBLIC_VISITOR)).toContain('youtube');
  });

  it('limits one address to sixty calls a minute', async () => {
    const { GET } = await import('@/app/api/v1/mobile/platforms/public/route');
    let last = 200;
    for (let i = 0; i < 61; i += 1) last = (await GET(get('/api/v1/mobile/platforms/public', { 'x-real-ip': '203.0.113.99' }))).status;
    expect(last).toBe(429);
  });
});
