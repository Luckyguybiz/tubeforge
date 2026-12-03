import { notFound, permanentRedirect } from 'next/navigation';
import { LandingPage } from '../LandingPage';
import { landingMetadata } from '../landing-content';
import { isMarketLocale, marketLocales } from '../market-locales';

type Props = { params: Promise<{ language: string }> };

// Networks open and close with AUTOPOST_<NETWORK>_PUBLIC after `pm2 restart --update-env`: the page is rebuilt at most
// every five minutes instead of keeping the flags it saw at build time.
export const revalidate = 300;
export const dynamicParams = false;
export const generateStaticParams = () => marketLocales.map(language => ({ language }));

export async function generateMetadata({ params }: Props) {
  const { language } = await params;
  if (!isMarketLocale(language)) notFound();
  return landingMetadata(language);
}

export default async function LocalizedLanding({ params }: Props) {
  const { language } = await params;
  if (!isMarketLocale(language)) notFound();
  if (language === 'en') permanentRedirect('/autopost');
  return <LandingPage locale={language} />;
}
