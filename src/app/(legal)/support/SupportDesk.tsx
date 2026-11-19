'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Check, LoaderCircle, Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocaleStore } from '@/stores/useLocaleStore';
import { AUTOPOST_PRIVACY_EMAIL, AUTOPOST_SUPPORT_EMAIL } from '../autopost-copy';

import { isMarketLocale, marketLabels, marketLang, marketLocales, marketPath, productDocumentPath, productName, type MarketLocale } from '@/app/autopost/market-locales';
import { extraMarketCopy } from '@/app/autopost/market-copy/extra';

const topics = ['publishing', 'channels', 'access', 'delete-account', 'other'] as const;
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
const input = 'min-h-12 w-full rounded-xl border border-[#bfcadc] bg-white px-3.5 py-2.5 text-base text-[#15203a] outline-none transition-colors hover:border-[#8596b4] focus:border-[#2854ec] focus:ring-2 focus:ring-[#dbe5ff] motion-reduce:transition-none';
const button = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#2854ec] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#2048c6] disabled:opacity-65 motion-reduce:transition-none ' + focus;

export function SupportDesk({ initialLocale, initialLabels, initialTopic }: { initialLocale?: MarketLocale; initialLabels?: Record<string, string>; initialTopic?: 'delete-account' } = {}) {
  const store = useLocaleStore();
  const [choice, setChoice] = useState<MarketLocale>();
  const locale = choice ?? initialLocale ?? store.locale;
  const market = (!choice && initialLabels) || extraMarketCopy(locale);
  const t = (key: string) => market?.[key.slice('autopost.'.length)] ?? store.t(key);
  const tr = (key: string) => t('autopost.help.' + key);
  const setLocale = (value: string) => {
    if (!isMarketLocale(value)) return;
    setChoice(value);
    if (value === 'ru' || value === 'es' || value === 'en' || value === 'kk') store.setLocale(value);
    const url = new URL(window.location.href);
    url.searchParams.set('lang', value);
    window.history.replaceState(window.history.state, '', url.pathname + url.search);
  };
  const [sending, setSending] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState('');
  const [topic, setTopic] = useState<typeof topics[number]>(initialTopic ?? 'publishing');
  const deletion = topic === 'delete-account';
  const contactEmail = deletion ? AUTOPOST_PRIVACY_EMAIL : AUTOPOST_SUPPORT_EMAIL;
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const successTitle = useRef<HTMLHeadingElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const composeAgain = useRef(false);

  useEffect(() => {
    if (receipt) successTitle.current?.focus();
    else if (composeAgain.current) {
      emailInput.current?.focus();
      composeAgain.current = false;
    }
  }, [receipt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '').trim();
    if (!deletion && message.trim().length < 10) {
      setError('short');
      event.currentTarget.querySelector('textarea')?.focus();
      return;
    }
    pending.current = true;
    setSending(true);
    setError('');
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product: 'autopost', locale, email, website: data.get('website') || '',
          ...(deletion ? { topic: 'delete-account' } : { subject: tr(topic), message: message.trim() }) }),
      });
      if (response.status === 429) { setError('limit'); return; }
      if (!response.ok || (await response.json()).success !== true) { setError('failed'); return; }
      setReceipt(email);
      setMessage('');
    } catch {
      setError('failed');
    } finally {
      pending.current = false;
      setSending(false);
    }
  }

  return (
    <main lang={marketLang(locale)} className="autopost-help min-h-dvh bg-[#f4f6fa] text-[#15203a] selection:bg-[#dbe5ff]">
      <header className="border-b border-[#dce2ec] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-10">
          <Link href={marketPath(locale)} className={'inline-flex items-center gap-3 rounded-lg font-bold ' + focus}>
            <Image src="/autopost/icon.png" alt="" width={36} height={36} className="rounded-[10px]" />{productName(locale)}
          </Link>
          <select aria-label={t('autopost.language')} value={locale} onChange={(event) => setLocale(event.target.value)} className={'min-h-11 rounded-xl border border-[#cbd4e2] bg-white px-3 text-sm ' + focus}>
            {marketLocales.map(code => <option key={code} value={code}>{marketLabels[code]}</option>)}
          </select>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl items-start gap-7 px-5 py-8 sm:px-10 sm:py-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)] lg:gap-16 lg:py-16">
        <div>
          <Link href={locale === 'en' ? '/autopost/studio' : '/autopost/studio?lang=' + locale} className={'inline-flex min-h-10 items-center gap-2 rounded text-sm font-semibold text-[#3e526f] hover:text-[#2048c6] ' + focus}><ArrowLeft size={16} aria-hidden />{tr('studio')}</Link>
          <h1 className="mt-3 !text-[clamp(2.65rem,5.1vw,4.7rem)] !leading-[1.04] font-semibold tracking-[-0.055em]">{tr('title')}</h1>
          <p className="mt-4 max-w-sm leading-relaxed text-[#46546c]">{tr('intro')}</p>
        </div>
        <section aria-labelledby="compose-heading" className="min-w-0 rounded-3xl bg-white p-5 sm:p-8 lg:p-10">
          {receipt ? <div className="support-receipt py-3">
            <Check size={36} className="mb-5 text-[#197148]" aria-hidden />
            <h2 id="compose-heading" ref={successTitle} tabIndex={-1} className="!text-2xl font-semibold tracking-tight outline-none">{tr('received')}</h2>
            <p className="mt-3 break-words text-[#46546c]">{tr('reply')} <strong className="text-[#15203a]">{receipt}</strong></p>
            {deletion && <p className="mt-3 text-sm text-[#46546c]">{tr('verifyDeletion')}</p>}
            <button type="button" className={'mt-6 ' + button} onClick={() => { composeAgain.current = true; setTopic(initialTopic ?? 'publishing'); setReceipt(''); }}>{tr('again')}</button>
          </div> : <>
            <h2 id="compose-heading" className="!text-2xl font-semibold tracking-tight">{tr('compose')}</h2>
            <form onSubmit={submit} aria-busy={sending} className="mt-6">
              <fieldset disabled={sending} className="grid min-w-0 gap-5 border-0 p-0">
                <label className="grid gap-2 text-sm font-semibold">{tr(deletion ? 'accountEmail' : 'email')}
                  <input ref={emailInput} className={input} type="email" name="email" autoComplete="email" required maxLength={320} />
                </label>
                <label className="grid gap-2 text-sm font-semibold">{tr('topic')}
                  <select value={topic} onChange={event => { setTopic(event.target.value as typeof topic); setError(''); }} className={input}>
                    {topics.map(value => <option key={value} value={value}>{value === 'delete-account' ? t('autopost.delete') : tr(value)}</option>)}
                  </select>
                </label>
                {!deletion && <label className="grid gap-2 text-sm font-semibold">{tr('message')}
                  <textarea required name="message" rows={5} minLength={10} maxLength={5000} value={message} aria-describedby="support-note" onChange={event => { setMessage(event.target.value); if (error === 'short') setError(''); }} className={input + ' resize-y font-normal'} />
                </label>}
                <p id="support-note" className="text-sm leading-relaxed text-[#526079]">{tr(deletion ? 'verifyDeletion' : 'note')}</p>
                <div hidden aria-hidden="true"><input type="text" name="website" tabIndex={-1} autoComplete="off" aria-label="Website" /></div>
                {error && <p role="alert" className="rounded-xl bg-[#fff0ee] px-4 py-3 text-sm text-[#8b2733]">{tr(error)}</p>}
                <button type="submit" className={button + ' sm:justify-self-start'}>{sending ? <LoaderCircle aria-hidden size={17} className="motion-safe:animate-spin" /> : <Send aria-hidden size={17} />}{sending ? tr('sending') : deletion ? t('autopost.requestDeletion') : tr('send')}</button>
              </fieldset>
            </form>
          </>}
          <div className="mt-7 border-t border-[#e1e6ef] pt-5 text-sm leading-relaxed text-[#526079]">
            {tr('direct')} <a href={'mailto:' + contactEmail} className={'inline-flex items-center gap-1 rounded font-medium text-[#214bbb] underline underline-offset-2 ' + focus}>{contactEmail}<ArrowUpRight size={14} aria-hidden /></a>
          </div>
        </section>
        <nav aria-label={t('autopost.documents')} className="flex flex-wrap gap-x-5 gap-y-3 text-sm text-[#46546c] lg:col-span-2">
          {([['privacy', productDocumentPath(locale, 'privacy')], ['terms', productDocumentPath(locale, 'terms')], ['delete', productDocumentPath(locale, 'delete-account')]] as const).map(([key, url]) => <a key={key} href={url} className={'rounded underline underline-offset-4 ' + focus}>{t('autopost.' + key)}</a>)}
        </nav>
      </div>
    </main>
  );
}
