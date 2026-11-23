import { hasAndroidDownload } from '../android-download-server';
import { isMarketLocale, isStudioLanguage, productName } from '../market-locales';
import { landingMessages } from '../landing-content';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { AutopostLanding } from '../AutopostLanding';
import { headers } from 'next/headers';
import { deviceLanguage } from '../launch-language';

export const dynamic = 'force-dynamic';
type LaunchProps = { searchParams: Promise<{ lang?: string | string[] }> };

function selectedLanguage(lang?: string | string[]) {
  return typeof lang === 'string' && isMarketLocale(lang) ? lang : undefined;
}

export async function generateMetadata({ searchParams }: LaunchProps) {
  const { lang } = await searchParams;
  const locale = selectedLanguage(lang) ?? deviceLanguage((await headers()).get('accept-language'), false);
  return { title: { absolute: productName(locale) }, robots: { index: false, follow: false } };
}

export default async function OpenAutopost({ searchParams }: LaunchProps) {
  const [session, { lang }] = await Promise.all([auth(), searchParams]);
  const selected = selectedLanguage(lang);
  const signedIn = Boolean(session?.user?.id);
  const locale = selected ?? deviceLanguage((await headers()).get('accept-language'), signedIn);
  if (signedIn) {
    redirect('/autopost/studio' + (locale && isStudioLanguage(locale) ? '?launchLang=' + locale : ''));
  }
  const androidDownload = await hasAndroidDownload();
  const landingLocale = locale ?? 'en';
  return <AutopostLanding androidDownload={androidDownload} restoreLanguage={!selected}
    page={{ locale: landingLocale, messages: await landingMessages(landingLocale, androidDownload) }} />;
}
