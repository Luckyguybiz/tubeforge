'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useLocaleStore, type Locale } from '@/stores/useLocaleStore';
import { independenceNote, marketDemoPath, marketPath, productDocumentPath } from '@/app/autopost/market-locales';

/** Where people remove TubeForge's access to their Google Account; the same page the privacy policies link. */
export const googleAccessUrl = 'https://myaccount.google.com/permissions';
export const googleUserDataPolicyUrl = 'https://developers.google.com/terms/api-services-user-data-policy#limited-use';

/**
 * The home page Google Cloud lists as the TubeForge app home page. It names the app the way the consent screen does,
 * says what it does with YouTube, which Google data it reads and why, and links the policies. The English text is in
 * the server HTML: the locale store starts in English and switches only after hydration.
 */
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
        <p className="tf-product-name">{t('publishing.publisher')}</p>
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
    <section className="tf-home-data" id="google-data" aria-labelledby="google-data-title">
      <h2 id="google-data-title">{t('publishing.googleTitle')}</h2>
      <p>{t('publishing.googleLead')}</p>
      <ul>
        <li>{t('publishing.googleChannel')}</li>
        <li>{t('publishing.googleUpload')}</li>
        <li>{t('publishing.googleStats')}</li>
      </ul>
      <p>{t('publishing.googleWorkspace')}</p>
      <p>{t('publishing.googleLimits')}</p>
      <p>{t('publishing.googleRevoke')}</p>
      <ul className="tf-home-links">
        <li><a href={googleAccessUrl} target="_blank" rel="noopener noreferrer">{t('publishing.googleAccessLink')} ↗</a></li>
        <li><Link href="/privacy">{t('publishing.privacyTubeforge')}</Link></li>
        <li><Link href={productDocumentPath(locale, 'privacy')}>{t('publishing.privacyAutopost')}</Link></li>
        <li><Link href="/terms">{t('publishing.termsLink')}</Link></li>
        <li><a href={googleUserDataPolicyUrl} target="_blank" rel="noopener noreferrer">{t('publishing.userDataPolicy')} ↗</a></li>
      </ul>
    </section>
    <section className="tf-home-tools" id="tools"><h2>{t('publishing.tools')}</h2>
      <Link href="/free-tools/character-counter"><div><h3>{t('publishing.counter')}</h3><p>{t('publishing.counterDesc')}</p></div><span aria-hidden="true">↗</span></Link>
      <Link href="/free-tools/shorts-dimensions"><div><h3>{t('publishing.frame')}</h3><p>{t('publishing.frameDesc')}</p></div><span aria-hidden="true">↗</span></Link>
      <div className="tf-roadmap"><div><h3>{t('nav.aiThumbnails')}</h3><p>{t('publishing.thumbDesc')}</p></div><small>{t('publishing.development')}</small></div>
    </section>
    <footer><b>{t('publishing.publisher')}</b><Link href="/privacy">{t('publishing.privacy')}</Link><Link href="/terms">{t('publishing.terms')}</Link>
      <p className="tf-home-note">{independenceNote[locale]}</p></footer>
  </main>;
}
