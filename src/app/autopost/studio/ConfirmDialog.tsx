'use client';
import { useEffect, useRef } from 'react';
import type { StudioLanguage } from '../market-locales';

const cancelCopy: Record<StudioLanguage, string> = {
  ru: 'Отмена', en: 'Cancel', es: 'Cancelar', 'pt-br': 'Cancelar', de: 'Abbrechen', fr: 'Annuler',
};
const secondary = 'min-h-10 rounded-lg border border-[#dbe2ef] bg-white px-4 text-sm font-semibold text-[#15203a] hover:bg-[#f0f4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec]';
const danger = 'min-h-10 rounded-lg bg-[#b42335] px-4 text-sm font-semibold text-white hover:bg-[#9f1d2c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b42335]';

/** Splits "Question? Details." into a heading and a body, so one translated string serves both. */
export function splitQuestion(text: string): [string, string] {
  const end = text.indexOf('?');
  if (end < 0) return [text, ''];
  return [text.slice(0, end + 1).trim(), text.slice(end + 1).trim()];
}

/** In-page confirmation for destructive studio actions, used instead of the browser's confirm(). */
export function ConfirmDialog({ lang, text, confirmLabel, onConfirm, onClose }: {
  lang: StudioLanguage; text: string; confirmLabel: string; onConfirm: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  const [title, body] = splitQuestion(text);
  return <dialog ref={dialog} lang={lang} role="alertdialog" aria-labelledby="studio-confirm-title" aria-describedby={body ? 'studio-confirm-body' : undefined}
    onCancel={event => { event.preventDefault(); onClose(); }}
    className="studio-compose fixed inset-0 m-auto w-[min(92vw,440px)] max-w-none rounded-2xl border-0 bg-white p-6 text-[#15203a] shadow-xl backdrop:bg-[#0b1220]/40">
    <h2 id="studio-confirm-title" className="!text-lg font-semibold tracking-tight">{title}</h2>
    {body && <p id="studio-confirm-body" className="mt-2 text-sm leading-relaxed text-[#526078]">{body}</p>}
    <div className="mt-6 flex flex-wrap justify-end gap-2">
      <button type="button" autoFocus onClick={onClose} className={secondary}>{cancelCopy[lang]}</button>
      <button type="button" onClick={onConfirm} className={danger}>{confirmLabel}</button>
    </div>
  </dialog>;
}
