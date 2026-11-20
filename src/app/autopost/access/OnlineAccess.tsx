'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ageAnswer, ageRegions, ageStatus } from '@/lib/autopost/online-age';
import copies from '@/lib/autopost/online-age-copy.json';
import regions from '@/lib/autopost/online-age-regions.json';
import { marketDemoPath, marketLang, marketPath, productName, type MarketLocale } from '../market-locales';

const field = 'min-h-12 w-full rounded-xl border border-[#aab7ca] bg-white px-3.5 text-base focus-visible:outline-2 focus-visible:outline-[#2854ec]';

export function OnlineAccess({ locale, accepted, ticket, signInTitle }: {
  locale: MarketLocale; accepted?: () => void; ticket?: string; signInTitle?: string;
}) {
  const key = locale === 'pt-br' ? 'pt-BR' : locale;
  const c = copies[key], names: Record<string,string> = regions[key];
  const [years,setYears] = useState(''), [region,setRegion] = useState('');
  const [denied,setDenied] = useState(false), [error,setError] = useState('');
  const [busy,setBusy] = useState(false), [done,setDone] = useState(false);
  const inFlight = useRef(false);
  const answer = ageAnswer(years,region);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (denied || inFlight.current) return;
    const status = ageStatus(answer);
    if (status === 'blocked') { setDenied(true); setError(c.denied); return; }
    if (status !== 'allowed') { setError(status === 'region' ? c.choose : c.invalid); return; }
    setError(''); setBusy(true); inFlight.current=true;
    try {
      const resp=await fetch('/api/v1/autopost-access',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...answer,...(ticket ? {ticket} : {})}),cache:'no-store'});
      if (!resp.ok) throw Error('Access not confirmed');
      if (accepted) accepted();
      else if (ticket) setDone(true);
      else if (window.location.pathname === '/autopost/access') window.location.assign('/autopost/studio?lang='+locale);
      else window.location.reload();
    } catch { setError(c.retry); }
    finally { inFlight.current=false;setBusy(false); }
  }
  return <main lang={marketLang(locale)} className="min-h-screen bg-[#f7f8fc] px-5 py-12 text-[#15203a] md:py-24">
    <section className="mx-auto max-w-md rounded-3xl border border-[#e1e6ef] bg-white p-6 sm:p-9">
      <a href={marketPath(locale)} className="inline-flex items-center gap-2.5 rounded-xl font-bold focus-visible:outline-2">
        <img src="/autopost/icon.png" alt="" width="38" height="38" className="rounded-xl" />{productName(locale)}</a>
      <h1 className="mt-6 !text-3xl font-semibold tracking-tight">{signInTitle || c.title}</h1>
      {done ? <p role="status" className="mt-5 leading-relaxed">{c.done}</p> : <>
        <p className="mt-4 leading-relaxed text-[#46546a]">{c.why}</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          {!denied && <label className="grid gap-1.5 text-sm font-semibold">{c.age}
            <input inputMode="numeric" autoComplete="off" maxLength={3} value={years} disabled={busy} onChange={e=>{setYears(e.target.value);setError('');}} className={field} />
          </label>}
          {!denied && answer.band>=13 && answer.band<16 && <label className="grid gap-1.5 text-sm font-semibold">{c.region}
            <select value={region} disabled={busy} onChange={e=>{setRegion(e.target.value);setError('');}} className={field}>
              <option value="">{c.choose}</option>
              {ageRegions.filter(k=>k!=='OTHER').sort((a,b)=>names[a].localeCompare(names[b], locale)).map(k=><option key={k} value={k}>{names[k]}</option>)}
              <option value="OTHER">{c.other}</option>
            </select></label>}
          {error && <p role="alert" className="text-sm text-[#942e30]">{error}</p>}
          {!denied && <button disabled={busy} type="submit" className="min-h-12 w-full rounded-xl bg-[#2854ec] px-4 font-semibold text-white disabled:opacity-60">{c.continue}</button>}
        </form>
      </>}
      <a href={marketDemoPath(locale)} className="mt-4 inline-flex min-h-11 items-center rounded text-sm font-semibold text-[#244ab8] underline underline-offset-2">{c.demo}</a>
    </section>
  </main>;
}
