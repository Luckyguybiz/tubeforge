import { hasAndroidDownload } from '../android-download-server';
import { notFound, permanentRedirect } from 'next/navigation';
import { LandingPage } from '../LandingPage';
import { landingMetadata } from '../landing-content';
import { isMarketLocale, marketLocales } from '../market-locales';

type Props = { params: Promise<{ language: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => marketLocales.map(language => ({ language }));

export async function generateMetadata({ params }: Props) {
  const { language } = await params;
  if (!isMarketLocale(language)) notFound();
  return landingMetadata(language, await hasAndroidDownload());
}

export default async function LocalizedLanding({ params }: Props) {
  const { language } = await params;
  if (!isMarketLocale(language)) notFound();
  if (language === 'en') permanentRedirect('/autopost');
  return <LandingPage locale={language} />;
}
