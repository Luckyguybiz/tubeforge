'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { useLocaleStore } from '@/stores/useLocaleStore';
import { rememberLanguage, savedLanguage } from './launch-language';
import { marketLabels, marketLang, marketLocales, type MarketLocale } from './market-locales';
import type { PricingModel } from './landing-model';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A5BFF]';
const platformLocale = (code: MarketLocale): code is 'en' | 'ru' | 'es' | 'kk' => code === 'en' || code === 'ru' || code === 'es' || code === 'kk';

/** Language of the document and of the rest of the site, the saved language on /autopost/open, the #android-updates link. */
export function LandingEffects({ locale, restoreLanguage, androidDownload }: { locale: MarketLocale; restoreLanguage: boolean; androidDownload: boolean }) {
  const { locale: preferred, setLocale } = useLocaleStore();
  useEffect(() => {
    if (restoreLanguage) {
      const saved = savedLanguage();
      if (saved && saved !== locale) {
        window.location.replace('/autopost/open?lang=' + saved + window.location.hash);
        return;
      }
    }
    const previous = document.documentElement.lang;
    document.documentElement.lang = marketLang(locale);
    if (!restoreLanguage && platformLocale(locale) && locale !== 'en' && preferred !== locale) setLocale(locale);
    return () => { document.documentElement.lang = previous; };
  }, [locale, preferred, setLocale, restoreLanguage]);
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
  return null;
}

export function LanguageMenu({ locale, label }: { locale: MarketLocale; label: string }) {
  const setLocale = useLocaleStore(state => state.setLocale);
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent | KeyboardEvent) => {
      const details = menu.current;
      if (!details?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        details.open = false;
        details.querySelector('summary')?.focus();
      } else if (!details.contains(event.target as Node)) details.open = false;
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', close); };
  }, []);
  return <details ref={menu} className="relative">
    <summary aria-label={label + ': ' + marketLabels[locale]} className={`flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full px-3 text-sm font-medium text-[#3D4352] hover:bg-[#F1F2F5] [&::-webkit-details-marker]:hidden ${focus}`}>
      <Languages size={17} aria-hidden /><span className="hidden sm:inline">{marketLabels[locale]}</span><ChevronDown size={15} aria-hidden />
    </summary>
    <nav aria-label={label} className="absolute right-0 z-30 mt-2 min-w-52 rounded-2xl bg-white p-1.5 shadow-[0_12px_32px_rgba(16,19,35,0.14)]">
      {marketLocales.map(code => <a key={code} href={'/autopost/language/' + code} hrefLang={marketLang(code)} lang={marketLang(code)}
        onClick={() => { rememberLanguage(code); if (platformLocale(code)) setLocale(code); }}
        aria-current={code === locale ? 'page' : undefined}
        className={`flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 text-sm text-[#0B0D12] hover:bg-[#F1F2F5] aria-[current=page]:font-semibold ${focus}`}>
        {marketLabels[code]}{code === locale && <Check size={16} aria-hidden className="text-[#2A5BFF]" />}
      </a>)}
    </nav>
  </details>;
}

/** Month or year, year first: the same default as the studio and the phone paywall. */
export function PricingPlans({ model }: { model: PricingModel }) {
  const [period, setPeriod] = useState<'month' | 'year'>('year');
  return <>
    <div className="mt-8 flex flex-wrap items-center gap-3">
      <div role="group" aria-label={model.period} className="inline-flex rounded-full bg-[#F1F2F5] p-1">
        {(['month', 'year'] as const).map(item => <button key={item} type="button" data-no-scale aria-pressed={period === item} onClick={() => setPeriod(item)}
          className={`min-h-10 rounded-full px-5 text-sm font-semibold motion-safe:transition-colors ${period === item ? 'bg-white text-[#0B0D12]' : 'text-[#4A5161] hover:text-[#0B0D12]'} ${focus}`}>
          {item === 'month' ? model.monthly : model.yearly}
        </button>)}
      </div>
      <p className="text-sm font-semibold text-[#15803D]">{model.save}</p>
    </div>
    <ul className="mt-6 grid gap-4 lg:grid-cols-3">
      {model.plans.map(plan => {
        const price = plan.price[period];
        return <li key={plan.id} aria-label={plan.name}
          className={`flex flex-col rounded-[20px] p-6 ${plan.recommended ? 'bg-white ring-2 ring-[#2A5BFF]' : 'bg-[#F5F6F8]'}`}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="!text-xl font-semibold tracking-tight">{plan.name}</h3>
            {plan.recommended && <span className="rounded-full bg-[#EEF2FF] px-2.5 py-1 text-xs font-semibold text-[#1F45D6]">{model.recommended}</span>}
          </div>
          <p className="mt-1 text-sm text-[#4A5161]">{plan.tagline}</p>
          <p className="mt-6 flex flex-wrap items-baseline gap-x-2">
            <span className="text-4xl font-semibold tracking-tight tabular-nums">{price.amount}</span>
            {price.period && <span className="text-sm text-[#4A5161]">{price.period}</span>}
          </p>
          <p className="mt-1 min-h-5 text-sm text-[#5F6675] tabular-nums">{price.note ?? ''}</p>
          <ul className="mt-6 flex-1 space-y-3 text-[15px]">
            {plan.items.map(item => <li key={item} className="flex gap-2.5"><Check size={18} aria-hidden className="mt-0.5 shrink-0 text-[#4A5161]" />{item}</li>)}
          </ul>
          <a href={plan.cta.href} className={`mt-8 inline-flex min-h-12 items-center justify-center rounded-full px-6 font-semibold motion-safe:transition-colors ${plan.recommended
            ? 'bg-[#2A5BFF] text-white hover:bg-[#1F47E0]' : 'bg-white text-[#0B0D12] hover:bg-[#E9EBF0]'} ${plan.recommended ? '' : 'ring-1 ring-inset ring-[#DCDFE6]'} ${focus}`}>{plan.cta.label}</a>
        </li>;
      })}
    </ul>
    <p className="mt-6 max-w-3xl text-sm leading-relaxed text-[#5F6675]">{model.note}</p>
  </>;
}
