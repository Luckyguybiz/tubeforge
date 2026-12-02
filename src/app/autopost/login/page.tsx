import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { AGE_COOKIE, ageGateEnabled, isEligibleReceipt } from '@/lib/autopost/eligibility-server';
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

export default async function AutopostLoginPage() {
  // Without the age gate the login form goes straight to email and Apple; a new address gets an account there.
  const confirmed = !ageGateEnabled() || isEligibleReceipt((await cookies()).get(AGE_COOKIE)?.value);
  return <LoginScreen autopost initialAgePassed={confirmed} />;
}
