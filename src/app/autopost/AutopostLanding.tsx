'use client';

import Image from 'next/image';
import { InstallStudio } from './InstallStudio';
import { WeekPreview } from './WeekPreview';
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
          <a href="/support" className={`hidden md:block ${focus}`}>{tr('support')}</a>
          <select aria-label={tr('language')} value={locale} onChange={(event) => setLocale(event.target.value as Locale)} className={`rounded-full border border-[#DADDE7] bg-white px-4 py-2 ${focus}`}>
            <option value="en">English</option><option value="ru">Русский</option><option value="kk">Қазақша</option><option value="es">Español</option>
          </select>
        </nav>
      </header>
      <section className="mx-auto grid max-w-7xl items-center gap-8 px-5 pb-12 pt-6 sm:px-8 md:gap-10 md:pb-20 md:pt-12 lg:grid-cols-[1fr_1.1fr] lg:px-12">
        <div className="relative z-10">
          <h1 className="max-w-xl !text-[clamp(2.75rem,5.4vw,4.65rem)] font-semibold leading-[0.98] tracking-[-0.045em]">{tr('hero')}</h1>
          <p className="mt-8 max-w-md text-lg leading-relaxed text-[#505669]">{tr('intro')}</p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <a href="/autopost/studio" className={`inline-flex min-h-12 items-center rounded-full bg-[#2A5BFF] px-6 py-3 font-semibold text-white transition-colors hover:bg-[#2047D1] ${focus}`}>{tr('webCta')}</a>
            <a href="https://apps.apple.com/app/apple-store/id6835879670?pt=127948612&ct=autopost_launch_website&mt=8" className={`inline-flex min-h-12 items-center rounded-full border border-[#DADDE7] bg-white px-6 py-3 font-semibold transition-colors hover:bg-[#EAE9FF] ${focus}`}>{tr('cta')}</a>
            <InstallStudio />
          </div>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-[#62697B]">
            <span>{tr('availability')}</span><a href={locale === 'en' ? '/autopost/android-test' : '/autopost/android-test?lang=' + locale} className={`rounded font-semibold text-[#214bbb] underline underline-offset-4 ${focus}`}>{tr('androidTest.link')}</a>
          </p>
        </div>
        <WeekPreview />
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
