import { cookies } from 'next/headers';
import { AGE_COOKIE, accountIsEligible, isEligibleReceipt } from '@/lib/autopost/eligibility-server';
import { OnlineAccess } from '../access/OnlineAccess';
import { isStudioLanguage, productName } from '../market-locales';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { Studio } from './Studio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: productName(),
  robots: { index: false, follow: false },
};

export default async function AutopostStudioPage({ searchParams }: { searchParams: Promise<{ view?: string | string[]; lang?: string | string[]; launchLang?: string | string[] }> }) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const language = typeof params.lang === 'string' && isStudioLanguage(params.lang) ? params.lang : undefined;
  const launchLanguage = typeof params.launchLang === 'string' && isStudioLanguage(params.launchLang) ? params.launchLang : undefined;
  if (!session?.user?.id) {
    const query = new URLSearchParams();
    if (params.view === 'channels') query.set('view', 'channels');
    const loginLanguage = language ?? launchLanguage;
    if (loginLanguage) query.set('lang', loginLanguage);
    const returnTo = '/autopost/studio' + (query.size ? '?' + query.toString() : '');
    redirect('/autopost/login?callbackUrl=' + encodeURIComponent(returnTo));
  }
  const receipt = (await cookies()).get(AGE_COOKIE)?.value;
  if (!isEligibleReceipt(receipt) && !(await accountIsEligible(session.user.id))) return <OnlineAccess locale={language ?? launchLanguage ?? 'en'} />;
  return <Studio initialLanguage={language} launchLanguage={launchLanguage} />;
}
