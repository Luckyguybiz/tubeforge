'use server';

import { cookies } from 'next/headers';
import { AGE_COOKIE, APPLE_ENROLLMENT_COOKIE, APPLE_ENROLLMENT_PATH } from '@/lib/autopost/eligibility-server';
import { signOut } from '@/server/auth';

/** Only the current browser session changes. Consent is recorded by the invitation form. */
export async function signOutForAndroidTest() {
  const jar = await cookies();
  jar.delete(AGE_COOKIE);
  jar.delete({ name: APPLE_ENROLLMENT_COOKIE, path: APPLE_ENROLLMENT_PATH, secure: true, sameSite: 'none' });
  await signOut({ redirect: false, redirectTo: '/autopost/android-test' });
}
