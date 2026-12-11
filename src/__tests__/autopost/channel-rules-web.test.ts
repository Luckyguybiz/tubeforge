// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PATCH } from '@/app/api/v1/autopost-web/channels/[id]/rules/route';

const m = vi.hoisted(() => ({ session: vi.fn(), findFirst: vi.fn(), save: vi.fn(), settings: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: m.session }));
vi.mock('@/server/db', () => ({ db: { channel: { findFirst: m.findFirst } } }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));
vi.mock('@/lib/autopost/social/config', async original => ({ ...await original<typeof import('@/lib/autopost/social/config')>(), studioSocialEnabled: () => false }));
vi.mock('@/lib/autopost/service', async original => ({
  ...await original<typeof import('@/lib/autopost/service')>(), updateSettings: m.save, ensureSettings: m.settings,
}));

const rules = { slotTimes: ['09:30','16:00'], weekdays: [1,3], postsPerDay: 2, minGapMinutes: 30, timezone: 'Asia/Almaty' };
const endpoint = 'https://tubeforge.co/api/v1/autopost-web/channels/ch/rules';
const ctx = { params: Promise.resolve({ id: 'ch' }) };
const change = (body: unknown, origin = 'https://tubeforge.co') => PATCH(eligibleRequest(endpoint, {
  method: 'PATCH', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}), ctx);
beforeEach(() => {
  vi.resetAllMocks();
  m.session.mockResolvedValue({ user: { id: 'owner' } });
  m.findFirst.mockResolvedValue({ id: 'ch', userId: 'owner', platform: 'YOUTUBE' });
});
describe('web channel schedule', () => {
  it('uses the owner and existing planner, normalizes times and returns its readback', async () => {
    m.settings.mockResolvedValue(rules);
    expect(await (await GET(eligibleRequest(endpoint), ctx)).json()).toEqual({ rules, pausedUntil: null });
    m.save.mockResolvedValue(rules);
    const res = await change({ rules: { ...rules, slotTimes: ['9:30','16:00'] }, expected: rules });
    expect(await res.json()).toEqual({ rules, pausedUntil: null });
    expect(m.findFirst).toHaveBeenCalledWith({ where: { id: 'ch', userId: 'owner', platform: { in: ['YOUTUBE', 'INSTAGRAM', 'TIKTOK', 'TELEGRAM', 'FACEBOOK', 'THREADS', 'LINKEDIN', 'PINTEREST', 'BLUESKY', 'TUMBLR', 'VK', 'OK', 'DISCORD', 'X', 'MISSKEY', 'PIXELFED', 'WORDPRESS', 'VIBER', 'GHOST', 'LINE', 'BLOGGER', 'NOSTR', 'PEERTUBE', 'LEMMY', 'MASTODON', 'SMUGMUG'] } } });
    expect(m.save).toHaveBeenCalledWith('owner', 'ch', { rules }, rules);
  });
  it('requires the session, matching origin, owned channel and approved network', async () => {
    expect((await change({rules, expected:rules}, 'https://example.invalid')).status).toBe(403);
    m.session.mockResolvedValueOnce(null);
    expect((await change({rules,expected:rules})).status).toBe(401);
    m.findFirst.mockResolvedValueOnce(null);
    expect((await change({rules,expected:rules})).status).toBe(404);
    m.findFirst.mockResolvedValueOnce({id:'ch', platform:'INSTAGRAM'});
    expect((await change({rules,expected:rules})).status).toBe(403);
    expect(m.save).not.toHaveBeenCalled();
  });
  it('refuses invalid input and unrelated state changes', async () => {
    for (const patch of [{ timezone:'Mars/Base' }, { slotTimes:['25:00'] }, { postsPerDay:0 }, { weekdays:[7] }, { pause:true }]) {
      expect((await change({rules:{...rules,...patch},expected:rules})).status).toBe(400);
    }
    expect((await change({rules})).status).toBe(400);
    expect(m.save).not.toHaveBeenCalled();
  });
  it('requires the previous pause for a pause-only change and reads back the saved state', async () => {
    const until = new Date(Date.now() + 3600000);
    m.save.mockResolvedValue({ ...rules, pausedUntil: until });
    expect((await change({ pause: { until: until.toISOString() } })).status).toBe(400);
    expect((await change({ pause: { until: '04:00', expected: null } })).status).toBe(400);
    const response = await change({ pause: { until: until.toISOString(), expected: null } });
    expect(await response.json()).toEqual({ rules, pausedUntil: until.toISOString() });
    expect(m.save).toHaveBeenCalledWith('owner', 'ch', { pausedUntil: until.toISOString(), expectedPausedUntil: null }, undefined);
  });

});
