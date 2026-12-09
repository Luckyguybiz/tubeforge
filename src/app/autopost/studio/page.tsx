import { cookies } from 'next/headers';
import { AGE_COOKIE, accountIsEligible, ageGateEnabled, isEligibleReceipt } from '@/lib/autopost/eligibility-server';
import { OnlineAccess } from '../access/OnlineAccess';
import { isStudioLanguage, productName } from '../market-locales';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/server/auth';
import { Studio } from './Studio';

export const dynamic = 'force-dynamic';
type StudioProps = { searchParams: Promise<{ view?: string | string[]; lang?: string | string[]; launchLang?: string | string[]; status?: string | string[]; reason?: string | string[] }> };
const studioLocale = (value?: string | string[]) => typeof value === 'string' && isStudioLanguage(value) ? value : undefined;

export async function generateMetadata({ searchParams }: StudioProps): Promise<Metadata> {
  const params = await searchParams;
  return { title: { absolute: productName(studioLocale(params.lang) ?? studioLocale(params.launchLang)) },
    robots: { index: false, follow: false } };
}

export default async function AutopostStudioPage({ searchParams }: StudioProps) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const language = studioLocale(params.lang);
  const launchLanguage = studioLocale(params.launchLang);
  if (!session?.user?.id) {
    const query = new URLSearchParams();
    if (params.view === 'channels') query.set('view', 'channels');
    if (params.view === 'plans') {
      query.set('view', 'plans');
      if (params.status === 'success' || params.status === 'cancelled') query.set('status', params.status);
    }
    const loginLanguage = language ?? launchLanguage;
    if (loginLanguage) query.set('lang', loginLanguage);
    if (params.view === 'channels' && params.status === 'error') {
      query.set('status', 'error');
      const reasons = ['cancelled', 'signed_out', 'expired', 'scope_missing', 'read_scope_missing', 'social_scope_missing', 'channel_taken', 'no_channel', 'social_no_channel', 'facebook_no_page', 'bluesky_other_account', 'plan_limit'];
      query.set('reason', typeof params.reason === 'string' && reasons.includes(params.reason) ? params.reason : 'provider_error');
    }
    const returnTo = '/autopost/studio' + (query.size ? '?' + query.toString() : '');
    redirect('/autopost/login?callbackUrl=' + encodeURIComponent(returnTo));
  }
  const receipt = (await cookies()).get(AGE_COOKIE)?.value;
  if (ageGateEnabled() && !isEligibleReceipt(receipt) && !(await accountIsEligible(session.user.id))) return <OnlineAccess locale={language ?? launchLanguage ?? 'en'} />;
  return <Studio initialLanguage={language} launchLanguage={launchLanguage} />;
}
