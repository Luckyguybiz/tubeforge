'use client';

import Image from 'next/image';
import { useEffect } from 'react';
import { ChevronDown, Languages } from 'lucide-react';
import { instagramDataController, marketLabels, marketLang, marketLocales, marketPath, productDescriptor, productDocumentPath, productName, type MarketLocale } from './market-locales';
import { InstallStudio } from './InstallStudio';
import { WeekPreview } from './WeekPreview';
import { useLocaleStore } from '@/stores/useLocaleStore';

import release from './android-build.json';
import { androidDownloadCopy, xiaomiStoreUrl } from './android-download-copy';
import { obtainiumImportUrl } from './android-updates';
import { rememberLanguage, savedLanguage } from './launch-language';

export function AutopostLanding({ page, androidDownload = false, restoreLanguage = false }: { page?: { locale: MarketLocale; messages: Record<string, string> }; androidDownload?: boolean; restoreLanguage?: boolean }) {
  const { locale: preferred, setLocale, t } = useLocaleStore();
  const locale = page?.locale ?? preferred;
  const supportedInPlatform = locale === 'en' || locale === 'ru' || locale === 'es' || locale === 'kk';
  useEffect(() => {
    if (!androidDownload) return;
    const showUpdates = () => {
      if (window.location.hash !== '#android-updates') return;
      const target = document.getElementById('android-updates');
      const details = target?.closest('details');
      if (target && details && !details.open) {
        details.open = true;
        target.scrollIntoView({ block: 'nearest' });
      }
    };
    showUpdates();
    window.addEventListener('hashchange', showUpdates);
    return () => window.removeEventListener('hashchange', showUpdates);
  }, [androidDownload, locale]);
  useEffect(() => {
    if (!page) return;
    if (restoreLanguage) {
      const saved = savedLanguage();
      if (saved && saved !== locale) {
        window.location.replace('/autopost/open?lang=' + saved + window.location.hash);
        return;
      }
    }
    const previous = document.documentElement.lang;
    document.documentElement.lang = marketLang(locale);
    if (!restoreLanguage && supportedInPlatform && locale !== 'en' && preferred !== locale) setLocale(locale);
    return () => { document.documentElement.lang = previous; };
  }, [page, locale, preferred, setLocale, supportedInPlatform, restoreLanguage]);
  const imageLocale = locale === 'ru' ? 'ru' : 'en';
  const android = androidDownloadCopy[locale];
  const tr = (key: string) => {
    if (!page && key === 'availability') return android.availability;
    if (!page && key === 'releaseAnswer') return [android.releaseAnswer, androidDownload && android.apkAnswer].filter(Boolean).join(' ');
    return page ? page.messages[key] : t(`autopost.${key}`);
  };
  const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A5BFF]';
  return (
    <main lang={marketLang(locale)} className="min-h-screen bg-[#F7F8FC] text-[#101323] selection:bg-[#DADFFF]">
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-6 md:px-12">
        <a href={marketPath(locale)} className={`flex items-center gap-3 font-semibold ${focus}`}>
          <Image src="/autopost/icon.png" alt="" width={42} height={42} className="rounded-xl" />
          <span>{productName(locale)}{locale !== "ru" && <span className="block text-xs font-medium text-[#56627a]">{productDescriptor[locale]}</span>}</span>
        </a>
        <nav aria-label={tr('navigation')} className="flex items-center gap-7 text-sm font-medium">
          <a href="#how" className={`hidden md:block ${focus}`}>{tr('how')}</a>
          <a href="#faq" className={`hidden md:block ${focus}`}>{tr('faq')}</a>
          <a href={locale === 'en' ? '/support' : '/support?lang=' + locale} className={`hidden md:block ${focus}`}>{tr('support')}</a>
          <details className="group relative">
            <summary aria-label={tr('language') + ': ' + marketLabels[locale]} className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-[#DADDE7] bg-white px-3 sm:px-4 [&::-webkit-details-marker]:hidden ${focus}`}>
              <Languages size={17} aria-hidden />{marketLabels[locale]}<ChevronDown size={15} aria-hidden />
            </summary>
            <nav aria-label={tr('language')} className="absolute right-0 z-20 mt-2 min-w-44 rounded-xl border border-[#dce2ea] bg-white p-1.5 shadow-lg">
              {marketLocales.map(code => <a key={code} href={'/autopost/language/' + code} hrefLang={marketLang(code)} lang={marketLang(code)}
                onClick={() => { rememberLanguage(code); if (code === 'en' || code === 'ru' || code === 'es' || code === 'kk') setLocale(code); }} aria-current={code === locale ? 'page' : undefined} className={`block rounded-lg px-3 py-2 hover:bg-[#eff3ff] aria-[current=page]:bg-[#edf2ff] ${focus}`}>{marketLabels[code]}</a>)}
            </nav>
          </details>
        </nav>
      </header>
      <section className="mx-auto grid max-w-7xl items-center gap-8 px-5 pb-12 pt-6 sm:px-8 md:gap-10 md:pb-20 md:pt-12 lg:grid-cols-[1fr_1.1fr] lg:px-12">
        <div className="relative z-10">
          <h1 className="max-w-xl !text-[clamp(2.75rem,5.4vw,4.65rem)] font-semibold leading-[0.98] tracking-[-0.045em]">{tr('hero')}</h1>
          <p className="mt-8 max-w-md text-lg leading-relaxed text-[#505669]">{tr('intro')}</p>
          <div id="download" className="mt-9 flex scroll-mt-20 flex-wrap items-center gap-3">
            <a href={locale === 'en' ? '/autopost/studio' : '/autopost/studio?lang=' + locale} className={`inline-flex min-h-12 items-center rounded-full bg-[#2A5BFF] px-6 py-3 font-semibold text-white transition-colors hover:bg-[#2047D1] ${focus}`}>{androidDownload ? android.browser : tr('webCta')}</a>
            <a href="https://apps.apple.com/app/apple-store/id6835879670?pt=127948612&ct=autopost_launch_website&mt=8" className={`inline-flex min-h-12 items-center rounded-full border border-[#DADDE7] bg-white px-6 py-3 font-semibold transition-colors hover:bg-[#EAE9FF] ${focus}`}>{tr('cta')}</a>
            <a href={xiaomiStoreUrl} className={`inline-flex min-h-12 items-center rounded-full border border-[#DADDE7] bg-white px-6 py-3 font-semibold transition-colors hover:bg-[#EAE9FF] ${focus}`}>{android.getApps}</a>
            {!androidDownload && <InstallStudio messages={page?.messages} />}
          </div>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-[#62697B]">
            <span>{tr('availability')}</span><a href={locale === 'en' ? '/autopost/android-test' : '/autopost/android-test?lang=' + locale} className={`rounded font-semibold text-[#214bbb] underline underline-offset-4 ${focus}`}>{androidDownload ? android.playTest : tr('androidTest.link')}</a>
          </p>
          {androidDownload && <div className="mt-1 flex flex-wrap items-start gap-x-4 text-sm text-[#505669]">
            <a href={'/downloads/autopost/' + release.fileName} download={release.fileName} className={`inline-flex min-h-11 items-center rounded font-semibold text-[#214bbb] underline underline-offset-4 ${focus}`}>{android.button}</a>
            <a href="https://apps.obtainium.imranr.dev/apps?q=Auto%20Post%20Scheduler" className={`inline-flex min-h-11 items-center rounded font-medium text-[#214bbb] underline underline-offset-4 ${focus}`}>{android.catalog}</a>
            <InstallStudio messages={page?.messages} />
            <details className="min-w-0 max-w-full">
              <summary className={`min-h-11 cursor-pointer content-center rounded font-medium ${focus}`}>{android.details}</summary>
              <p>Android {release.minimumAndroid}+ · v{release.version} ({release.versionCode}) · {new Intl.NumberFormat(marketLang(locale), { maximumFractionDigits: 1 }).format(release.bytes / 1e6)} {android.sizeUnit}</p>
              <dl className="mt-2 grid gap-1 text-xs">
                <dt>SHA-256</dt><dd className="break-all font-mono">{release.sha256}</dd>
                <dt>{android.signer} (SHA-256)</dt><dd className="break-all font-mono">{release.signerSha256}</dd>
              </dl>
              <div id="android-updates" className="mt-2 flex flex-wrap gap-x-4">
                <a href={obtainiumImportUrl} className={`inline-flex min-h-11 items-center rounded font-semibold text-[#214bbb] underline underline-offset-4 ${focus}`}>{android.updates}</a>
                <a href="https://obtainium.imranr.dev/" className={`inline-flex min-h-11 items-center rounded underline underline-offset-4 ${focus}`}>{android.installObtainium}</a>
              </div>
            </details>
          </div>}
        </div>
        <WeekPreview language={locale} messages={page?.messages} />
      </section>
      <section id="how" className="bg-white px-6 py-20 md:px-12">
        <div className="mx-auto max-w-6xl">
          <h2 className="max-w-2xl !text-4xl font-semibold leading-tight tracking-tight md:!text-6xl">{tr('workflow')}</h2>
          <div className="mt-14 grid gap-10 md:grid-cols-3">
            {['connect', 'plan', 'track'].map((key) => <article key={key} className="border-t-2 border-[#2A5BFF] pt-7"><h3 className="!text-2xl font-semibold tracking-tight">{tr(`${key}Title`)}</h3><p className="mt-4 max-w-sm leading-relaxed text-[#505669]">{tr(`${key}Body`)}</p></article>)}
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-12 px-6 py-20 md:grid-cols-2 md:items-center md:px-12">
        <div className="overflow-hidden rounded-[40px] bg-[#DFF3E7] px-12 pt-12">
          <Image src={`/autopost/schedule-${imageLocale}.png`} width={1320} height={2868} alt={tr('scheduleAlt')} className="mx-auto h-[460px] w-auto rounded-t-[32px] object-cover object-top shadow-xl" />
        </div>
        <div><h2 className="max-w-lg !text-4xl font-semibold tracking-tight md:!text-6xl">{tr('control')}</h2><p className="mt-6 max-w-md text-lg leading-relaxed text-[#505669]">{tr('controlBody')}</p><p className="mt-6 max-w-md text-lg leading-relaxed text-[#505669]">{tr('privacyBody')}</p></div>
      </section>
      <section id="faq" className="bg-white px-6 py-20 md:px-12">
        <div className="mx-auto max-w-3xl"><h2 className="mb-10 !text-4xl font-semibold tracking-tight">{tr('faq')}</h2>
          {['platform', 'release', 'access'].map((key) => <details key={key} className="border-b border-[#E3E5EC] py-6"><summary className={`cursor-pointer text-lg font-semibold ${focus}`}>{tr(`${key}Question`)}</summary><p className="mt-4 leading-relaxed text-[#505669]">{tr(`${key}Answer`)}</p></details>)}
        </div>
      </section>
      <footer className="mx-auto max-w-7xl px-6 py-12 md:px-12">
        <div className="flex flex-wrap justify-between gap-6"><p className="font-semibold">{productName(locale)}</p><nav className="flex flex-wrap gap-6 text-sm" aria-label={tr('documents')}>
          <a className={focus} href={productDocumentPath(locale, 'privacy')}>{tr('privacy')}</a><a className={focus} href={productDocumentPath(locale, 'terms')}>{tr('terms')}</a><a className={focus} href={locale === 'en' ? '/support' : '/support?lang=' + locale}>{tr('support')}</a><a className={focus} href={productDocumentPath(locale, 'delete-account')}>{tr('delete')}</a>
        </nav></div>
        <p className="mt-4 max-w-3xl text-sm text-[#526078]">{instagramDataController[locale]}</p>
        <p className="mt-7 max-w-3xl text-xs leading-relaxed text-[#62697B]">{tr('youtube')} <a href="https://www.youtube.com/t/terms" className="underline">{page ? tr('youtubeTerms') : 'YouTube Terms of Service'}</a> · <a href="https://policies.google.com/privacy" className="underline">{page ? tr('googlePrivacy') : 'Google Privacy Policy'}</a></p>
      </footer>
    </main>
  );
}
