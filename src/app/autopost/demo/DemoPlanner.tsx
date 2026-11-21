'use client';

import { calendarFormatter } from '../calendar-format';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, CalendarDays, Check, ChevronDown, Clock3, Languages, Pencil, Plus, Trash2 } from 'lucide-react';
import { marketDemoPath, marketLabels, marketLang, marketLocales, marketPath, productName, type MarketLocale } from '../market-locales';
import { sampleClips, type SampleClip } from '../sample-clips';
import { freshPlan, readPlan, saveSlot, storageKey, type DemoPlan, type DemoSlot, type PlanEntry } from './plan';
import type { DemoWords } from './copy';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec]';
const control = 'min-h-12 w-full min-w-0 rounded-xl border border-[#bdc9da] bg-white px-3 text-base font-medium text-[#182742] ' + focus;
const blank = (day: number): DemoSlot => ({ clip: 'travel-4', day, time: '17:00' });

function localDay(d: Date) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function DemoPlanner({ locale, c, messages }: { locale: MarketLocale; c: DemoWords; messages: Record<string, string> }) {
  const [plan, setPlan] = useState<DemoPlan | null>(null);
  const [day, setDay] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<DemoSlot>(blank(0));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const formTitle = useRef<HTMLHeadingElement>(null);
  const dayTitle = useRef<HTMLHeadingElement>(null);
  const language = marketLang(locale);
  const tr = (key: string) => messages['preview.' + key];
  const chosen = sampleClips.find(item => item.image === draft.clip)!;

  useEffect(() => {
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = language;
    return () => { root.lang = previous; };
  }, [language]);

  useEffect(() => {
    const today = localDay(new Date());
    try { setPlan(readPlan(sessionStorage.getItem(storageKey), today)); }
    catch { setPlan(freshPlan(today)); }
  }, []);

  function persist(next: DemoPlan) {
    setPlan(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { /* An in-memory schedule remains usable when browser storage is unavailable. */ }
  }
  function startDay(next: number) {
    setDay(next); setEditing(null); setDraft(blank(next)); setError(''); setNotice('');
  }
  function edit(row: PlanEntry) {
    setEditing(row.id); setDraft({ clip: row.clip, day: row.day, time: row.time }); setError(''); setNotice('');
    requestAnimationFrame(() => formTitle.current?.focus());
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (!plan) return;
    const result = saveSlot(plan, editing, draft);
    if (!result.ok) { setError(c[result.error]); setNotice(''); return; }
    persist(result.plan); startDay(draft.day); setNotice(c.saved);
    requestAnimationFrame(() => document.getElementById('demo-slot-' + result.id)?.focus());
  }
  function remove() {
    if (!plan || editing === null) return;
    persist({ ...plan, entries: plan.entries.filter(row => row.id !== editing) });
    startDay(day); setNotice(c.removed);
    requestAnimationFrame(() => dayTitle.current?.focus());
  }
  function updateDraft(changes: Partial<DemoSlot>) {
    setDraft({ ...draft, ...changes }); setError(''); setNotice('');
  }
  const dates = plan ? Array.from({ length: 7 }, (_, index) => {
    const [year, month, date] = plan.day.split('-').map(Number);
    return new Date(year, month - 1, date + index + 1, 12);
  }) : [];
  const weekday = calendarFormatter(locale, 'weekday');
  const fullDate = calendarFormatter(locale, 'fullDate');
  const shortDate = calendarFormatter(locale, 'shortDate');
  const clock = new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const rows = plan?.entries.filter(entry => entry.day === day).sort((a,b) => a.time.localeCompare(b.time) || a.id - b.id) ?? [];

  return <main lang={language} className="min-h-dvh bg-[#f3f5f9] text-[#15203a]">
    <header className="border-b border-[#dce3ec] bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-8">
        <a href={marketPath(locale)} className={'inline-flex min-h-11 items-center gap-2.5 rounded-lg font-semibold ' + focus}>
          <img src="/autopost/icon.png" width="36" height="36" alt="" className="rounded-xl"/>{productName(locale)}
        </a>
        <details className="relative text-sm">
          <summary aria-label={messages.language + ', ' + marketLabels[locale]} className={'flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-[#d8e0eb] bg-white px-3 [&::-webkit-details-marker]:hidden ' + focus}>
            <Languages size={16} aria-hidden/><span className="sm:hidden">{language.toUpperCase()}</span>
            <span className="hidden sm:inline">{marketLabels[locale]}</span><ChevronDown size={14} aria-hidden/>
          </summary>
          <nav aria-label={messages.language} className="absolute right-0 z-10 mt-2 w-44 rounded-xl border border-[#d8e0eb] bg-white p-1.5 shadow-lg">
            {marketLocales.map(code => <a key={code} href={marketDemoPath(code)} hrefLang={marketLang(code)} lang={marketLang(code)} aria-current={code === locale ? 'page' : undefined}
              className={'block rounded-lg px-3 py-2 hover:bg-[#edf2ff] aria-[current=page]:bg-[#edf2ff] ' + focus}>{marketLabels[code]}</a>)}
          </nav>
        </details>
      </div>
    </header>
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-7 sm:px-8 sm:pt-12">
      <section className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
        <div className="max-w-2xl"><h1 className="!text-[clamp(2.2rem,5vw,3.8rem)] !leading-[1.04] font-semibold tracking-[-0.045em]">{c.title}</h1>
          <p className="mt-3 max-w-[64ch] leading-relaxed text-[#485973]">{c.intro}</p></div>
        <a href={locale === 'en' ? '/autopost/studio' : '/autopost/studio?lang=' + locale}
          className={'inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#c8d4e5] bg-white px-4 text-sm font-semibold text-[#1d469e] hover:border-[#2854ec] ' + focus}>{c.signIn}<ArrowUpRight size={16} aria-hidden/></a>
      </section>
      {!plan ? <p role="status" className="min-h-60 text-[#526078]">{c.loading}</p> :
        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-7">
          <section aria-labelledby="demo-week" className="min-w-0 overflow-hidden rounded-3xl border border-[#d8e1ed] bg-white">
            <div className="bg-[#192d4a] px-4 py-5 text-white sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="demo-week" className="inline-flex items-center gap-2 !text-lg font-semibold"><CalendarDays aria-hidden size={20}/>{c.week}</h2>
                <span className="text-sm text-[#d6e3f6]">{c.range.replace('{start}', shortDate(dates[0])).replace('{end}', shortDate(dates[6]))}</span></div>
              <div role="group" aria-label={c.chooseDay} className="mt-4 grid grid-cols-7 gap-1">
                {dates.map((date,i) => <button key={i} type="button" onClick={() => startDay(i)} aria-pressed={day === i} aria-label={fullDate(date)}
                  className={'grid min-h-16 min-w-0 content-center justify-items-center rounded-xl px-0 py-1 focus-visible:outline-2 focus-visible:outline-white motion-safe:transition-colors ' + (day === i ? 'bg-white text-[#172d4a]' : 'text-white hover:bg-[#2d486e]')}>
                  <span className="text-xs capitalize">{weekday(date)}</span><span className="text-lg font-semibold tabular-nums">{date.getDate()}</span>
                  <span aria-hidden className={'h-1 w-1 rounded-full ' + (plan.entries.some(row=>row.day===i) ? day===i ? 'bg-[#2854ec]' : 'bg-[#a5c7ff]' : 'bg-transparent')}/>
                </button>)}
              </div>
            </div>
            <div className="px-4 py-5 sm:px-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h3 ref={dayTitle} tabIndex={-1} className={'rounded !text-lg font-semibold first-letter:uppercase ' + focus}>{fullDate(dates[day])}</h3>
                  <span className="inline-flex items-center gap-1 text-xs text-[#53637c]"><Clock3 size={14} aria-hidden/>{c.local}</span></div>
                <button type="button" aria-label={c.newVideo} title={c.newVideo} onClick={() => { startDay(day); formTitle.current?.focus(); }}
                  className={'grid size-11 shrink-0 place-items-center rounded-full bg-[#edf2ff] text-[#214bbb] hover:bg-[#dfe8ff] md:hidden ' + focus}><Plus size={20} aria-hidden/></button>
              </div>
              {rows.length ? <ul className="mt-3 divide-y divide-[#e2e8f0]">
                {rows.map(row => <li key={row.id}><button id={'demo-slot-' + row.id} type="button" onClick={() => edit(row)} aria-pressed={editing === row.id} aria-controls="demo-editor-form"
                  className={'group flex w-full items-center gap-3 rounded-lg py-3 text-left hover:bg-[#f5f7fd] aria-pressed:bg-[#edf2ff] ' + focus}>
                  <time dateTime={row.time} className="w-14 shrink-0 text-sm font-semibold tabular-nums text-[#435372]">{clock.format(new Date('2000-01-01T' + row.time + ':00Z'))}</time>
                  <img src={'/autopost/previews/' + row.clip + '.jpg'} width="52" height="68" alt="" className="h-[68px] w-[52px] shrink-0 rounded-lg object-cover"/>
                  <span className="min-w-0 flex-1"><strong className="block break-words font-semibold">{tr(row.clip)}</strong>
                    <span className="mt-1 block text-sm text-[#56647a]">{tr(sampleClips.find(clip=>clip.image===row.clip)!.channel)}</span></span>
                  <Pencil size={15} aria-hidden className="mr-1 shrink-0 text-[#607591] group-hover:text-[#244ab8]"/>
                </button></li>)}
              </ul> : <p className="mt-6 text-sm leading-relaxed text-[#526078]">{c.empty}</p>}
            </div>
          </section>
          <form id="demo-editor-form" onSubmit={save} aria-labelledby="demo-editor" className="min-w-0 rounded-3xl border border-[#d8e1ed] bg-white p-5 sm:p-6">
            <h2 id="demo-editor" ref={formTitle} tabIndex={-1} className={'mb-4 rounded !text-xl font-semibold ' + focus}>{editing === null ? c.newVideo : c.edit}</h2>
            <div className="grid grid-cols-[70px_minmax(0,1fr)] items-center gap-3.5 sm:grid-cols-[86px_minmax(0,1fr)]">
              <img src={'/autopost/previews/' + chosen.image + '.jpg'} width="86" height="116" alt="" className="aspect-[3/4] w-full rounded-xl object-cover"/>
              <div className="min-w-0"><label className="grid gap-1.5 text-sm font-semibold">{c.clip}
                <select className={control} value={draft.clip} onChange={e => updateDraft({ clip: e.target.value as SampleClip })}>
                  {sampleClips.map(clip=> <option key={clip.image} value={clip.image}>{tr(clip.image)}</option>)}
                </select></label>
                <p className="mt-2 break-words text-xs text-[#53637c]">{tr(chosen.channel)} · YouTube</p>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <label className="grid gap-1.5 text-sm font-semibold">{c.day}<select className={control} value={draft.day} onChange={e=>updateDraft({ day: Number(e.target.value) })}>
                {dates.map((date,i)=><option key={i} value={i}>{fullDate(date)}</option>)}</select></label>
              <label className="grid gap-1.5 text-sm font-semibold">{c.time}<input className={control} type="time" required value={draft.time} onChange={e=>updateDraft({ time: e.target.value })}/></label>
            </div>
            {error && <p role="alert" className="mt-4 rounded-lg bg-[#fff1ed] p-3 text-sm text-[#8b2d21]">{error}</p>}
            <button type="submit" className={'mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2854ec] px-4 font-semibold text-white hover:bg-[#2048c6] ' + focus}>
              {editing === null ? <Plus size={17} aria-hidden/> : <Check size={17} aria-hidden/>}{editing === null ? c.add : c.save}
            </button>
            {editing !== null && <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2">
              <button type="button" onClick={()=>startDay(day)} className={'min-h-11 rounded px-1 text-sm text-[#526078] hover:underline ' + focus}>{c.cancel}</button>
              <button type="button" onClick={remove} className={'inline-flex min-h-11 items-center gap-1.5 rounded px-1 text-sm font-semibold text-[#8a302a] hover:underline ' + focus}><Trash2 size={14} aria-hidden/>{c.remove}</button>
            </div>}
            <div role="status" aria-live="polite" className={notice ? 'mt-3 text-sm text-[#1c6146]' : ''}>{notice}</div>
          </form>
        </div>}
    </div>
  </main>;
}
