'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useLocaleStore } from '@/stores/useLocaleStore';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

export function InstallStudio() {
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

  if (manual) return <span role="status" className="px-2 text-sm text-[#46546c]">{t('autopost.manualInstall')}</span>;
  if (!offer) return null;
  return <button type="button" onClick={() => {
    setOffer(null);
    void offer.prompt().catch(() => setManual(true));
  }} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#214bbb] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#2854ec]">
    <Download aria-hidden size={16} />{t('autopost.installWeb')}
  </button>;
}
