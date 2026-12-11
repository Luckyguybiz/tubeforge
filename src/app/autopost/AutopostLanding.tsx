import Image from 'next/image';
import { ArrowRight, ChevronDown } from 'lucide-react';
import type { CSSProperties } from 'react';
import release from './android-build.json';
import { androidDownloadCopy, googlePlayUrl, xiaomiStoreUrl } from './android-download-copy';
import { obtainiumImportUrl } from './android-updates';
import { AppQr } from './AppQr';
import { InstallStudio } from './InstallStudio';
import { LandingEffects, LanguageMenu, PricingPlans } from './LandingClient';
import { appStoreUrl, fill, landingModel, type LandingModel, type MockRow } from './landing-model';
import { companyOperator, independenceNote, instagramDataController, marketLang, marketPath, productDocumentPath, productName, type MarketLocale } from './market-locales';
import { NetworkMark, nameOnlyNetworks as nameOnly } from './NetworkMark';
import type { LandingNetwork } from './landing-networks';
import { helpCopy, helpPath } from './help-copy';
import { PhoneShowcase, type ShowcaseCard } from './PhoneShowcase';
import { changelogPath, statusCopy, statusPath } from './status-copy';
import { isStudioLanguage } from './market-locales';
import { AppStoreBadge, GooglePlayBadge } from './StoreBadges';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A5BFF]';
const link = `rounded font-semibold text-[#2A5BFF] underline-offset-4 hover:underline ${focus}`;
const section = 'mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8';
const h2 = '!text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-balance md:!text-[3rem]';
const fontStack: CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' };
/** Where the QR code leads: the App Store on an iPhone, Google Play on Android. */
const installUrl = 'https://tubeforge.co/autopost/get';

/** The network logo, or nothing for a name-only network (an empty box of the same size where rows line up). */
function Mark({ network, size, keepSpace = false }: { network: LandingNetwork; size: number; keepSpace?: boolean }) {
  if (!nameOnly.has(network)) return <NetworkMark network={network} size={size} />;
  return keepSpace ? <span aria-hidden className="shrink-0" style={{ width: size, height: size }} /> : null;
}

function StatusDot({ tone }: { tone: 'published' | 'queued' | 'fix' }) {
  const color = tone === 'published' ? 'bg-[#16A34A]' : tone === 'fix' ? 'bg-[#D97706]' : 'bg-[#9AA1AE]';
  return <span aria-hidden className={`inline-block size-2 shrink-0 rounded-full ${color}`} />;
}

/**
 * Publishing updates around the phone: a published post, then the post queued for 18:00 that goes out while you look.
 * Networks drawn with a logo come first, since a phone shows only the first two cards.
 */
function showcaseCards(model: LandingModel): ShowcaseCard[] {
  const { published, queued } = model.copy.mock;
  const flip = model.mock.find(row => row.status === 'queued');
  const rows = [...model.mock].sort((a, b) => Number(nameOnly.has(a.network)) - Number(nameOnly.has(b.network)));
  const first = rows.find(row => row.status === 'published') ?? rows[0];
  const ordered = [first, flip, ...rows.filter(row => row !== first && row !== flip)].filter((row): row is MockRow => Boolean(row));
  return ordered.map(row => ({ network: row.network, name: row.name, text: row.text, status: row.status,
    then: row === flip && row.text.startsWith(queued) ? published + row.text.slice(queued.length) : undefined }));
}

function weekdays(locale: MarketLocale) {
  const format = new Intl.DateTimeFormat(marketLang(locale), { weekday: 'short', timeZone: 'UTC' });
  // 30 November 2026 is a Monday.
  return Array.from({ length: 7 }, (_, day) => format.format(Date.UTC(2026, 10, 30 + day)));
}

function FeatureArt({ id, model, locale }: { id: LandingModel['features'][number]['id']; model: LandingModel; locale: MarketLocale }) {
  const demo = model.copy.features.demo;
  const marks = model.mock.slice(0, 3);
  if (id === 'slots') {
    const days = weekdays(locale);
    const rows = [{ time: '10:00', on: [0, 1, 2, 3, 4] }, { time: '18:00', on: [0, 2, 4, 5] }];
    return <div aria-hidden className="w-full">
      <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] gap-1.5 text-center text-xs text-[#5F6675]">
        <span />{days.map(day => <span key={day} className="truncate">{day}</span>)}
        {rows.map((row, r) => <div key={row.time} className="contents">
          <span className="py-2.5 text-left text-[13px] font-semibold tabular-nums text-[#3D4352]">{row.time}</span>
          {days.map((day, d) => {
            // Monday and Tuesday are taken, the next video goes to Wednesday 10:00.
            const next = r === 0 && d === 2;
            const filled = row.on.includes(d) && d < 2;
            return <span key={day} className={`h-10 rounded-[10px] ${!row.on.includes(d) ? '' : next ? 'bg-white ring-2 ring-[#2A5BFF]' : filled ? 'bg-[#DCDFE6]' : 'bg-white'}`} />;
          })}
        </div>)}
      </div>
      <p className="mt-4 flex items-center gap-2 text-[13px] text-[#4A5161]"><span className="inline-block size-2.5 rounded-sm ring-2 ring-[#2A5BFF]" />{demo.nextSlot}</p>
    </div>;
  }
  if (id === 'batch') {
    const files = [['pancakes.mp4', 'Pancakes', 'kitchen-2'], ['city-walk.mp4', 'City walk', 'travel-1'], ['cat-nap.mp4', 'Cat nap', 'pets-0']];
    return <div aria-hidden className="w-full">
      <p className="mb-2.5 text-[13px] font-semibold text-[#5F6675] tabular-nums">{fill(demo.batchCount, { count: 3, limit: model.batchLimit })}</p>
      <ul className="space-y-2">{files.map(([file, title, image]) => <li key={file} className="flex items-center gap-3 rounded-2xl bg-white p-2.5">
        <Image src={'/autopost/previews/' + image + '.jpg'} alt="" width={28} height={50} className="h-[50px] w-7 rounded-lg object-cover" />
        <span className="min-w-0"><span className="block truncate text-[15px] font-semibold">{title}</span><span className="block truncate font-mono text-xs text-[#5F6675]">{file}</span></span>
      </li>)}</ul>
    </div>;
  }
  if (id === 'status') {
    return <ul aria-hidden className="w-full space-y-2">
      {marks.map((row, index) => {
        const tone = index === 0 ? 'published' : index === 1 ? 'queued' : 'fix';
        return <li key={row.network} className="rounded-2xl bg-white px-4 py-3">
          <span className="flex items-center gap-2.5 text-[15px]">
            <Mark network={row.network} size={20} keepSpace />
            <span className="font-semibold">{row.name}</span>
            <span className={`ml-auto flex items-center gap-1.5 text-sm ${tone === 'fix' ? 'font-semibold text-[#92400E]' : 'text-[#4A5161]'}`}>
              <StatusDot tone={tone} />{tone === 'published' ? demo.published : tone === 'queued' ? demo.queued : demo.needsFix}
            </span>
          </span>
          {tone === 'fix' && <span className="mt-1.5 block text-[13px] leading-snug text-[#4A5161]">{demo.fixReason}</span>}
        </li>;
      })}
    </ul>;
  }
  if (id === 'caption') {
    return <div aria-hidden className="w-full">
      <div className="flex flex-wrap gap-1.5 text-[13px] font-semibold">
        <span className="rounded-full bg-white px-3.5 py-2 text-[#4A5161]">{demo.captionAll}</span>
        <span className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 ring-2 ring-[#2A5BFF]"><NetworkMark network="x" size={13} />X</span>
        <span className="rounded-full bg-white px-3.5 py-2 text-[#4A5161]">LinkedIn</span>
      </div>
      <div className="mt-3 rounded-2xl bg-white p-4 text-[15px] leading-snug text-[#3D4352]">
        {demo.captionSample}
        <span className="mt-2.5 block text-right text-[13px] font-semibold text-[#92400E] tabular-nums">268 / 280</span>
      </div>
    </div>;
  }
  const rows = model.mock.slice(0, 2);
  return <div aria-hidden className="w-full">
    <div className="flex items-end justify-center gap-4">
    <div className="w-[62%] rounded-2xl bg-white p-3">
      <div className="mb-2.5 flex gap-1"><span className="size-2 rounded-full bg-[#DCDFE6]" /><span className="size-2 rounded-full bg-[#DCDFE6]" /><span className="size-2 rounded-full bg-[#DCDFE6]" /></div>
      <p className="mb-1.5 text-xs font-semibold text-[#5F6675]">{demo.web}</p>
      {rows.map(row => <p key={row.network} className="flex items-center gap-2 border-t border-[#EEF0F3] py-2 text-[13px]">{nameOnly.has(row.network) ? <span className="shrink-0 font-semibold">{row.name}</span> : <NetworkMark network={row.network} size={14} />}<span className="truncate">{row.text}</span></p>)}
    </div>
    <div className="w-[30%] rounded-[18px] bg-white p-2 pt-3.5">
      <p className="mb-1.5 text-center text-xs font-semibold text-[#5F6675]">{demo.phone}</p>
      {rows.map(row => <p key={row.network} className="flex min-h-[34px] items-center justify-center border-t border-[#EEF0F3] py-2">
        {nameOnly.has(row.network) ? <span className="truncate text-[11px] font-semibold text-[#3D4352]">{row.name}</span> : <NetworkMark network={row.network} size={16} />}
      </p>)}
    </div>
    </div>
    <p className="mt-4 text-center text-[13px] font-semibold text-[#5F6675]">{demo.sameQueue}</p>
  </div>;
}

export function AutopostLanding({ page, androidDownload = false, restoreLanguage = false }: {
  page: { locale: MarketLocale; messages: Record<string, string> };
  androidDownload?: boolean;
  restoreLanguage?: boolean;
}) {
  const { locale, messages } = page;
  const model = landingModel(locale);
  const c = model.copy;
  const android = androidDownloadCopy[locale];
  const support = locale === 'en' ? '/support' : '/support?lang=' + locale;
  const row = model.networks.live.slice(0, model.rowLimit);
  const more = model.networks.live.length - row.length;
  const megabytes = new Intl.NumberFormat(marketLang(locale), { maximumFractionDigits: 1 }).format(release.bytes / 1e6);
  // The Russian screenshot also serves Kazakh readers; every other language gets the English one.
  const screen = locale === 'ru' || locale === 'kk' ? '/autopost/schedule-ru.png' : '/autopost/schedule-en.png';
  const badges = <>
    <AppStoreBadge copy={c.appStore} href={appStoreUrl} />
    <GooglePlayBadge copy={c.googlePlay} href={googlePlayUrl} />
  </>;

  return (
    <main lang={marketLang(locale)} style={fontStack}
      className="min-h-screen overflow-x-clip bg-white text-[#0B0D12] antialiased selection:bg-[#DCE4FF] motion-reduce:[&_*]:!transition-none">
      <LandingEffects locale={locale} restoreLanguage={restoreLanguage} androidDownload={androidDownload} />

      <header className="sticky top-0 z-30 border-b border-[#EEF0F3] bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/75">
        <div className={`${section} flex h-16 items-center justify-between gap-3`}>
          <a href={marketPath(locale)} aria-label={productName(locale) + ', ' + c.nav.home} className={`flex min-w-0 items-center gap-2.5 rounded-lg font-semibold ${focus}`}>
            <Image src="/autopost/icon.png" alt="" width={32} height={32} className="rounded-[9px]" />
            <span className="truncate text-[15px]">{productName(locale)}</span>
          </a>
          <nav aria-label={c.nav.label} className="flex items-center gap-1">
            <a href="#networks" className={`hidden min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] lg:inline-flex ${focus}`}>{c.nav.networks}</a>
            <a href="#pricing" className={`hidden min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] lg:inline-flex ${focus}`}>{c.nav.pricing}</a>
            <a href="#faq" className={`hidden min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] lg:inline-flex ${focus}`}>{c.nav.faq}</a>
            <LanguageMenu locale={locale} label={c.nav.language} />
            <a href={model.studio} className={`hidden min-h-11 items-center rounded-full px-4 text-sm font-semibold text-[#0B0D12] ring-1 ring-inset ring-[#DCDFE6] hover:bg-[#F1F2F5] sm:inline-flex ${focus}`}>{c.nav.login}</a>
            <a href="#download" className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full bg-[#0B0D12] px-4 text-sm font-semibold text-white hover:bg-[#262A33] ${focus}`}>{c.nav.download}</a>
          </nav>
        </div>
      </header>

      <section aria-labelledby="hero-title" className="pb-6 pt-12 md:pt-16 lg:pt-14">
        {/* Phone screens: text over the phone. Wide screens: text on the left and the phone beside it, both in the first view. */}
        <div className={`${section} lg:grid lg:grid-cols-2 lg:items-center lg:gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]`}>
          <div className="text-center lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full bg-[#F4F5F8] py-1.5 pl-1.5 pr-3.5 text-[13px] font-medium text-[#3D4352]">
              <Image src="/autopost/app-192.png" alt="" width={22} height={22} className="rounded-[6px]" />{c.hero.platforms}
            </p>
            <h1 id="hero-title" className="mx-auto mt-6 max-w-[17ch] !text-[2.375rem] font-semibold leading-[1.04] tracking-[-0.04em] text-balance sm:!text-[3.5rem] lg:mx-0 lg:max-w-none lg:!text-[3.25rem] xl:!text-[4.25rem]">{c.hero.title}</h1>
            <p className="mx-auto mt-5 max-w-[36rem] text-[17px] leading-relaxed text-[#4A5161] md:text-xl md:leading-relaxed lg:mx-0 lg:max-w-[30rem]">{c.hero.subtitle}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">{badges}</div>
            <p className="mt-5 text-sm text-[#5F6675]">{c.hero.risk}</p>
            <p className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 lg:justify-start">
              <a href={model.studio} className={`inline-flex min-h-11 items-center gap-1.5 ${link}`}>{c.hero.web}<ArrowRight size={16} aria-hidden /></a>
              <a href={model.demo} className={`inline-flex min-h-11 items-center ${link}`}>{c.hero.demo}</a>
            </p>
          </div>
          <div className="mt-12 md:mt-14 lg:mt-0">
            <PhoneShowcase screen={screen} alt={c.hero.screen} cards={showcaseCards(model)} />
          </div>
        </div>
        <div className={section}>
          <div className="mt-12 flex flex-col items-center gap-4 border-t border-[#EEF0F3] pt-8 md:mt-16">
            <p className="text-sm text-[#5F6675]">{c.hero.worksWith}</p>
            <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              {row.map(item => <li key={item.id} className="flex items-center gap-2 text-[15px] font-medium text-[#3D4352]"><Mark network={item.id} size={20} />{item.name}</li>)}
              {more > 0 && <li><a href="#networks" className={`text-[15px] ${link}`}>{fill(c.hero.more, { count: more })}</a></li>}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="features-title" className={`${section} py-20 md:py-28`}>
        <h2 id="features-title" className={`${h2} mx-auto max-w-[20ch] text-center`}>{c.features.title}</h2>
        <ul className="mt-12 grid gap-4 md:mt-16 md:grid-cols-2 md:gap-5">
          {model.features.map(feature => {
            const wide = feature.id === 'devices';
            return <li key={feature.id} className={`flex flex-col overflow-hidden rounded-[28px] bg-[#F5F6F8] ${wide ? 'md:col-span-2 md:grid md:grid-cols-2 md:items-center' : ''}`}>
              <div className={`px-7 pt-8 md:px-10 md:pt-10 ${wide ? 'md:pb-10' : ''}`}>
                <h3 className="!text-[1.375rem] font-semibold tracking-[-0.02em] md:!text-2xl">{feature.title}</h3>
                <p className="mt-2.5 max-w-[30rem] text-[16px] leading-relaxed text-[#4A5161]">{feature.body}</p>
              </div>
              <div className="flex flex-1 items-center justify-center px-7 pb-9 pt-8 md:px-10 md:pb-10">
                <div className="w-full max-w-[420px]"><FeatureArt id={feature.id} model={model} locale={locale} /></div>
              </div>
            </li>;
          })}
        </ul>
      </section>

      <section id="networks" aria-labelledby="networks-title" className="scroll-mt-20 bg-[#F7F8FA] py-20 md:py-28">
        <div className={section}>
          <h2 id="networks-title" className={h2}>{model.networksHeading}</h2>
          <p className="mt-4 max-w-[38rem] text-[17px] leading-relaxed text-[#4A5161]">{c.networks.subtitle}</p>
          <ul className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {model.networks.live.map(item => <li key={item.id} className="flex min-h-16 items-center gap-3 rounded-2xl bg-white px-4 py-3 font-semibold ring-1 ring-inset ring-[#EBEDF1]"><Mark network={item.id} size={26} />{item.name}</li>)}
          </ul>
          <p className="mt-5 max-w-3xl text-sm leading-relaxed text-[#4A5161]">{model.surfaces}</p>
          {model.limits.length > 0 && <details id="network-limits" className="group mt-6 max-w-3xl rounded-2xl bg-white px-5 ring-1 ring-inset ring-[#EBEDF1]">
            <summary className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded text-[15px] font-semibold [&::-webkit-details-marker]:hidden ${focus}`}>
              {c.networks.limits.title}<ChevronDown size={18} aria-hidden className="shrink-0 text-[#5F6675] motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <div className="pb-5 text-[15px] leading-relaxed text-[#4A5161]">
              <p>{c.networks.limits.any}</p>
              <dl className="mt-3 grid gap-2.5">
                {model.limits.map(item => <div key={item.id} className="sm:flex sm:gap-4">
                  <dt className="shrink-0 font-semibold text-[#0B0D12] sm:w-28">{item.name}</dt>
                  <dd>{item.text}</dd>
                </div>)}
              </dl>
            </div>
          </details>}
          {model.networks.update.length > 0 && <div className="mt-14">
            <h3 className="!text-xl font-semibold tracking-tight">{c.networks.updateTitle}</h3>
            <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-[#4A5161]">{c.networks.updateBody}</p>
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {model.networks.update.map(item => <li key={item.id} className="flex min-h-14 items-center gap-3 rounded-2xl bg-white px-4 py-3 font-medium text-[#3D4352] ring-1 ring-inset ring-[#EBEDF1]"><Mark network={item.id} size={22} />{item.name}</li>)}
            </ul>
          </div>}
          {model.networks.soon.length > 0 && <div className="mt-14">
            <h3 className="!text-xl font-semibold tracking-tight">{c.networks.soonTitle}</h3>
            <ul className="mt-4 flex flex-wrap gap-2">
              {model.networks.soon.map(item => <li key={item.id} data-soon={item.review ? 'closed' : 'testing'}
                className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-full bg-white px-3.5 py-1.5 text-sm text-[#3D4352] ring-1 ring-inset ring-[#EBEDF1]">
                <Mark network={item.id} size={16} /><span className="font-medium">{item.name}</span>
                <span className="text-xs text-[#5F6675]">{item.review ? c.networks.soonAwaiting : c.networks.soonTesting}</span>
              </li>)}
            </ul>
            <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-[#4A5161]">{model.soonText}</p>
          </div>}
        </div>
      </section>

      <section id="pricing" aria-labelledby="pricing-title" className={`${section} scroll-mt-20 py-20 md:py-28`}>
        <h2 id="pricing-title" className={`${h2} max-w-[24ch]`}>{model.pricing.title}</h2>
        <PricingPlans model={model.pricing} />
      </section>

      <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 bg-[#F7F8FA] py-20 md:py-28">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 id="faq-title" className={h2}>{c.faq.title}</h2>
          <div className="mt-10 border-t border-[#E4E6EB]">
            {model.faq.map(item => <details key={item.id} className="group border-b border-[#E4E6EB]">
              <summary className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded py-5 text-[17px] font-semibold [&::-webkit-details-marker]:hidden ${focus}`}>
                {item.question}<ChevronDown size={20} aria-hidden className="shrink-0 text-[#5F6675] motion-safe:transition-transform group-open:rotate-180" />
              </summary>
              <div className="pb-6 leading-relaxed text-[#4A5161]">
                <p>{item.answer}</p>
                {item.id === 'where' && <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                  <a href={googlePlayUrl} className={link}>{android.getPlay}</a>
                  <a href={xiaomiStoreUrl} className={link}>{android.getApps}</a>
                  <a href="#download" className={link}>{c.faq.whereDownload}</a>
                </p>}
              </div>
            </details>)}
          </div>
        </div>
      </section>

      <section id="download" aria-labelledby="download-title" className={`${section} scroll-mt-20 py-20 md:py-28`}>
        <div className="grid gap-10 overflow-hidden rounded-[32px] bg-[#F5F6F8] px-6 py-12 sm:px-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-14 md:px-14 md:py-16">
          <div>
            <Image src="/autopost/icon.png" alt="" width={72} height={72} className="rounded-[18px] shadow-[0_10px_24px_-12px_rgba(14,22,48,0.45)]" />
            <h2 id="download-title" className={`${h2} mt-7 max-w-[18ch]`}>{c.download.title}</h2>
            <p className="mt-4 max-w-[34rem] text-[17px] leading-relaxed text-[#4A5161]">{c.download.body}</p>
            <div className="mt-8 flex flex-wrap gap-3">{badges}</div>
            <p className="mt-4 text-sm text-[#5F6675]">{c.final.risk}</p>
            <div className="mt-8 grid gap-6 border-t border-[#E4E6EB] pt-6 text-[15px] sm:grid-cols-2">
              <div className="min-w-0">
                <h3 className="!text-sm font-semibold text-[#5F6675]">{c.download.android}</h3>
                <div className="mt-1.5 flex flex-col items-start">
                  <a href={xiaomiStoreUrl} className={`inline-flex min-h-11 items-center ${link}`}>{android.getApps}</a>
                  {androidDownload && <>
                    <a href={'/downloads/autopost/' + release.fileName} download={release.fileName} className={`inline-flex min-h-11 items-center ${link}`}>{android.button}</a>
                    <a href="https://apps.obtainium.imranr.dev/apps?q=Auto%20Post%20Scheduler" className={`inline-flex min-h-11 items-center ${link}`}>{android.catalog}</a>
                    <details className="mt-1 w-full min-w-0 text-sm text-[#4A5161]">
                      <summary className={`min-h-11 cursor-pointer content-center rounded font-medium text-[#0B0D12] ${focus}`}>{android.details}</summary>
                      <p className="tabular-nums">Android {release.minimumAndroid}+ · v{release.version} ({release.versionCode}) · {megabytes} {android.sizeUnit}</p>
                      <dl className="mt-2 grid gap-1 text-xs">
                        <dt>SHA-256</dt><dd className="break-all font-mono">{release.sha256}</dd>
                        <dt>{android.signer} (SHA-256)</dt><dd className="break-all font-mono">{release.signerSha256}</dd>
                      </dl>
                      <div id="android-updates" className="mt-2 flex flex-wrap gap-x-4">
                        <a href={obtainiumImportUrl} className={`inline-flex min-h-11 items-center ${link}`}>{android.updates}</a>
                        <a href="https://obtainium.imranr.dev/" className={`inline-flex min-h-11 items-center ${link}`}>{android.installObtainium}</a>
                      </div>
                    </details>
                  </>}
                </div>
              </div>
              <div className="min-w-0">
                <h3 className="!text-sm font-semibold text-[#5F6675]">{c.download.web}</h3>
                <div className="mt-1.5 flex flex-col items-start">
                  <a href={model.studio} className={`inline-flex min-h-11 items-center ${link}`}>{c.download.openWeb}</a>
                  <InstallStudio messages={messages} />
                </div>
              </div>
            </div>
          </div>
          <figure className="hidden flex-col items-center rounded-[24px] bg-white p-6 shadow-[0_1px_2px_rgba(14,22,48,0.05),0_20px_40px_-24px_rgba(14,22,48,0.3)] md:flex">
            <AppQr value={installUrl} label={c.download.scan} size={168} />
            <figcaption className="mt-4 max-w-[168px] text-center text-[13px] leading-snug text-[#4A5161]">{c.download.scan}</figcaption>
          </figure>
        </div>
      </section>

      <footer className="border-t border-[#EEF0F3]">
        <div className={`${section} py-12`}>
          <div className="flex flex-wrap items-center justify-between gap-6">
            <p className="flex items-center gap-2.5 font-semibold"><Image src="/autopost/icon.png" alt="" width={24} height={24} className="rounded-[7px]" />{productName(locale)}</p>
            <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#3D4352]" aria-label={messages.documents}>
              <a className={`rounded hover:underline ${focus}`} href={productDocumentPath(locale, 'privacy')}>{messages.privacy}</a>
              <a className={`rounded hover:underline ${focus}`} href={productDocumentPath(locale, 'terms')}>{messages.terms}</a>
              <a className={`rounded hover:underline ${focus}`} href={isStudioLanguage(locale) ? helpPath(locale) : helpPath('ru')}>{isStudioLanguage(locale) ? helpCopy[locale].title : 'Анықтама'}</a>
              <a className={`rounded hover:underline ${focus}`} href={isStudioLanguage(locale) ? statusPath(locale) : statusPath('ru')}>{isStudioLanguage(locale) ? statusCopy[locale].links.status : 'Қызмет күйі'}</a>
              <a className={`rounded hover:underline ${focus}`} href={isStudioLanguage(locale) ? changelogPath(locale) : changelogPath('ru')}>{isStudioLanguage(locale) ? statusCopy[locale].links.changelog : 'Жаңалықтар'}</a>
              <a className={`rounded hover:underline ${focus}`} href={support}>{messages.support}</a>
              <a className={`rounded hover:underline ${focus}`} href={productDocumentPath(locale, 'delete-account')}>{messages.delete}</a>
            </nav>
          </div>
          <p className="mt-6 max-w-3xl text-sm text-[#5F6675]">{companyOperator[locale]}</p>
          <p className="mt-2 max-w-3xl text-sm text-[#5F6675]">{instagramDataController[locale]}</p>
          <p className="mt-2 max-w-3xl text-sm text-[#5F6675]">{independenceNote[locale]}</p>
          <p className="mt-4 max-w-3xl text-xs leading-relaxed text-[#5F6675]">{messages.youtube} <a href="https://www.youtube.com/t/terms" className={`underline ${focus}`}>{messages.youtubeTerms}</a> · <a href="https://policies.google.com/privacy" className={`underline ${focus}`}>{messages.googlePrivacy}</a></p>
        </div>
      </footer>
    </main>
  );
}
