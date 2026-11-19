import { isMarketLocale, isStudioLanguage, productName } from '../market-locales';
import { landingMessages } from '../landing-content';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { AutopostLanding } from '../AutopostLanding';

export const dynamic = 'force-dynamic';
export const metadata = { title: productName(), robots: { index: false, follow: false } };

export default async function OpenAutopost({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const [session, { lang }] = await Promise.all([auth(), searchParams]);
  const locale = typeof lang === 'string' && isMarketLocale(lang) ? lang : undefined;
  if (session?.user?.id) {
    redirect('/autopost/studio' + (locale && isStudioLanguage(locale) ? '?launchLang=' + locale : ''));
  }
  if (locale) return <AutopostLanding page={{ locale, messages: await landingMessages(locale) }} />;
  return <AutopostLanding />;
}
