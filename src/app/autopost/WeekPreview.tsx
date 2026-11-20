'use client';

import Image from 'next/image';
import { ArrowRight, CalendarDays, Clock3 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocaleStore } from '@/stores/useLocaleStore';

import { sampleClips as clips } from './sample-clips';
import { demoLinkText, marketDemoPath, type MarketLocale } from './market-locales';

export function WeekPreview({ language, messages }: { language: MarketLocale; messages?: Record<string, string> }) {
  const [selected, select] = useState(0);
  const [interactive, setInteractive] = useState(false);
  useEffect(() => { setInteractive(true); }, []);
  const t = useLocaleStore(state => state.t);
  const locale = language;
  const tr = (key: string) => messages ? messages['preview.' + key] : t('autopost.preview.' + key);
  const clip = clips[selected];
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const fullDay = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  const date = (index: number) => new Date(Date.UTC(2026, 10, 16 + index));
  return (
    <section aria-label={tr('title')} className="min-w-0 overflow-hidden rounded-[26px] border border-[#d6deea] bg-white text-[#15203a]">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-[#172b4b] px-5 py-5 text-white sm:px-7">
        <h2 className="inline-flex items-center gap-2.5 !text-xl font-semibold tracking-tight"><CalendarDays size={21} aria-hidden />{tr('title')}</h2>
        <span className="text-sm text-[#cad7eb]">{tr('demo')}</span>
      </header>
      <div className="p-4 sm:p-6">
        <div role="group" aria-label={tr('select')} className="grid grid-cols-7 gap-1 border-b border-[#e1e6ef] pb-4">
          {clips.map((item, index) => <button key={item.image} type="button" disabled={!interactive} aria-pressed={index === selected} aria-label={fullDay.format(date(index))} onClick={() => select(index)}
            className={'grid min-h-14 min-w-0 content-center justify-items-center gap-1 rounded-lg text-sm font-semibold capitalize transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2854ec] motion-reduce:transition-none ' + (index === selected ? 'bg-[#2854ec] text-white' : 'text-[#536079] hover:bg-[#eaf0ff]')}>
            {weekday.format(date(index))}
            <span aria-hidden className={'h-1 w-2 rounded-full ' + (index === selected ? 'bg-white' : 'bg-[#9cafcf]')} />
          </button>)}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div key={clip.image} className="autopost-preview-item mt-5 grid grid-cols-[minmax(80px,.78fr)_minmax(0,1.25fr)] items-center gap-4 sm:gap-6">
            <div className="relative aspect-[9/14] overflow-hidden rounded-xl bg-[#e8edf5]">
              <Image src={'/autopost/previews/' + clip.image + '.jpg'} alt="" sizes="(min-width: 1024px) 200px, (min-width: 640px) 28vw, 34vw" fill priority={selected === 0} className="object-cover" />
            </div>
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#294fb5]"><span aria-hidden className="size-1.5 rounded-full bg-[#2854ec]" />{tr('scheduled')}</p>
              <p className="mt-2 break-words text-[clamp(1.4rem,2.6vw,2.3rem)] font-semibold leading-[1.12] tracking-[-0.035em]">{tr(clip.image)}</p>
              <p className="mt-3 text-sm text-[#536079]">{tr(clip.channel)} · YouTube</p>
              <p className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums text-[#334866]"><Clock3 aria-hidden size={15} /><span className="capitalize">{fullDay.format(date(selected))}</span> · {clip.time}</p>
            </div>
          </div>
        </div>
        <a href={marketDemoPath(language)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded px-1 text-sm font-semibold text-[#214bbb] hover:underline focus-visible:outline-2 focus-visible:outline-[#2854ec]">
          {demoLinkText[language]}<ArrowRight size={16} aria-hidden/>
        </a>
      </div>
    </section>
  );
}
