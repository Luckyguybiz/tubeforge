// @vitest-environment node
/**
 * LinkedIn API Terms 4.3: profile data is refreshed only while the member uses the app. Scheduled delivery reads the
 * stored grant and never asks LinkedIn for the member profile (userinfo); the name shown is the one saved at connect.
 */
import { afterEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ profile: vi.fn(), findFirst: vi.fn() }));
vi.mock('@/server/db', () => ({ db: { account: { findFirst: m.findFirst } } }));
vi.mock('@/lib/autopost/social/config', () => ({ studioGrantConfig: () => ({ clientId: 'client', clientSecret: 'secret' }) }));
vi.mock('@/lib/autopost/social/security', () => ({ openToken: (value: string) => value.replace('sealed:', '') }));
vi.mock('@/lib/autopost/social/linkedin-oauth', () => ({ linkedInMemberProfile: m.profile }));

const { linkedInDeliveryAccess } = await import('@/lib/autopost/social/linkedin-delivery-access');
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

it('gives delivery the grant and the post client without any profile request', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  m.findFirst.mockResolvedValue({ id: 'grant', access_token: 'sealed:token', scope: 'openid profile w_member_social' });
  const access = await linkedInDeliveryAccess('owner', 'urn:li:person:abc');
  await access.assertCurrent();
  expect(Object.keys(access).sort()).toEqual(['assertCurrent', 'client', 'grantId']);
  expect(m.profile).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
