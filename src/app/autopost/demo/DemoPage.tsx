import type { Metadata } from 'next';
import { publicMarketMessages } from '../landing-content';
import { demoAlternates, marketDemoPath, productName, type MarketLocale } from '../market-locales';
import { demoCopy } from './copy';
import { DemoPlanner } from './DemoPlanner';

export function demoMetadata(locale: MarketLocale): Metadata {
  const c = demoCopy[locale], url = 'https://tubeforge.co' + marketDemoPath(locale);
  const title = c.title + ' | ' + productName(locale);
  return { title: { absolute: title }, description: c.intro,
    alternates: { canonical: url, languages: demoAlternates },
    openGraph: { title, description: c.intro, url, siteName: productName(locale), type: 'website' },
  };
}

export async function DemoPage({ locale }: { locale: MarketLocale }) {
  const all = await publicMarketMessages(locale);
  const labels = Object.fromEntries(Object.entries(all).filter(([key]) => key === 'language' || key.startsWith('preview.')));
  return <DemoPlanner locale={locale} c={demoCopy[locale]} messages={labels}/>;
}
