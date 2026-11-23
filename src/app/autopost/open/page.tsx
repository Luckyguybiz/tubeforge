import { hasAndroidDownload } from '../android-download-server';
import { isMarketLocale, isStudioLanguage, productName } from '../market-locales';
import { landingMessages } from '../landing-content';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { AutopostLanding } from '../AutopostLanding';
import { cookies, headers } from 'next/headers';
import { deviceLanguage, languageKey } from '../launch-language';

export const dynamic = 'force-dynamic';
type LaunchProps = { searchParams: Promise<{ lang?: string | string[] }> };

function selectedLanguage(lang?: string | string[]) {
  return typeof lang === 'string' && isMarketLocale(lang) ? lang : undefined;
}

async function launchLanguage(lang: string | string[] | undefined, studio: boolean) {
  const explicit = selectedLanguage(lang);
  if (explicit) return explicit;
  const saved = selectedLanguage((await cookies()).get(languageKey)?.value);
  if (saved && (!studio || isStudioLanguage(saved))) return saved;
  return deviceLanguage((await headers()).get('accept-language'), studio);
}

export async function generateMetadata({ searchParams }: LaunchProps) {
  const { lang } = await searchParams;
  const locale = await launchLanguage(lang, false);
  return { title: { absolute: productName(locale) }, robots: { index: false, follow: false } };
}

export default async function OpenAutopost({ searchParams }: LaunchProps) {
  const [session, { lang }] = await Promise.all([auth(), searchParams]);
  const selected = selectedLanguage(lang);
  const signedIn = Boolean(session?.user?.id);
  const locale = await launchLanguage(lang, signedIn);
  if (signedIn) {
    redirect('/autopost/studio' + (locale && isStudioLanguage(locale) ? '?launchLang=' + locale : ''));
  }
  const androidDownload = await hasAndroidDownload();
  const landingLocale = locale ?? 'en';
  return <AutopostLanding androidDownload={androidDownload} restoreLanguage={!selected}
    page={{ locale: landingLocale, messages: await landingMessages(landingLocale, androidDownload) }} />;
}
