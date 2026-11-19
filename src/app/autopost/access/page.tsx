import type { Metadata } from 'next';
import { OnlineAccess } from './OnlineAccess';
import { isMarketLocale, productName } from '../market-locales';

export const metadata: Metadata = { title: productName(), robots: { index:false,follow:false }, referrer:'no-referrer' };
export default async function ConfirmOnlineAccess({ searchParams }: { searchParams: Promise<{ ticket?: string; lang?: string }> }) {
  const params = await searchParams;
  return <OnlineAccess locale={typeof params.lang === 'string' && isMarketLocale(params.lang) ? params.lang : 'en'} ticket={params.ticket} />;
}
