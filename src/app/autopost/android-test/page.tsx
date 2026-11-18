import { cache } from 'react';
import type { Metadata } from 'next';
import type { Locale } from '@/stores/useLocaleStore';
import { auth } from '@/server/auth';
import { readAndroidTestRequest } from '@/lib/autopost/android-test';
import { AndroidTestRequest } from './AndroidTestRequest';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ lang?: string | string[] }> };
const pagePath = '/autopost/android-test';
function language(value?: string | string[]): Locale | null {
  return value === 'ru' || value === 'en' || value === 'kk' || value === 'es' ? value : null;
}
const loaders = {
  en: () => import('@/locales/en.json'), ru: () => import('@/locales/ru.json'),
  es: () => import('@/locales/es.json'), kk: () => import('@/locales/kk.json'),
};
const invitationCopy = cache(async (locale: Locale) => {
  const { default: labels } = await loaders[locale]();
  const keys = ['autopost.language', 'autopost.support', 'autopost.privacy'];
  return Object.fromEntries(Object.entries(labels).filter(([key]) => key.startsWith('autopost.androidTest.') || keys.includes(key)));
});

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const selected = language((await searchParams).lang);
  const labels = await invitationCopy(selected ?? 'en');
  const title = labels['autopost.androidTest.title'] + ' · Auto Post Scheduler';
  const description = labels['autopost.androidTest.intro'];
  const canonical = pagePath + (selected ? '?lang=' + selected : '');
  return {
    title, description,
    alternates: { canonical, languages: { en: pagePath + '?lang=en', ru: pagePath + '?lang=ru', kk: pagePath + '?lang=kk', es: pagePath + '?lang=es', 'x-default': pagePath } },
    openGraph: { title, description, url: canonical, images: [{ url: '/autopost/og.png', width: 1200, height: 630, alt: 'Auto Post Scheduler' }] },
    twitter: { card: 'summary_large_image', title, description, images: ['/autopost/og.png'] },
  };
}

export default async function AndroidTestPage({ searchParams }: Props) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const selected = language(params.lang);
  const initial = selected ? { locale: selected, labels: await invitationCopy(selected) } : undefined;
  if (!session?.user?.id) return <AndroidTestRequest account={null} initial={initial} />;
  const account = await readAndroidTestRequest(session.user.id).catch(() => undefined);
  const loadError = account === undefined ? 'failure' : account === null ? 'noEmail' : undefined;
  return <AndroidTestRequest key={account?.tag} account={account ?? null} loadError={loadError} initial={initial} />;
}
