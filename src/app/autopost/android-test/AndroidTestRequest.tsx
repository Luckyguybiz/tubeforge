'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Smartphone } from 'lucide-react';
import { useLocaleStore } from '@/stores/useLocaleStore';
import { StudioError, studioRequest } from '../studio/studio-api';
import { signOutForAndroidTest } from './actions';

import { marketLabels, marketLang, marketLocales, marketPath, productDocumentPath, productName, type MarketLocale } from '../market-locales';

type Account = { email: string; tag: string; requested: boolean };
type InitialCopy = { locale: MarketLocale; labels: Record<string, string> };
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
const primary = 'inline-flex min-h-12 items-center justify-center rounded-xl bg-[#2854ec] px-5 text-sm font-semibold text-white hover:bg-[#2048c6] disabled:cursor-default disabled:bg-[#d8e1f6] disabled:text-[#475d85] ' + focus;

export function AndroidTestRequest({ account, loadError, initial }: { account: Account | null; loadError?: 'failure' | 'noEmail'; initial?: InitialCopy }) {
  const store = useLocaleStore();
  const locale = initial?.locale ?? store.locale;
  const t = (key: string) => initial?.labels[key] || store.t(key);
  const tr = (key: string) => t('autopost.androidTest.' + key);
  const destination = '/autopost/android-test' + (initial || locale !== 'en' ? '?lang=' + locale : '');
  const login = '/autopost/login?callbackUrl=' + encodeURIComponent(destination);
  const remember = (value: MarketLocale) => {
    if (value === 'ru' || value === 'en' || value === 'kk' || value === 'es') store.setLocale(value);
  };
  const chooseLanguage = (value: MarketLocale) => {
    remember(value);
    window.location.assign('/autopost/android-test?lang=' + value);
  };
  const [requested, setRequested] = useState(account?.requested ?? false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const sending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (message) heading.current?.focus(); }, [message]);
  useEffect(() => {
    const refresh = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pageshow', refresh);
    return () => window.removeEventListener('pageshow', refresh);
  }, []);

  async function switchAccount() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      await signOutForAndroidTest();
      window.location.assign(destination);
    } catch {
      sending.current = false;
      setBusy(false);
      setError('switchFailure');
    }
  }

  async function change(action: 'request' | 'withdraw') {
    if (!account || sending.current || (action === 'request' && !consent)) return;
    sending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await studioRequest<{ requested: boolean }>('/android-test', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, tag: account.tag, locale, ...(action === 'request' ? { consent: true } : {}) }),
      });
      setRequested(result.requested);
      setConsent(false);
      setMessage(result.requested ? 'saved' : 'withdrawn');
    } catch (e) {
      if (e instanceof StudioError && e.code === 'unauthorized') { window.location.assign(login); return; }
      setError(e instanceof StudioError && e.code === 'account_changed' ? 'changed' : e instanceof StudioError && e.code === 'rate_limited' ? 'rate' : 'failure');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <main lang={marketLang(locale)} className="min-h-dvh bg-[#f4f6fa] text-[#15203a] [color-scheme:light]">
    <header className="border-b border-[#dce2ec] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4 sm:px-10">
      <Link href={marketPath(locale)} onClick={() => remember(locale)} className={'inline-flex items-center gap-3 rounded-lg font-bold ' + focus}><Image src="/autopost/icon.png" alt="" width={36} height={36} className="rounded-[10px]" />{productName(locale)}</Link>
      <select aria-label={t('autopost.language')} value={locale} onChange={e => chooseLanguage(e.target.value as MarketLocale)} className={'min-h-11 rounded-xl border border-[#cbd4e2] bg-white px-3 text-sm ' + focus}>
        {marketLocales.map(code => <option key={code} value={code}>{marketLabels[code]}</option>)}
      </select>
    </div></header>
    <div className="mx-auto grid max-w-6xl items-start gap-8 px-5 py-8 sm:px-10 lg:grid-cols-[1fr_1fr] lg:gap-14 lg:py-16">
      <div>
        <Link href={marketPath(locale)} onClick={() => remember(locale)} className={'inline-flex min-h-10 items-center gap-2 rounded text-sm font-semibold text-[#425675] ' + focus}><ArrowLeft size={16} aria-hidden />{tr('back')}</Link>
        <h1 className="mt-4 !text-[clamp(2.5rem,4.7vw,4.3rem)] !leading-[1.07] font-semibold tracking-[-0.045em]">{tr('title')}</h1>
        <p className="mt-5 max-w-lg text-base leading-relaxed text-[#46546c]">{tr('intro')}</p>
      </div>
      <section aria-labelledby="test-request-heading" className="min-w-0 rounded-3xl bg-white p-6 sm:p-8">
        {requested ? <Check className="mb-4 text-[#187049]" aria-hidden size={30} /> : <Smartphone className="mb-4 text-[#2854ec]" aria-hidden size={28} />}
        <h2 ref={heading} tabIndex={-1} id="test-request-heading" className="!text-2xl font-semibold tracking-tight">{tr(requested ? 'saved' : 'request')}</h2>
        {loadError ? <div className="mt-4 space-y-3">
          <p role="alert" className="text-sm text-[#714238]">{tr(loadError)}</p>
          {loadError === 'noEmail' ? <Link href={locale === 'en' ? '/support' : '/support?lang=' + locale} className={primary}>{t('autopost.support')}</Link> : <button type="button" onClick={() => window.location.reload()} className={primary}>{tr('refresh')}</button>}
        </div> : account ? <>
          <p className="mt-4 text-sm text-[#526079]">{tr('account')}</p><p className="mt-1 break-all font-semibold">{account.email}</p>
          {requested ? <><p className="mt-4 text-sm leading-relaxed text-[#46546c]">{tr('next')}</p>
            <button type="button" disabled={busy} onClick={() => void change('withdraw')} className={'mt-4 min-h-11 rounded px-1 text-sm font-semibold text-[#214bbb] underline underline-offset-4 ' + focus}>{tr(busy ? 'saving' : 'withdraw')}</button></>
            : <form className="mt-5" onSubmit={e => { e.preventDefault(); void change('request'); }}>
              <label className="flex items-start gap-3 text-sm leading-relaxed"><input type="checkbox" disabled={busy} required checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-1 size-4 shrink-0 accent-[#2854ec]" />{tr('consent')}</label>
              <button type="submit" disabled={busy || !consent} className={'mt-5 ' + primary}>{tr(busy ? 'saving' : 'send')}</button>
            </form>}
        </> : <><p className="mt-3 text-sm leading-relaxed text-[#46546c]">{tr('signinHint')}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href={login + '&register=1'} onClick={() => remember(locale)} className={primary}>{tr('register')}</Link>
            <Link href={login} onClick={() => remember(locale)} className={'inline-flex min-h-11 items-center rounded text-sm font-semibold text-[#214bbb] underline underline-offset-4 ' + focus}>{tr('signIn')}</Link>
          </div></>}
        {((account && !requested) || loadError === 'noEmail') && <button type="button" disabled={busy} onClick={() => void switchAccount()}
          className={'mt-3 min-h-11 rounded px-1 text-sm font-semibold text-[#214bbb] underline underline-offset-4 ' + focus}>{tr('switchAccount')}</button>}
        {message && <p role="status" className={requested ? 'sr-only' : 'mt-3 text-sm text-[#176644]'}>{tr(message)}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff0ee] p-3 text-sm text-[#8b2733]">{tr(error)}</p>}
        <p className="mt-6 border-t border-[#e0e6ef] pt-4 text-sm leading-relaxed text-[#526079]">{tr('terms')} <Link href={productDocumentPath(locale, 'privacy')} className={'rounded text-[#214bbb] underline ' + focus}>{t('autopost.privacy')}</Link></p>
      </section>
    </div>
  </main>;
}
