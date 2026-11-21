'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { StudioLanguage } from '../market-locales';
import { isStudioVideo, StudioError, studioRequest } from './studio-api';
import { storageFullMessage, useStudioUpload } from './useStudioUpload';

const labels = {
  en: ['Schedule a video','Video','Caption','Local time','Audience','Followers','Unlisted','Public','Prepare video','Confirm schedule','Processing. Check again to finish scheduling.','Scheduled','Choose a video and a time at least five minutes ahead.','Could not confirm this step. Try again.','Start again','Video description'],
  ru: ['Запланировать ролик','Видео','Текст поста','Местное время','Аудитория','Подписчики','Без показа в общих лентах','Все','Подготовить видео','Подтвердить расписание','Видео обрабатывается. Нажмите ещё раз, чтобы завершить планирование.','Запланировано','Выберите видео и время минимум на пять минут позже текущего.','Не удалось подтвердить действие. Повторите попытку.','Начать заново','Описание видео'],
  es: ['Programar vídeo','Vídeo','Texto','Hora local','Audiencia','Seguidores','Sin listar','Público','Preparar vídeo','Confirmar programación','Procesando. Vuelve a comprobar para terminar.','Programado','Elige un vídeo y una hora con al menos cinco minutos de margen.','No se pudo confirmar. Inténtalo de nuevo.','Volver a empezar','Descripción del vídeo'],
  'pt-br': ['Agendar vídeo','Vídeo','Texto','Hora local','Público','Seguidores','Não listado','Todos','Preparar vídeo','Confirmar agendamento','Processando. Verifique novamente para concluir.','Agendado','Escolha um vídeo e um horário com pelo menos cinco minutos de antecedência.','Não foi possível confirmar. Tente novamente.','Recomeçar','Descrição do vídeo'],
  de: ['Video planen','Video','Beitragstext','Ortszeit','Sichtbarkeit','Follower','Nicht gelistet','Öffentlich','Video vorbereiten','Planung bestätigen','Das Video wird verarbeitet. Prüfe es erneut, um die Planung abzuschließen.','Geplant','Wähle ein Video und einen Zeitpunkt mindestens fünf Minuten in der Zukunft.','Bestätigung fehlgeschlagen. Versuche es erneut.','Neu beginnen','Videobeschreibung'],
  fr: ['Programmer une vidéo','Vidéo','Texte','Heure locale','Audience','Abonnés','Non répertoriée','Tout le monde','Préparer la vidéo','Confirmer la programmation','Traitement en cours. Vérifiez à nouveau pour terminer.','Programmée','Choisissez une vidéo et un horaire au moins cinq minutes dans le futur.','Confirmation impossible. Réessayez.','Recommencer','Description de la vidéo'],
};

const cancellation = {
  en: ['Cancel scheduled video', 'Schedule cancelled', 'Cancellation unconfirmed. Check your Mastodon schedule.'],
  ru: ['Отменить запланированный ролик', 'Публикация отменена', 'Отмена не подтверждена. Проверьте расписание в Mastodon.'],
  es: ['Cancelar vídeo programado', 'Programación cancelada', 'Cancelación sin confirmar. Revisa la programación en Mastodon.'],
  'pt-br': ['Cancelar vídeo agendado', 'Agendamento cancelado', 'Cancelamento não confirmado. Confira o agendamento no Mastodon.'],
  de: ['Geplantes Video absagen', 'Planung aufgehoben', 'Aufhebung unbestätigt. Prüfe deine geplanten Beiträge auf Mastodon.'],
  fr: ['Annuler la vidéo programmée', 'Programmation annulée', 'Annulation non confirmée. Vérifiez vos publications programmées sur Mastodon.'],
};

export function MastodonComposer({accountId, lang}: {accountId:string; lang:StudioLanguage}) {
  const [title, video, caption, localTime, audience, followers, unlisted, everyone, prepare, confirm, processing, scheduled, invalid, failed, restart, alt] = labels[lang];
  const [ticket, setTicket] = useState('');
  const [cancelTicket, setCancelTicket] = useState('');
  const [cancelLabel, cancelled, unconfirmed] = cancellation[lang];
  const [receipt, setReceipt] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const storedVideo = useStudioUpload();
  const lock = useRef(false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const send = <T,>(payload: object) => studioRequest<T>('/mastodon/schedule', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || receipt) return;
    const fields = event.currentTarget;
    const form = new FormData(fields);
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!ticket) {
        const input = fields.elements.namedItem('video');
        const file = input instanceof HTMLInputElement ? input.files?.[0] : null;
        const when = new Date(String(form.get('when')));
        if (!(file instanceof File) || !isStudioVideo(file) || !Number.isFinite(when.getTime()) || when.getTime() < Date.now()+300_000) {
          setError(invalid);
          return;
        }
        const fileId = await storedVideo.upload(file, setProgress);
        const result = await send<{ticket:string}>({step:'prepare', accountId, fileId, when:when.toISOString(),
          caption:form.get('caption'), description:form.get('description'), visibility:form.get('visibility')});
        setTicket(result.ticket);
      } else {
        const result = await send<{status:'processing'} | {status:'scheduled'; scheduledAt:string; scheduledId:string; cancelTicket:string}>({
          step:'schedule', accountId, ticket, confirm:true,
        });
        if (result.status === 'processing') setMessage(processing);
        else {
          setCancelTicket(result.cancelTicket);
          setReceipt(scheduled+' · '+new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short',timeZone:zone}).format(new Date(result.scheduledAt))+' · #'+result.scheduledId);
        }
      }
    } catch (cause) {
      if (cause instanceof StudioError && cause.code === 'file_missing') storedVideo.clear();
      if (cause instanceof StudioError && ['expired','schedule_too_soon'].includes(cause.code)) {
        setTicket('');
        setError(invalid);
      } else setError(cause instanceof StudioError && cause.code==='storage_full' ? storageFullMessage[lang] : failed);
    } finally {
      lock.current = false;
      setBusy(false);
      setProgress(null);
    }
  }
  async function cancel() {
    if (lock.current || !cancelTicket) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await send<{status:string}>({step:'cancel', accountId, cancelTicket, confirm:true});
      if (result.status !== 'cancelled') throw new Error('Cancellation unconfirmed');
      setReceipt(cancelled);
      setCancelTicket('');
    } catch {
      setError(unconfirmed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const field = 'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base focus-visible:outline-blue-600';
  return <details className="mt-2 w-full"><summary className="cursor-pointer py-2 text-sm font-semibold text-blue-700">{title}</summary>
    <form className="grid gap-3 pb-3" onSubmit={submit}>
      <fieldset disabled={busy || !!ticket || !!receipt} className="grid gap-3 text-sm">
        <label>{video}<input name="video" className={field} type="file" accept=".mp4,.mov,.webm" required /></label>
        <label>{caption}<textarea name="caption" className={field} maxLength={500} /></label>
        <label>{alt}<input name="description" className={field} maxLength={1500} /></label>
        <label>{localTime} · {zone}<input name="when" className={field} type="datetime-local" required /></label>
        <label>{audience}<select name="visibility" className={field} defaultValue="private">
          <option value="private">{followers}</option><option value="unlisted">{unlisted}</option><option value="public">{everyone}</option>
        </select></label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <p role="status">{receipt || message || (progress === null ? '' : progress+'%')}</p>
      {!receipt && <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white disabled:opacity-50">{ticket ? confirm : prepare}</button>}
      {cancelTicket && <button type="button" disabled={busy} onClick={cancel} className="min-h-11 rounded-lg border border-slate-300 px-4">{cancelLabel}</button>}
      {receipt && <button type="reset" disabled={busy} onClick={()=>{storedVideo.clear();setTicket('');setReceipt('');setCancelTicket('');setError('');setMessage('');}}>{restart}</button>}
    </form></details>;
}
