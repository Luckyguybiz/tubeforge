// @vitest-environment node
import { expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ clear: vi.fn(), signOut: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ delete: m.clear }) }));
vi.mock('@/server/auth', () => ({ signOut: m.signOut }));
import { signOutForAndroidTest } from '@/app/autopost/android-test/actions';
import { AGE_COOKIE, APPLE_ENROLLMENT_COOKIE, APPLE_ENROLLMENT_PATH } from '@/lib/autopost/eligibility-server';

it('ends only the current session and clears its two short-lived declarations', async () => {
  await signOutForAndroidTest();
  expect(m.clear).toHaveBeenCalledWith(AGE_COOKIE);
  expect(m.clear).toHaveBeenCalledWith({ name: APPLE_ENROLLMENT_COOKIE, path: APPLE_ENROLLMENT_PATH, secure: true, sameSite: 'none' });
  expect(m.signOut).toHaveBeenCalledWith({ redirect: false, redirectTo: '/autopost/android-test' });
});
