import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { Studio } from './Studio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Auto Post Studio',
  robots: { index: false, follow: false },
};

export default async function AutopostStudioPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    const { view } = await searchParams;
    const returnTo = view === 'channels' ? '/autopost/studio?view=channels' : '/autopost/studio';
    redirect('/login?callbackUrl=' + encodeURIComponent(returnTo));
  }
  return <Studio />;
}
