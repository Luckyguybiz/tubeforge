'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useLocaleStore } from '@/stores/useLocaleStore';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

export function InstallStudio({ compactOnMobile = false, labels }: { compactOnMobile?: boolean; labels?: { install: string; manual: string } } = {}) {
  const t = useLocaleStore(state => state.t);
  const [offer, setOffer] = useState<InstallPrompt | null>(null);

  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const show = (event: Event) => {
      if (window.matchMedia('(display-mode: standalone)').matches) return;
      event.preventDefault();
      setManual(false);
      setOffer(event as InstallPrompt);
    };
    const clear = () => setOffer(null);
    window.addEventListener('beforeinstallprompt', show);
    window.addEventListener('appinstalled', clear);
    void navigator.serviceWorker.register('/autopost-worker.js', { scope: '/autopost' }).catch(clear);
    return () => {
      window.removeEventListener('beforeinstallprompt', show);
      window.removeEventListener('appinstalled', clear);
    };
  }, []);

  if (manual) return <span role="status" className="px-2 text-sm text-[#46546c]">{labels?.manual ?? t('autopost.manualInstall')}</span>;
  if (!offer) return null;
  return <button type="button" aria-label={labels?.install ?? t('autopost.installWeb')} title={labels?.install ?? t('autopost.installWeb')} onClick={() => {
    setOffer(null);
    void offer.prompt().catch(() => setManual(true));
  }} className="inline-flex min-h-11 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#214bbb] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#2854ec] md:justify-start">
    <Download aria-hidden size={16} /><span className={compactOnMobile ? 'hidden md:inline' : undefined}>{labels?.install ?? t('autopost.installWeb')}</span>
  </button>;
}
