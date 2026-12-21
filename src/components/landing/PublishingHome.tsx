'use client';

import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, ArrowUpRight, Check } from 'lucide-react';
import { useLocaleStore, type Locale } from '@/stores/useLocaleStore';
import { independenceNote, marketDemoPath, marketPath, productDocumentPath } from '@/app/autopost/market-locales';
import { appStoreUrl, googlePlayUrl } from '@/app/autopost/store-links';
import { PhoneShowcase, type ShowcaseCard } from '@/app/autopost/PhoneShowcase';
import { AppStoreBadge, GooglePlayBadge } from '@/app/autopost/StoreBadges';

/** Where people remove TubeForge's access to their Google Account; the same page the privacy policies link. */
export const googleAccessUrl = 'https://myaccount.google.com/permissions';
export const googleUserDataPolicyUrl = 'https://developers.google.com/terms/api-services-user-data-policy#limited-use';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A5BFF]';
const link = `rounded font-semibold text-[#2A5BFF] underline-offset-4 hover:underline ${focus}`;
const wrap = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8';

/**
 * The home page Google Cloud lists as the TubeForge app home page. It names the app the way the consent screen does,
 * says what it does with YouTube, which Google data it reads and why, and links the policies. The English text is in
 * the server HTML: the locale store starts in English and switches only after hydration.
 */
export function PublishingHome() {
  const { locale, setLocale, t } = useLocaleStore();
  const published = t('publishing.cardPublished');
  const queued = t('publishing.cardQueued');
  // Networks that work today for everyone; the post queued for 18:00 goes out while the page is open.
  const cards: ShowcaseCard[] = [
    { network: 'youtube', name: 'YouTube', status: 'published', text: published + ' · 10:00' },
    { network: 'x', name: 'X', status: 'queued', text: queued + ' · 18:00', then: published + ' · 18:00' },
    { network: 'bluesky', name: 'Bluesky', status: 'published', text: published + ' · 10:00' },
    { network: 'mastodon', name: 'Mastodon', status: 'queued', text: queued + ' · 19:30' },
    { network: 'telegram', name: 'Telegram', status: 'queued', text: queued + ' · 21:00' },
  ];
  return <main className="tf-publishing min-h-screen overflow-x-clip bg-white text-[#0B0D12] antialiased">
    <header className="sticky top-0 z-30 border-b border-[#EEF0F3] bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/75">
      <div className={`${wrap} flex h-16 items-center justify-between gap-3`}>
        <Link className={`flex min-w-0 items-center gap-2.5 rounded-lg text-[15px] font-semibold ${focus}`} href="/">
          <Image src="/autopost/app-192.png" width={32} height={32} alt="" className="rounded-[9px]"/><span className="truncate">{t('publishing.name')}</span>
        </Link>
        <nav className="flex items-center gap-1.5">
          <Link className="hidden px-3 py-3 text-sm font-medium hover:underline lg:inline-flex" href="/free-tools">{t('academy.tools')}</Link>
          <a className="hidden px-3 py-3 text-sm font-medium hover:underline lg:inline-flex" href="https://academy.tubeforge.co/">{t('academy.name')}</a>
          <select aria-label={t('publishing.language')} value={locale} onChange={e=>setLocale(e.target.value as Locale)}
            className={`min-h-11 cursor-pointer rounded-full bg-transparent px-2 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] ${focus}`}>
            <option value="en">EN</option><option value="ru">RU</option><option value="es">ES</option><option value="kk">ҚАЗ</option>
          </select>
          <Link href="/dashboard" className={`hidden min-h-11 items-center gap-1 rounded-full px-4 text-sm font-semibold ring-1 ring-inset ring-[#DCDFE6] hover:bg-[#F1F2F5] sm:inline-flex ${focus}`}>{t('publishing.workspace')}<ArrowUpRight size={15} aria-hidden/></Link>
          <Link href={marketPath(locale) + '#download'} className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full bg-[#0B0D12] px-4 text-sm font-semibold text-white hover:bg-[#262A33] ${focus}`}>{t('publishing.download')}</Link>
        </nav>
      </div>
      <nav className="flex items-center justify-center gap-6 border-t border-[#EEF0F3] text-sm font-medium lg:hidden">
        <Link className="py-3" href="/free-tools">{t('academy.tools')}</Link><a className="py-3" href="https://academy.tubeforge.co/">{t('academy.name')}</a>
      </nav>
    </header>

    <section className="pb-6 pt-12 md:pt-16 lg:pt-14" id="features">
      {/* Phone screens: text over the phone. Wide screens: text on the left and the phone beside it, both in the first view. */}
      <div className={`${wrap} lg:grid lg:grid-cols-2 lg:items-center lg:gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]`}>
        <div className="text-center lg:text-left">
          <p className="tf-product-name inline-flex items-center rounded-full bg-[#F4F5F8] px-3.5 py-1.5 text-[13px] font-medium text-[#3D4352]">{t('publishing.publisher')}</p>
          <h1 className="mx-auto mt-6 max-w-[17ch] !text-[2.375rem] font-semibold leading-[1.04] tracking-[-0.04em] text-balance sm:!text-[3.5rem] lg:mx-0 lg:max-w-none lg:!text-[3.25rem] xl:!text-[4rem]">{t('publishing.headline')}</h1>
          <p className="mx-auto mt-5 max-w-[38rem] text-[17px] leading-relaxed text-[#4A5161] md:text-xl md:leading-relaxed lg:mx-0 lg:max-w-[30rem]">{t('publishing.description')}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
            <AppStoreBadge href={appStoreUrl} copy={{ top: t('publishing.appStoreTop'), bottom: 'App Store', label: t('publishing.appStoreLabel') }}/>
            <GooglePlayBadge href={googlePlayUrl} copy={{ top: t('publishing.playTop'), bottom: 'Google Play', label: t('publishing.playLabel') }}/>
          </div>
          <p className="mt-5 text-sm text-[#5F6675]">{t('publishing.platforms')}</p>
          <p className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 lg:justify-start">
            <Link className={`inline-flex min-h-11 items-center gap-1 ${link}`} href="/autopost/studio">{t('publishing.scheduler')}<ArrowUpRight size={16} aria-hidden/></Link>
            <Link className={`inline-flex min-h-11 items-center ${link}`} href={marketDemoPath(locale)}>{t('publishing.demo')}</Link>
          </p>
        </div>
        <div className="mt-12 md:mt-14 lg:mt-0">
          <PhoneShowcase screen={locale==='ru'||locale==='kk'?'/autopost/schedule-ru.png':'/autopost/schedule-en.png'} alt={t('publishing.scheduleImage')} cards={cards}/>
        </div>
      </div>
      <div className={wrap}>
        <Link href={marketPath(locale)} className={`group mt-12 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-[#EEF0F3] pt-8 text-center text-[15px] text-[#3D4352] md:mt-16 ${focus}`}>
          {t('publishing.more')}<span className="inline-flex items-center gap-1 font-semibold text-[#2A5BFF] group-hover:underline">{t('publishing.moreLink')}<ArrowRight size={16} aria-hidden/></span>
        </Link>
      </div>
    </section>

    <section className="py-16 md:py-24" id="google-data" aria-labelledby="google-data-title">
      <div className={wrap}>
        <div className="mx-auto max-w-[52rem] rounded-[28px] bg-[#F5F6F8] px-6 py-10 sm:px-10 md:px-14 md:py-14">
          <h2 id="google-data-title" className="!text-[1.75rem] font-semibold leading-tight tracking-[-0.025em] md:!text-[2.25rem]">{t('publishing.googleTitle')}</h2>
          <p className="mt-4 text-[16px] leading-relaxed text-[#3D4352]">{t('publishing.googleLead')}</p>
          <ul className="mt-5 space-y-3">
            {(['publishing.googleChannel', 'publishing.googleUpload', 'publishing.googleStats'] as const).map(key => <li key={key} className="flex gap-3 rounded-2xl bg-white px-4 py-3.5 text-[15px] leading-relaxed text-[#3D4352]">
              <Check size={18} aria-hidden className="mt-[3px] shrink-0 text-[#16A34A]"/><span>{t(key)}</span>
            </li>)}
          </ul>
          <div className="mt-6 space-y-3 text-[15px] leading-relaxed text-[#4A5161]">
            <p>{t('publishing.googleWorkspace')}</p>
            <p>{t('publishing.googleLimits')}</p>
            <p>{t('publishing.googleRevoke')}</p>
          </div>
          <ul className="tf-home-links mt-7 flex flex-wrap gap-2">
            {[
              { href: googleAccessUrl, text: t('publishing.googleAccessLink'), external: true },
              { href: '/privacy', text: t('publishing.privacyTubeforge') },
              { href: productDocumentPath(locale, 'privacy'), text: t('publishing.privacyAutopost') },
              { href: '/terms', text: t('publishing.termsLink') },
              { href: googleUserDataPolicyUrl, text: t('publishing.userDataPolicy'), external: true },
            ].map(item => <li key={item.href}>
              {item.external
                ? <a href={item.href} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-10 items-center gap-1 rounded-xl bg-white px-4 py-2 text-sm font-medium text-[#0B0D12] ring-1 ring-inset ring-[#E4E6EB] hover:bg-[#FAFAFB] ${focus}`}>{item.text}<ArrowUpRight size={14} aria-hidden/></a>
                : <Link href={item.href} className={`inline-flex min-h-10 items-center rounded-xl bg-white px-4 py-2 text-sm font-medium text-[#0B0D12] ring-1 ring-inset ring-[#E4E6EB] hover:bg-[#FAFAFB] ${focus}`}>{item.text}</Link>}
            </li>)}
          </ul>
        </div>
      </div>
    </section>

    <section className="pb-20 md:pb-28" id="tools" aria-labelledby="tools-title">
      <div className={wrap}>
        <div className="mx-auto max-w-[52rem]">
          <h2 id="tools-title" className="!text-[1.375rem] font-semibold tracking-[-0.02em]">{t('publishing.tools')}</h2>
          <div className="mt-4 divide-y divide-[#EEF0F3] border-y border-[#EEF0F3]">
            <Link href="/free-tools/character-counter" className={`flex min-h-[76px] items-center justify-between gap-4 py-4 hover:bg-[#FAFAFB] ${focus}`}><div><h3 className="!text-[16px] font-semibold">{t('publishing.counter')}</h3><p className="mt-0.5 text-sm text-[#5F6675]">{t('publishing.counterDesc')}</p></div><ArrowUpRight size={18} aria-hidden className="shrink-0 text-[#5F6675]"/></Link>
            <Link href="/free-tools/shorts-dimensions" className={`flex min-h-[76px] items-center justify-between gap-4 py-4 hover:bg-[#FAFAFB] ${focus}`}><div><h3 className="!text-[16px] font-semibold">{t('publishing.frame')}</h3><p className="mt-0.5 text-sm text-[#5F6675]">{t('publishing.frameDesc')}</p></div><ArrowUpRight size={18} aria-hidden className="shrink-0 text-[#5F6675]"/></Link>
            <div className="flex min-h-[76px] items-center justify-between gap-4 py-4"><div><h3 className="!text-[16px] font-semibold">{t('nav.aiThumbnails')}</h3><p className="mt-0.5 text-sm text-[#5F6675]">{t('publishing.thumbDesc')}</p></div><small className="shrink-0 rounded-full bg-[#FFF4E5] px-2.5 py-1 text-xs font-medium text-[#92400E]">{t('publishing.development')}</small></div>
          </div>
        </div>
      </div>
    </section>

    <footer className="border-t border-[#EEF0F3]">
      <div className={`${wrap} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-10 text-sm`}>
        <b className="font-semibold">{t('publishing.publisher')}</b>
        <span className="flex gap-6 text-[#3D4352]"><Link className={`rounded hover:underline ${focus}`} href="/privacy">{t('publishing.privacy')}</Link><Link className={`rounded hover:underline ${focus}`} href="/terms">{t('publishing.terms')}</Link></span>
        <p className="tf-home-note basis-full text-xs leading-relaxed text-[#5F6675]">{independenceNote[locale]}</p>
      </div>
    </footer>
  </main>;
}
