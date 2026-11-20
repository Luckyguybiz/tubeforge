'use client';
import Link from 'next/link';
import { useLocaleStore } from '@/stores/useLocaleStore';
export default function Page() {
  const t=useLocaleStore(s=>s.t);
  return <main className="mx-auto max-w-2xl p-8"><p>{t('publishing.development')}</p><h1 className="my-4 text-3xl font-semibold">{t('nav.aiThumbnails')}</h1><p>{t('publishing.thumbDesc')}</p><Link className="mt-6 inline-block underline" href="/dashboard">{t('publishing.workspace')}</Link></main>;
}
