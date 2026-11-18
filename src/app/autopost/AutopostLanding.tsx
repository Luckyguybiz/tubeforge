'use client';

import Image from 'next/image';
import { useLocaleStore, type Locale } from '@/stores/useLocaleStore';

export function AutopostLanding() {
  const { locale, setLocale, t } = useLocaleStore();
  const imageLocale = locale === 'ru' ? 'ru' : 'en';
  const tr = (key: string) => t(`autopost.${key}`);
  const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A5BFF]';
  return (
    <main className="min-h-screen bg-[#F7F8FC] text-[#101323] selection:bg-[#DADFFF]">
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-6 md:px-12">
        <a href="/autopost" className={`flex items-center gap-3 font-semibold ${focus}`}>
          <Image src="/autopost/icon.png" alt="" width={42} height={42} className="rounded-xl" />
          <span>Auto Post</span>
        </a>
        <nav aria-label={tr('navigation')} className="flex items-center gap-7 text-sm font-medium">
          <a href="#how" className={`hidden md:block ${focus}`}>{tr('how')}</a>
          <a href="#faq" className={`hidden md:block ${focus}`}>{tr('faq')}</a>
          <select aria-label={tr('language')} value={locale} onChange={(event) => setLocale(event.target.value as Locale)} className={`rounded-full border border-[#DADDE7] bg-white px-4 py-2 ${focus}`}>
            <option value="en">English</option><option value="ru">Русский</option><option value="kk">Қазақша</option><option value="es">Español</option>
          </select>
        </nav>
      </header>
      <section className="mx-auto grid max-w-7xl items-center gap-12 overflow-hidden px-6 pb-16 pt-10 md:grid-cols-2 md:px-12 md:pb-24 md:pt-16">
        <div className="relative z-10">
          <h1 className="max-w-xl !text-[clamp(2.8rem,6.5vw,6.3rem)] font-semibold leading-[0.98] tracking-[-0.045em]">{tr('hero')}</h1>
          <p className="mt-8 max-w-md text-lg leading-relaxed text-[#505669]">{tr('intro')}</p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <a href="/autopost/studio" className={`inline-flex min-h-12 items-center rounded-full bg-[#2A5BFF] px-6 py-3 font-semibold text-white transition-colors hover:bg-[#2047D1] ${focus}`}>{tr('webCta')}</a>
            <a href="mailto:support@tubeforge.co?subject=Auto%20Post%20Scheduler%20early%20access" className={`inline-flex min-h-12 items-center rounded-full border border-[#DADDE7] bg-white px-6 py-3 font-semibold transition-colors hover:bg-[#EAE9FF] ${focus}`}>{tr('cta')}</a>
          </div>
          <p className="mt-4 text-sm text-[#62697B]">{tr('availability')}</p>
          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium"><span>{tr('featureA')}</span><span>{tr('featureB')}</span></div>
        </div>
        <div className="relative mx-auto flex w-full max-w-xl items-center justify-center rounded-[48px] bg-[#EAE9FF] px-7 pb-10 pt-12">
          <div className="w-[47%] -rotate-6 overflow-hidden rounded-[30px] border-[5px] border-[#121624] shadow-2xl">
            <Image src={`/autopost/today-${imageLocale}.png`} width={1320} height={2868} priority alt={tr('todayAlt')} className="h-auto w-full" />
          </div>
          <div className="-ml-4 mt-20 w-[47%] rotate-6 overflow-hidden rounded-[30px] border-[5px] border-[#121624] shadow-2xl">
            <Image src={`/autopost/schedule-${imageLocale}.png`} width={1320} height={2868} priority alt={tr('scheduleAlt')} className="h-auto w-full" />
          </div>
          <p className="absolute bottom-4 left-0 w-full text-center text-xs text-[#505669]">{tr('demo')}</p>
        </div>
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
        <div className="flex flex-wrap justify-between gap-6"><p className="font-semibold">Auto Post Scheduler · TubeForge</p><nav className="flex flex-wrap gap-6 text-sm" aria-label={tr('documents')}>
          <a className={focus} href="/privacy#autopost">{tr('privacy')}</a><a className={focus} href="/terms#autopost">{tr('terms')}</a><a className={focus} href="/support">{tr('support')}</a><a className={focus} href="/delete-account">{tr('delete')}</a>
        </nav></div>
        <p className="mt-7 max-w-3xl text-xs leading-relaxed text-[#62697B]">{tr('youtube')} <a href="https://www.youtube.com/t/terms" className="underline">YouTube Terms of Service</a> · <a href="https://policies.google.com/privacy" className="underline">Google Privacy Policy</a></p>
      </footer>
    </main>
  );
}
