'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useLocaleStore, type Locale } from '@/stores/useLocaleStore';
import { marketDemoPath, marketPath } from '@/app/autopost/market-locales';

export function PublishingHome() {
  const { locale, setLocale, t } = useLocaleStore();
  return <main className="tf-publishing">
    <header><Link className="tf-wordmark tf-product-wordmark" href="/"><Image src="/autopost/app-192.png" width={30} height={30} alt=""/>{t('publishing.name')}</Link><nav>
      <select aria-label={t('publishing.language')} value={locale} onChange={e=>setLocale(e.target.value as Locale)}>
        <option value="en">EN</option><option value="ru">RU</option><option value="es">ES</option><option value="kk">ҚАЗ</option>
      </select><Link href="/dashboard">{t('publishing.workspace')} ↗</Link>
    </nav></header>
    <section className="tf-cover" id="features">
      <div className="tf-cover-copy">
        <h1>{t('publishing.headline')}</h1><p className="tf-intro">{t('publishing.description')}</p>
        <div className="tf-home-actions"><Link className="tf-primary" href="/autopost/studio">{t('publishing.scheduler')} ↗</Link>
        <Link href={marketPath(locale) + '#download'}>{t('publishing.download')}</Link>
        <Link href={marketDemoPath(locale)}>{t('publishing.demo')}</Link></div>
      </div>
      <figure className="tf-cover-art">
        <Image src="/autopost/previews/travel-1.jpg" alt="" width={720} height={960} priority className="tf-cover-photo"/>
        <Image src={locale==='ru'?'/autopost/schedule-ru.png':'/autopost/schedule-en.png'} alt={t('publishing.scheduleImage')} width={1206} height={2622} className="tf-schedule-image" priority/>
      </figure>
    </section>
    <section className="tf-home-tools" id="tools"><h2>{t('publishing.tools')}</h2>
      <Link href="/free-tools/character-counter"><div><h3>{t('publishing.counter')}</h3><p>{t('publishing.counterDesc')}</p></div><span aria-hidden="true">↗</span></Link>
      <Link href="/free-tools/shorts-dimensions"><div><h3>{t('publishing.frame')}</h3><p>{t('publishing.frameDesc')}</p></div><span aria-hidden="true">↗</span></Link>
      <div className="tf-roadmap"><div><h3>{t('nav.aiThumbnails')}</h3><p>{t('publishing.thumbDesc')}</p></div><small>{t('publishing.development')}</small></div>
    </section>
    <footer><b>{t('publishing.publisher')}</b><Link href="/privacy">{t('publishing.privacy')}</Link><Link href="/terms">{t('publishing.terms')}</Link></footer>
  </main>;
}
