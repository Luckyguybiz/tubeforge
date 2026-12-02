import { cookies } from 'next/headers';
import { AGE_COOKIE, accountIsEligible, ageGateEnabled, isEligibleReceipt } from '@/lib/autopost/eligibility-server';
import { OnlineAccess } from '../access/OnlineAccess';
import { cache } from 'react';
import type { Metadata } from 'next';
import { isMarketLocale, marketLang, marketLocales, productName, type MarketLocale } from '../market-locales';
import { extraMarketCopy } from '../market-copy/extra';
import { auth } from '@/server/auth';
import { readAndroidTestRequest } from '@/lib/autopost/android-test';
import { AndroidTestRequest } from './AndroidTestRequest';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ lang?: string | string[] }> };
const pagePath = '/autopost/android-test';
function language(value?: string | string[]): MarketLocale | null {
  return typeof value === 'string' && isMarketLocale(value) ? value : null;
}
const loaders = {
  en: () => import('@/locales/en.json'), ru: () => import('@/locales/ru.json'),
  es: () => import('@/locales/es.json'), kk: () => import('@/locales/kk.json'),
};
const invitationCopy = cache(async (locale: MarketLocale) => {
  if (locale === 'fr' || locale === 'pt-br' || locale === 'de') {
    const labels = extraMarketCopy(locale)!;
    return Object.fromEntries(Object.entries(labels)
      .filter(([key]) => key.startsWith('androidTest.') || ['language','support','privacy'].includes(key))
      .map(([key,value]) => ['autopost.' + key, value]));
  }
  const { default: labels } = await loaders[locale]();
  const keys = ['autopost.language', 'autopost.support', 'autopost.privacy'];
  return Object.fromEntries(Object.entries(labels).filter(([key]) => key.startsWith('autopost.androidTest.') || keys.includes(key)));
});

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const selected = language((await searchParams).lang);
  const labels = await invitationCopy(selected ?? 'en');
  const title = labels['autopost.androidTest.title'] + ' | ' + productName(selected ?? 'en');
  const description = labels['autopost.androidTest.intro'];
  const canonical = pagePath + (selected ? '?lang=' + selected : '');
  return {
    title, description,
    alternates: { canonical, languages: { ...Object.fromEntries(marketLocales.map(code => [marketLang(code), pagePath + '?lang=' + code])), 'x-default': pagePath } },
    openGraph: { title, description, url: canonical, images: [{ url: '/autopost/share/' + (selected ?? 'en') + '.jpg', width: 1200, height: 630, alt: productName(selected ?? 'en') }] },
    twitter: { card: 'summary_large_image', title, description, images: ['/autopost/share/' + (selected ?? 'en') + '.jpg'] },
  };
}

export default async function AndroidTestPage({ searchParams }: Props) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const selected = language(params.lang);
  const initial = selected ? { locale: selected, labels: await invitationCopy(selected) } : undefined;
  if (!session?.user?.id) return <AndroidTestRequest account={null} initial={initial} />;
  if (ageGateEnabled() && !isEligibleReceipt((await cookies()).get(AGE_COOKIE)?.value) && !(await accountIsEligible(session.user.id))) {
    return <OnlineAccess locale={selected ?? 'en'} />;
  }
  const account = await readAndroidTestRequest(session.user.id).catch(() => undefined);
  const loadError = account === undefined ? 'failure' : account === null ? 'noEmail' : undefined;
  return <AndroidTestRequest key={account?.tag} account={account ?? null} loadError={loadError} initial={initial} />;
}
