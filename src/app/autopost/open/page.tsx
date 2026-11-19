import { productName } from '../market-locales';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { AutopostLanding } from '../AutopostLanding';

export const dynamic = 'force-dynamic';
export const metadata = { title: productName(), robots: { index: false, follow: false } };

export default async function OpenAutopost() {
  const session = await auth();
  if (session?.user?.id) redirect('/autopost/studio');
  return <AutopostLanding />;
}
