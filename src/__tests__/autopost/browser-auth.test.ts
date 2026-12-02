// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';

const mockAuth = vi.hoisted(() => vi.fn());
const findMarker = vi.hoisted(() => vi.fn());
vi.mock('@/server/db', () => ({db:{verificationToken:{findUnique:findMarker}}}));
vi.mock('@/server/auth', () => ({ auth: mockAuth }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));

beforeEach(() => { mockAuth.mockReset(); findMarker.mockReset(); findMarker.mockResolvedValue(null); });
afterEach(() => vi.unstubAllEnvs());

describe('browser workspace authentication', () => {
  it('rejects a different origin before reading the session', async () => {
    const response = await requireBrowserUser(eligibleRequest('https://tubeforge.co/api/v1/autopost-web', {
      method: 'POST', headers: { origin: 'https://elsewhere.example' },
    }));
    expect(response).toHaveProperty('status', 403);
    expect(mockAuth).not.toHaveBeenCalled();
  });

  it('requires a user even when the request is same-origin', async () => {
    const response = await requireBrowserUser(eligibleRequest('https://tubeforge.co/api/v1/autopost-web/uploads', {
      method: 'POST', headers: { origin: 'https://tubeforge.co', 'x-forge-key': 'ignored-device-key' },
    }));
    expect(response).toHaveProperty('status', 401);
  });

  it('uses the signed-in account for an approved browser origin', async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: 'signed-in-user', plan: 'FREE', role: 'USER' },
      expires: '2026-12-01T00:00:00.000Z',
    });
    const response = await requireBrowserUser(eligibleRequest('https://tubeforge.co/api/v1/autopost-web', {
      method: 'POST', headers: { origin: 'https://tubeforge.co' },
    }));
    expect(response).toEqual({ userId: 'signed-in-user' });
  });
  it('asks a signed-in browser to declare eligibility before using the studio API when the gate is on', async () => {
    vi.stubEnv('AUTOPOST_AGE_GATE', 'true');
    vi.stubEnv('AUTH_SECRET', 'browser-auth-fixture');
    mockAuth.mockResolvedValue({user:{id:'user'}});
    const result = await requireBrowserUser(new Request('https://tubeforge.co/api/v1/autopost-web'));
    expect(result).toHaveProperty('status',403);
    expect(await (result as Response).json()).toMatchObject({ error: { code: 'age_confirmation_required' } });
  });
  it('lets a new account without any age declaration use the studio API when the gate is off', async () => {
    mockAuth.mockResolvedValue({user:{id:'new-user'}});
    for (const value of [undefined, 'false', '']) {
      if (value !== undefined) vi.stubEnv('AUTOPOST_AGE_GATE', value);
      const result = await requireBrowserUser(new Request('https://tubeforge.co/api/v1/autopost-web/connect', {
        method: 'POST', headers: { origin: 'https://tubeforge.co' },
      }));
      expect(result).toEqual({ userId: 'new-user' });
    }
    expect(findMarker).not.toHaveBeenCalled();
  });

});
