import type { Metadata } from 'next';
import { auth } from '@/server/auth';
import { readAndroidTestRequest } from '@/lib/autopost/android-test';
import { AndroidTestRequest } from './AndroidTestRequest';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Auto Post Scheduler for Android',
  description: 'Request an invitation to the upcoming Google Play closed test.',
  alternates: { canonical: '/autopost/android-test' },
};

export default async function AndroidTestPage() {
  const session = await auth();
  if (!session?.user?.id) return <AndroidTestRequest account={null} />;
  const account = await readAndroidTestRequest(session.user.id).catch(() => undefined);
  const loadError = account === undefined ? 'failure' : account === null ? 'noEmail' : undefined;
  return <AndroidTestRequest account={account ?? null} loadError={loadError} />;
}
