import type { Metadata } from 'next';
import { isMarketLocale } from '@/app/autopost/market-locales';
import { publicMarketMessages } from '@/app/autopost/landing-content';
import { SupportDesk } from './SupportDesk';

export const metadata: Metadata = {
  title: 'TubeForge Support',
  description: 'Get help signing in, connecting a YouTube channel or scheduling an upload.',
  alternates: { canonical: '/support', languages: {} },
};

export default async function AutopostSupportPage({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const { lang } = await searchParams;
  const initialLocale = typeof lang === 'string' && isMarketLocale(lang) ? lang : undefined;
  const initialLabels = initialLocale ? Object.fromEntries(Object.entries(await publicMarketMessages(initialLocale))
    .filter(([key]) => key.startsWith('help.') || ['support', 'privacy', 'terms', 'delete', 'language'].includes(key))) : undefined;
  return <SupportDesk initialLocale={initialLocale} initialLabels={initialLabels} />;
}
