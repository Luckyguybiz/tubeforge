// @vitest-environment node
import { eligibleRequest } from './eligible-request';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';

const mockAuth = vi.hoisted(() => vi.fn());
vi.mock('@/server/db', () => ({db:{verificationToken:{findUnique:vi.fn().mockResolvedValue(null)}}}));
vi.mock('@/server/auth', () => ({ auth: mockAuth }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: vi.fn() }));

beforeEach(() => mockAuth.mockReset());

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
  it('asks a signed-in browser to declare eligibility before using the studio API', async () => {
    mockAuth.mockResolvedValue({user:{id:'user'}});
    const result = await requireBrowserUser(new Request('https://tubeforge.co/api/v1/autopost-web'));
    expect(result).toHaveProperty('status',403);
  });

});
