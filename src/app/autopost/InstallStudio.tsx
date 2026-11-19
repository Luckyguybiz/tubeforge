'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { useLocaleStore } from '@/stores/useLocaleStore';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

type Guide = 'installSafari' | 'installFirefox' | 'manualInstall';
type InstallAction = { prompt: InstallPrompt } | { guide: Guide };

function browserGuide(): Guide | null {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios && /Version\/[\d.]+.*Safari\//.test(ua)) return 'installSafari';
  if (/Android/.test(ua) && /Firefox\//.test(ua)) return 'installFirefox';
  return null;
}

export function InstallStudio({ compactOnMobile = false, messages }: {
  compactOnMobile?: boolean;
  messages?: Record<string, string>;
}) {
  const t = useLocaleStore(state => state.t);
  const label = (key: string) => messages?.[key] ?? t('autopost.' + key);
  const [action, setAction] = useState<InstallAction | null>(null);
  const [guide, setGuide] = useState<Guide | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const mode = window.matchMedia('(display-mode: standalone)');
    let installed = mode.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    const menu = browserGuide();
    if (!installed && menu) setAction({ guide: menu });
    const show = (event: Event) => {
      if (installed) return;
      event.preventDefault();
      setAction({ prompt: event as InstallPrompt });
    };
    const clear = () => {
      installed = true;
      setGuide(null);
      setAction(null);
    };
    const updateMode = () => { if (mode.matches) clear(); };
    mode.addEventListener('change', updateMode);
    window.addEventListener('beforeinstallprompt', show);
    window.addEventListener('appinstalled', clear);
    void navigator.serviceWorker.register('/autopost-worker.js', { scope: '/autopost' }).catch(() => {
      // A browser can still add the site to the home screen without offline support.
    });
    return () => {
      mode.removeEventListener('change', updateMode);
      window.removeEventListener('beforeinstallprompt', show);
      window.removeEventListener('appinstalled', clear);
    };
  }, []);

  useEffect(() => {
    if (guide && !dialog.current?.open) dialog.current?.showModal();
  }, [guide]);

  if (!action) return null;
  const install = async () => {
    if ('guide' in action) { setGuide(action.guide); return; }
    setAction(null);
    try {
      await action.prompt.prompt();
    } catch {
      const instruction = browserGuide() ?? 'manualInstall';
      setAction({ guide: instruction });
      setGuide(instruction);
    }
  };
  return <>
    <button ref={trigger} type="button" aria-label={label('installWeb')} title={label('installWeb')}
      aria-haspopup={'guide' in action ? 'dialog' : undefined} onClick={install}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#214bbb] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#2854ec] md:justify-start">
      <Download aria-hidden size={16} /><span className={compactOnMobile ? 'hidden md:inline' : undefined}>{label('installWeb')}</span>
    </button>
    {guide && <dialog ref={dialog} aria-labelledby={titleId} onClose={() => {
      setGuide(null);
      trigger.current?.focus({ preventScroll: true });
    }} className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-2xl bg-white p-6 text-[#15203a] shadow-xl backdrop:bg-[#112244]/45">
      <h2 id={titleId} className="text-xl font-semibold">{label('installWeb')}</h2>
      <p className="my-4 text-sm leading-6 text-[#46546c]">{label(guide)}</p>
      <form method="dialog"><button className="min-h-11 rounded-lg bg-[#2854ec] px-5 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2">{label('installClose')}</button></form>
    </dialog>}
  </>;
}
