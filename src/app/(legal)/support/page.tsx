import type { Metadata } from 'next';
import { isMarketLocale, productName } from '@/app/autopost/market-locales';
import { publicMarketMessages } from '@/app/autopost/landing-content';
import { SupportDesk } from './SupportDesk';

type SupportProps = { searchParams: Promise<{ lang?: string | string[]; topic?: string | string[] }> };

export async function generateMetadata({ searchParams }: SupportProps): Promise<Metadata> {
  const { lang } = await searchParams;
  const locale = typeof lang === 'string' && isMarketLocale(lang) ? lang : 'en';
  const labels = await publicMarketMessages(locale);
  return { title: { absolute: labels['help.title'] + ' | ' + productName(locale) }, description: labels['help.intro'],
    alternates: { canonical: '/support', languages: {} } };
}

export default async function AutopostSupportPage({ searchParams }: SupportProps) {
  const { lang, topic } = await searchParams;
  const initialLocale = typeof lang === 'string' && isMarketLocale(lang) ? lang : undefined;
  const initialLabels = initialLocale ? Object.fromEntries(Object.entries(await publicMarketMessages(initialLocale))
    .filter(([key]) => key.startsWith('help.') || ['support', 'privacy', 'terms', 'delete', 'requestDeletion', 'language', 'documents'].includes(key))) : undefined;
  return <SupportDesk initialLocale={initialLocale} initialLabels={initialLabels} initialTopic={topic === 'delete-account' ? topic : undefined} />;
}
