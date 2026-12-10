import Image from 'next/image';
import { ArrowRight, ChevronDown } from 'lucide-react';
import type { CSSProperties } from 'react';
import release from './android-build.json';
import { androidDownloadCopy, googlePlayUrl, xiaomiStoreUrl } from './android-download-copy';
import { obtainiumImportUrl } from './android-updates';
import { InstallStudio } from './InstallStudio';
import { LandingEffects, LanguageMenu, PricingPlans } from './LandingClient';
import { appStoreUrl, fill, landingModel, type LandingModel } from './landing-model';
import { companyOperator, independenceNote, instagramDataController, marketLang, marketPath, productDocumentPath, productName, type MarketLocale } from './market-locales';
import { NetworkMark } from './NetworkMark';
import type { LandingNetwork } from './landing-networks';
import { helpCopy, helpPath } from './help-copy';
import { changelogPath, statusCopy, statusPath } from './status-copy';
import { isStudioLanguage } from './market-locales';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A5BFF]';
const link = `rounded font-semibold text-[#2A5BFF] underline-offset-4 hover:underline ${focus}`;
const primary = `inline-flex min-h-12 items-center justify-center rounded-full bg-[#2A5BFF] px-7 text-base font-semibold text-white motion-safe:transition-colors hover:bg-[#1F47E0] ${focus}`;
const section = 'mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8';
const h2 = '!text-[1.875rem] font-semibold leading-[1.12] tracking-[-0.025em] text-balance md:!text-[2.75rem]';
const fontStack: CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' };
const sampleThumb = '/autopost/previews/kitchen-2.jpg';

const APPLE = 'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701';

function AppStoreBadge({ copy }: { copy: LandingModel['copy']['appStore'] }) {
  return <a href={appStoreUrl} aria-label={copy.label} className={`inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-[#0B0D12] py-1.5 pl-3.5 pr-4 text-white motion-safe:transition-opacity hover:opacity-85 ${focus}`}>
    <svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d={APPLE} /></svg>
    <span className="flex flex-col text-left leading-[1.1]"><span className="text-[11px]">{copy.top}</span><span className="text-lg font-semibold tracking-tight">{copy.bottom}</span></span>
  </a>;
}

/** LinkedIn, VK and Telegram appear on the landing by name only: their logos are not used in marketing. */
const nameOnly: ReadonlySet<LandingNetwork> = new Set<LandingNetwork>(['linkedin', 'vk', 'telegram']);

/** The network logo, or nothing for a name-only network (an empty box of the same size where rows line up). */
function Mark({ network, size, keepSpace = false }: { network: LandingNetwork; size: number; keepSpace?: boolean }) {
  if (!nameOnly.has(network)) return <NetworkMark network={network} size={size} />;
  return keepSpace ? <span aria-hidden className="shrink-0" style={{ width: size, height: size }} /> : null;
}

function StatusDot({ tone }: { tone: 'published' | 'queued' | 'fix' }) {
  const color = tone === 'published' ? 'bg-[#16A34A]' : tone === 'fix' ? 'bg-[#D97706]' : 'bg-[#9AA1AE]';
  return <span aria-hidden className={`inline-block size-2 shrink-0 rounded-full ${color}`} />;
}

function HeroMock({ model }: { model: LandingModel }) {
  const { mock } = model.copy;
  return <figure className="rounded-[28px] bg-[#F5F6F8] p-4 sm:p-6">
    <figcaption className="mb-3 text-[13px] font-semibold text-[#5F6675]">{mock.label}</figcaption>
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-4">
      <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-[#1B1E27]">
        <Image src={sampleThumb} alt="" fill sizes="(min-width: 640px) 148px, 96px" className="object-cover" priority />
        <p className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-2 text-[11px] font-semibold leading-snug text-white sm:px-3 sm:text-[13px]">{mock.video}</p>
      </div>
      <div className="min-w-0 rounded-2xl bg-white">
        <p className="px-3 pt-3 text-[13px] font-semibold text-[#5F6675] sm:px-4">{mock.channels}</p>
        <ul>
          {model.mock.map((row, index) => <li key={row.network} className={`flex items-center gap-3 px-3 py-3 sm:px-4 ${index ? 'border-t border-[#EEF0F3]' : ''}`}>
            <Mark network={row.network} size={22} keepSpace />
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold">{row.name}</span>
              <span className="flex items-center gap-1.5 text-[13px] text-[#4A5161] tabular-nums"><StatusDot tone={row.status} />{row.text}</span>
            </span>
          </li>)}
        </ul>
      </div>
    </div>
  </figure>;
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
      <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] gap-1 text-center text-[11px] text-[#5F6675]">
        <span />{days.map(day => <span key={day} className="truncate">{day}</span>)}
        {rows.map((row, r) => <div key={row.time} className="contents">
          <span className="py-2 text-left font-semibold tabular-nums text-[#3D4352]">{row.time}</span>
          {days.map((day, d) => {
            // Monday and Tuesday are taken, the next video goes to Wednesday 10:00.
            const next = r === 0 && d === 2;
            const filled = row.on.includes(d) && d < 2;
            return <span key={day} className={`h-8 rounded-lg ${!row.on.includes(d) ? '' : next ? 'bg-white ring-2 ring-[#2A5BFF]' : filled ? 'bg-[#DCDFE6]' : 'bg-white'}`} />;
          })}
        </div>)}
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-[#4A5161]"><span className="inline-block size-2.5 rounded-sm ring-2 ring-[#2A5BFF]" />{demo.nextSlot}</p>
    </div>;
  }
  if (id === 'batch') {
    const files = [['pancakes.mp4', 'Pancakes', 'kitchen-2'], ['city-walk.mp4', 'City walk', 'travel-1'], ['cat-nap.mp4', 'Cat nap', 'pets-0']];
    return <div aria-hidden className="w-full">
      <p className="mb-2 text-xs font-semibold text-[#5F6675] tabular-nums">{fill(demo.batchCount, { count: 3, limit: model.batchLimit })}</p>
      <ul className="space-y-2">{files.map(([file, title, image]) => <li key={file} className="flex items-center gap-3 rounded-xl bg-white p-2">
        <Image src={'/autopost/previews/' + image + '.jpg'} alt="" width={24} height={42} className="h-[42px] w-6 rounded-md object-cover" />
        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{title}</span><span className="block truncate font-mono text-[11px] text-[#5F6675]">{file}</span></span>
      </li>)}</ul>
    </div>;
  }
  if (id === 'status') {
    return <ul aria-hidden className="w-full space-y-2">
      {marks.map((row, index) => {
        const tone = index === 0 ? 'published' : index === 1 ? 'queued' : 'fix';
        return <li key={row.network} className="rounded-xl bg-white px-3 py-2.5">
          <span className="flex items-center gap-2.5 text-sm">
            <Mark network={row.network} size={18} keepSpace />
            <span className="font-semibold">{row.name}</span>
            <span className={`ml-auto flex items-center gap-1.5 ${tone === 'fix' ? 'font-semibold text-[#92400E]' : 'text-[#4A5161]'}`}>
              <StatusDot tone={tone} />{tone === 'published' ? demo.published : tone === 'queued' ? demo.queued : demo.needsFix}
            </span>
          </span>
          {tone === 'fix' && <span className="mt-1.5 block text-xs leading-snug text-[#4A5161]">{demo.fixReason}</span>}
        </li>;
      })}
    </ul>;
  }
  if (id === 'caption') {
    return <div aria-hidden className="w-full">
      <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
        <span className="rounded-full bg-white px-3 py-1.5 text-[#4A5161]">{demo.captionAll}</span>
        <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 ring-2 ring-[#2A5BFF]"><NetworkMark network="x" size={12} />X</span>
        <span className="rounded-full bg-white px-3 py-1.5 text-[#4A5161]">LinkedIn</span>
      </div>
      <div className="mt-3 rounded-xl bg-white p-3 text-sm leading-snug text-[#3D4352]">
        {demo.captionSample}
        <span className="mt-2 block text-right text-xs font-semibold text-[#92400E] tabular-nums">268 / 280</span>
      </div>
    </div>;
  }
  const rows = model.mock.slice(0, 2);
  return <div aria-hidden className="w-full">
    <div className="flex items-end justify-center gap-3">
    <div className="w-[62%] rounded-xl bg-white p-2">
      <div className="mb-2 flex gap-1"><span className="size-1.5 rounded-full bg-[#DCDFE6]" /><span className="size-1.5 rounded-full bg-[#DCDFE6]" /><span className="size-1.5 rounded-full bg-[#DCDFE6]" /></div>
      <p className="mb-1.5 text-[11px] font-semibold text-[#5F6675]">{demo.web}</p>
      {rows.map(row => <p key={row.network} className="flex items-center gap-1.5 border-t border-[#EEF0F3] py-1.5 text-[11px]">{nameOnly.has(row.network) ? <span className="shrink-0 font-semibold">{row.name}</span> : <NetworkMark network={row.network} size={12} />}<span className="truncate">{row.text}</span></p>)}
    </div>
    <div className="w-[30%] rounded-[14px] bg-white p-1.5 pt-3">
      <p className="mb-1.5 text-center text-[11px] font-semibold text-[#5F6675]">{demo.phone}</p>
      {rows.map(row => <p key={row.network} className="flex min-h-[27px] items-center justify-center border-t border-[#EEF0F3] py-1.5">
        {nameOnly.has(row.network) ? <span className="truncate text-[10px] font-semibold text-[#3D4352]">{row.name}</span> : <NetworkMark network={row.network} size={14} />}
      </p>)}
    </div>
    </div>
    <p className="mt-3 text-center text-xs font-semibold text-[#5F6675]">{demo.sameQueue}</p>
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

  return (
    <main lang={marketLang(locale)} style={fontStack}
      className="min-h-screen bg-white text-[#0B0D12] antialiased selection:bg-[#DCE4FF] motion-reduce:[&_*]:!transition-none">
      <LandingEffects locale={locale} restoreLanguage={restoreLanguage} androidDownload={androidDownload} />

      <header className="sticky top-0 z-20 border-b border-[#EEF0F3] bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
        <div className={`${section} flex h-16 items-center justify-between gap-3`}>
          <a href={marketPath(locale)} aria-label={productName(locale) + ', ' + c.nav.home} className={`flex min-w-0 items-center gap-2.5 rounded-lg font-semibold ${focus}`}>
            <Image src="/autopost/icon.png" alt="" width={32} height={32} className="rounded-[9px]" />
            <span className="truncate text-[15px]">{productName(locale)}</span>
          </a>
          <nav aria-label={c.nav.label} className="flex items-center gap-1">
            <a href="#networks" className={`hidden min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] md:inline-flex ${focus}`}>{c.nav.networks}</a>
            <a href="#pricing" className={`hidden min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] md:inline-flex ${focus}`}>{c.nav.pricing}</a>
            <a href="#faq" className={`hidden min-h-11 items-center rounded-full px-3 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] md:inline-flex ${focus}`}>{c.nav.faq}</a>
            <LanguageMenu locale={locale} label={c.nav.language} />
            <a href={model.studio} className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-[#0B0D12] ring-1 ring-inset ring-[#DCDFE6] hover:bg-[#F1F2F5] ${focus}`}>{c.nav.login}</a>
          </nav>
        </div>
      </header>

      <section className={`${section} grid items-center gap-10 pb-12 pt-10 md:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,500px)] lg:gap-16 lg:pb-16 lg:pt-20`}>
        <div>
          <h1 className="max-w-[15ch] !text-[2.25rem] font-semibold leading-[1.06] tracking-[-0.035em] text-balance sm:!text-[3rem] lg:!text-[3.75rem]">{c.hero.title}</h1>
          <p className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-[#4A5161] md:text-lg">{c.hero.subtitle}</p>
          <div className="mt-8">
            <a href={model.studio} className={`${primary} w-full sm:w-auto`}>{c.hero.cta}</a>
            <p className="mt-3 text-sm text-[#5F6675]">{c.hero.risk}</p>
            <a href={model.demo} className={`mt-4 inline-flex min-h-11 items-center gap-1.5 ${link}`}>{c.hero.demo}<ArrowRight size={16} aria-hidden /></a>
          </div>
          <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
            <AppStoreBadge copy={c.appStore} />
            <p className="max-w-[22rem] text-sm leading-snug text-[#5F6675]"><a href={googlePlayUrl} className={link}>{c.hero.android}</a>. <a href="#download" className={link}>{c.hero.androidMore}</a></p>
          </div>
        </div>
        <HeroMock model={model} />
      </section>

      <div className={section}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[#EEF0F3] py-6">
          <p className="text-sm text-[#5F6675]">{c.hero.worksWith}</p>
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {row.map(item => <li key={item.id} className="flex items-center gap-2 text-sm font-medium text-[#3D4352]"><Mark network={item.id} size={20} />{item.name}</li>)}
            {more > 0 && <li><a href="#networks" className={`text-sm ${link}`}>{fill(c.hero.more, { count: more })}</a></li>}
          </ul>
        </div>
      </div>

      <section id="networks" aria-labelledby="networks-title" className={`${section} scroll-mt-20 py-20 md:py-28`}>
        <h2 id="networks-title" className={h2}>{model.networksHeading}</h2>
        <p className="mt-4 max-w-[38rem] text-[17px] leading-relaxed text-[#4A5161]">{c.networks.subtitle}</p>
        <ul className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {model.networks.live.map(item => <li key={item.id} className="flex min-h-16 items-center gap-3 rounded-2xl bg-[#F5F6F8] px-4 py-3 font-semibold"><Mark network={item.id} size={26} />{item.name}</li>)}
        </ul>
        <p className="mt-5 max-w-3xl text-sm leading-relaxed text-[#4A5161]">{model.surfaces}</p>
        {model.limits.length > 0 && <details id="network-limits" className="group mt-6 max-w-3xl rounded-2xl bg-[#F5F6F8] px-5">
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
            {model.networks.update.map(item => <li key={item.id} className="flex min-h-14 items-center gap-3 rounded-2xl bg-[#F5F6F8] px-4 py-3 font-medium text-[#3D4352]"><Mark network={item.id} size={22} />{item.name}</li>)}
          </ul>
        </div>}
        {model.networks.soon.length > 0 && <div className="mt-14">
          <h3 className="!text-xl font-semibold tracking-tight">{c.networks.soonTitle}</h3>
          <ul className="mt-4 flex flex-wrap gap-2">
            {model.networks.soon.map(item => <li key={item.id} data-soon={item.review ? 'review' : 'testing'}
              className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl bg-[#F5F6F8] px-3.5 py-1.5 text-sm text-[#3D4352]">
              <Mark network={item.id} size={16} /><span className="font-medium">{item.name}</span>
              <span className="text-xs text-[#5F6675]">{item.review ? c.networks.soonAwaiting : c.networks.soonTesting}</span>
            </li>)}
          </ul>
          <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-[#4A5161]">{model.soonText}</p>
        </div>}
      </section>

      <section id="how" aria-labelledby="how-title" className="scroll-mt-20 bg-[#F7F8FA] py-20 md:py-28">
        <div className={section}>
          <h2 id="how-title" className={h2}>{c.how.title}</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {[[c.how.connectTitle, model.connectBody], [c.how.addTitle, model.addBody], [c.how.timeTitle, c.how.timeBody]].map(([title, body], index) => <li key={title}>
              <span aria-hidden className="grid size-10 place-items-center rounded-full bg-white text-base font-semibold tabular-nums">{index + 1}</span>
              <h3 className="mt-5 !text-xl font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 max-w-sm leading-relaxed text-[#4A5161]">{body}</p>
            </li>)}
          </ol>
        </div>
      </section>

      <section aria-labelledby="features-title" className={`${section} py-20 md:py-28`}>
        <h2 id="features-title" className={`${h2} max-w-[22ch]`}>{c.features.title}</h2>
        <ul className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {model.features.map(feature => <li key={feature.id} className="flex flex-col overflow-hidden rounded-[20px] bg-[#F5F6F8]">
            <div className="flex min-h-48 items-center px-5 pt-5"><FeatureArt id={feature.id} model={model} locale={locale} /></div>
            <div className="p-6 pt-5">
              <h3 className="!text-lg font-semibold tracking-tight">{feature.title}</h3>
              <p className="mt-2 leading-relaxed text-[#4A5161]">{feature.body}</p>
            </div>
          </li>)}
        </ul>
      </section>

      <section id="pricing" aria-labelledby="pricing-title" className={`${section} scroll-mt-20 pb-20 md:pb-28`}>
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
        <h2 id="download-title" className={h2}>{c.download.title}</h2>
        <p className="mt-4 max-w-[38rem] text-[17px] leading-relaxed text-[#4A5161]">{c.download.body}</p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <div className="rounded-[20px] bg-[#F5F6F8] p-6">
            <h3 className="!text-lg font-semibold">{c.download.iphone}</h3>
            <div className="mt-4"><AppStoreBadge copy={c.appStore} /></div>
          </div>
          <div className="min-w-0 rounded-[20px] bg-[#F5F6F8] p-6">
            <h3 className="!text-lg font-semibold">{c.download.android}</h3>
            <div className="mt-3 flex flex-col items-start gap-1 text-[15px]">
              <a href={googlePlayUrl} className={`inline-flex min-h-11 items-center ${link}`}>{android.getPlay}</a>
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
          <div className="rounded-[20px] bg-[#F5F6F8] p-6">
            <h3 className="!text-lg font-semibold">{c.download.web}</h3>
            <div className="mt-3 flex flex-col items-start gap-1 text-[15px]">
              <a href={model.studio} className={`inline-flex min-h-11 items-center ${link}`}>{c.download.openWeb}</a>
              <InstallStudio messages={messages} />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="final-title" className={`${section} pb-20 md:pb-28`}>
        <div className="rounded-[28px] bg-[#F5F6F8] px-6 py-14 text-center md:py-20">
          <h2 id="final-title" className={`${h2} mx-auto max-w-[20ch]`}>{c.final.title}</h2>
          <p className="mt-4 text-[#4A5161]">{c.final.risk}</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a href={model.studio} className={`${primary} w-full sm:w-auto`}>{c.final.cta}</a>
            <AppStoreBadge copy={c.appStore} />
          </div>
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
