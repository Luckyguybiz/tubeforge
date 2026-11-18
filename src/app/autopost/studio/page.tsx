import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { Studio } from './Studio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Auto Post Studio',
  robots: { index: false, follow: false },
};

export default async function AutopostStudioPage() {
  const session = await auth();
  if (!session?.user?.id) redirect('/login?callbackUrl=%2Fautopost%2Fstudio');
  return <Studio />;
}
