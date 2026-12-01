// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { POST as mobileStart } from '@/app/api/v1/auth/youtube/start/route';
import { POST as studioStart } from '@/app/api/v1/autopost-web/connect/route';

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'fixture', AUTH_GOOGLE_ID: 'fixture-client' } }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: async () => ({ apiKeyId: 'fixture-key', userId: 'fixture-owner' }) }));
vi.mock('@/lib/autopost/browser-auth', () => ({ requireBrowserUser: async () => ({ userId: 'fixture-owner' }) }));
vi.mock('@/lib/autopost/studio-connection', () => ({ createStudioState: async () => 'fixture-state', isStudioState: () => false }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));
const expected = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/youtube.upload'];
function request(body: object) {
  return new Request('https://example.invalid', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
describe('YouTube channel consent requests', () => {
  it.each(['mobile','studio'])('requests only the product scopes for %s', async client => {
    const response = client === 'mobile' ? await mobileStart(request({ redirectUri: 'autopost://channels' })) : await studioStart(request({ platform: 'youtube' }));
    expect(response.status).toBe(200);
    const url = new URL((await response.json()).authorizationUrl);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('scope')?.split(' ').sort()).toEqual([...expected].sort());
    expect(url.searchParams.get('include_granted_scopes')).not.toBe('true');
    expect(url.searchParams.get('prompt')?.split(' ')).toEqual(expect.arrayContaining(['consent','select_account']));
    expect(url.searchParams.get('access_type')).toBe('offline');
  });
  it('keeps incremental consent for the web return address', async () => {
    expect((await mobileStart(request({ redirectUri: 'https://integrator.example.invalid/channels' }))).status).toBe(400);
    const response = await mobileStart(request({ redirectUri: 'https://tubeforge.co/autopost' }));
    const url = new URL((await response.json()).authorizationUrl);
    expect(url.hostname).toBe('accounts.google.com');
    expect(url.searchParams.get('include_granted_scopes')).toBe('true');
  });
});
