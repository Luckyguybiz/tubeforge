'use client';
import type { StudioLanguage } from '../market-locales';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

const closeLabel: Record<StudioLanguage, string> = {
  ru: 'Закрыть', en: 'Close', es: 'Cerrar', 'pt-br': 'Fechar', de: 'Schließen', fr: 'Fermer',
};
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec]';

/**
 * Channels open beside the schedule instead of replacing it: a panel on the right on a computer,
 * the whole screen on a phone. Closing returns to the same week, tab and filters.
 * A native modal dialog, like the other studio dialogs, so the schedule editor and confirmations
 * opened from inside it stack above it.
 */
export function ChannelsSheet({ lang, title, onClose, children }: {
  lang: StudioLanguage; title: string; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={dialog} lang={lang} aria-labelledby="studio-channels-sheet-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    className="studio-compose studio-sheet fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain border-0 bg-[#f2f4f8] p-0 text-[#15203a] shadow-2xl sm:w-[min(560px,100vw)] sm:rounded-l-2xl">
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#dfe5ef] bg-[#f9fafc]/95 px-4 py-3 backdrop-blur sm:px-5">
      <h2 id="studio-channels-sheet-title" className="!text-xl font-semibold tracking-tight">{title}</h2>
      <button type="button" aria-label={closeLabel[lang]} onClick={onClose}
        className={'grid size-10 shrink-0 place-items-center rounded-lg text-[#485a74] hover:bg-white hover:text-[#15203a] ' + focus}><X size={20} aria-hidden /></button>
    </header>
    <div className="px-3 pb-10 pt-1 sm:px-4">{children}</div>
  </dialog>;
}
