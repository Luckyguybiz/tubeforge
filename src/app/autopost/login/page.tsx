import type { Metadata } from 'next';
import LoginScreen from '@/components/auth/LoginScreen';
import { isMarketLocale, productName } from '../market-locales';

type Props = { searchParams: Promise<{ callbackUrl?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { callbackUrl } = await searchParams;
  const query = typeof callbackUrl === 'string' ? callbackUrl.split('?')[1] : '';
  const lang = new URLSearchParams(query).get('lang');
  return {
    title: { absolute: productName(lang && isMarketLocale(lang) ? lang : 'en') },
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default function AutopostLoginPage() {
  return <LoginScreen autopost />;
}
