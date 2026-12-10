'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { StudioLanguage } from '../market-locales';
import { isStudioVideo, StudioError, studioRequest } from './studio-api';
import { storageFullMessage, useStudioUpload } from './useStudioUpload';
import { changeScheduled, readScheduled, type ScheduledVideo } from './mastodon-scheduled';

const labels = {
  en: ['Schedule a video','Video','Caption','Local time','Audience','Followers','Unlisted','Public','Prepare video','Confirm schedule','Processing. Check again to finish scheduling.','Scheduled','Choose a video and a time at least five minutes ahead.','Could not confirm this step. Try again.','Start again','Video description'],
  ru: ['Запланировать ролик','Видео','Текст поста','Местное время','Аудитория','Подписчики','Без показа в общих лентах','Все','Подготовить видео','Подтвердить расписание','Видео обрабатывается. Нажмите ещё раз, чтобы завершить планирование.','Запланировано','Выберите видео и время минимум на пять минут позже текущего.','Не удалось подтвердить действие. Повторите попытку.','Начать заново','Описание видео'],
  es: ['Programar vídeo','Vídeo','Texto','Hora local','Audiencia','Seguidores','Sin listar','Público','Preparar vídeo','Confirmar programación','Procesando. Vuelve a comprobar para terminar.','Programado','Elige un vídeo y una hora con al menos cinco minutos de margen.','No se pudo confirmar. Inténtalo de nuevo.','Volver a empezar','Descripción del vídeo'],
  'pt-br': ['Agendar vídeo','Vídeo','Texto','Hora local','Público','Seguidores','Não listado','Todos','Preparar vídeo','Confirmar agendamento','Processando. Verifique novamente para concluir.','Agendado','Escolha um vídeo e um horário com pelo menos cinco minutos de antecedência.','Não foi possível confirmar. Tente novamente.','Recomeçar','Descrição do vídeo'],
  de: ['Video planen','Video','Beitragstext','Ortszeit','Sichtbarkeit','Follower','Nicht gelistet','Öffentlich','Video vorbereiten','Planung bestätigen','Das Video wird verarbeitet. Prüfe es erneut, um die Planung abzuschließen.','Geplant','Wähle ein Video und einen Zeitpunkt mindestens fünf Minuten in der Zukunft.','Bestätigung fehlgeschlagen. Versuche es erneut.','Neu beginnen','Videobeschreibung'],
  fr: ['Programmer une vidéo','Vidéo','Texte','Heure locale','Audience','Abonnés','Non répertoriée','Tout le monde','Préparer la vidéo','Confirmer la programmation','Traitement en cours. Vérifiez à nouveau pour terminer.','Programmée','Choisissez une vidéo et un horaire au moins cinq minutes dans le futur.','Confirmation impossible. Réessayez.','Recommencer','Description de la vidéo'],
};

const cancellation = {
  en: ['Cancel scheduled video', 'Schedule cancelled', 'Cancellation unconfirmed. Check your Mastodon schedule.', 'This list is kept in this browser. A video scheduled from another device is cancelled on mastodon.social.'],
  ru: ['Отменить запланированный ролик', 'Публикация отменена', 'Отмена не подтверждена. Проверьте расписание в Mastodon.', 'Список хранится в этом браузере. Ролик, запланированный с другого устройства, отменяется в самом mastodon.social.'],
  es: ['Cancelar vídeo programado', 'Programación cancelada', 'Cancelación sin confirmar. Revisa la programación en Mastodon.', 'Esta lista se guarda en este navegador. Un vídeo programado desde otro dispositivo se cancela en mastodon.social.'],
  'pt-br': ['Cancelar vídeo agendado', 'Agendamento cancelado', 'Cancelamento não confirmado. Confira o agendamento no Mastodon.', 'Esta lista fica guardada neste navegador. Um vídeo agendado em outro dispositivo é cancelado no mastodon.social.'],
  de: ['Geplantes Video absagen', 'Planung aufgehoben', 'Aufhebung unbestätigt. Prüfe deine geplanten Beiträge auf Mastodon.', 'Diese Liste wird in diesem Browser gespeichert. Ein auf einem anderen Gerät geplantes Video sagst du auf mastodon.social ab.'],
  fr: ['Annuler la vidéo programmée', 'Programmation annulée', 'Annulation non confirmée. Vérifiez vos publications programmées sur Mastodon.', 'Cette liste est conservée dans ce navigateur. Une vidéo programmée depuis un autre appareil s’annule sur mastodon.social.'],
};

export function MastodonComposer({accountId, lang}: {accountId:string; lang:StudioLanguage}) {
  const [title, video, caption, localTime, audience, followers, unlisted, everyone, prepare, confirm, processing, scheduled, invalid, failed, restart, alt] = labels[lang];
  const [ticket, setTicket] = useState('');
  const [cancelTicket, setCancelTicket] = useState('');
  const [cancelLabel, cancelled, unconfirmed, keptHere] = cancellation[lang];
  const [receipt, setReceipt] = useState('');
  const [currentId, setCurrentId] = useState('');
  const [waiting, setWaiting] = useState<ScheduledVideo[]>([]);
  const [listNote, setListNote] = useState('');
  const [listError, setListError] = useState('');
  const listId = useId();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const storedVideo = useStudioUpload();
  const lock = useRef(false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const showTime = (iso: string) => new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short',timeZone:zone}).format(new Date(iso));
  // The schedule lives on mastodon.social. This browser keeps the cancellation receipts, so a reload does not lose them.
  useEffect(() => { setWaiting(readScheduled(accountId)); }, [accountId]);
  // The video whose receipt is on screen has its own button; the list holds the others.
  const others = waiting.filter(item => item.scheduledId !== currentId);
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
          setCurrentId(result.scheduledId);
          setWaiting(changeScheduled(accountId, waiting, videos => [...videos.filter(item => item.scheduledId !== result.scheduledId),
            {scheduledId:result.scheduledId, scheduledAt:result.scheduledAt, cancelTicket:result.cancelTicket}]));
          setReceipt(scheduled+' · '+showTime(result.scheduledAt)+' · #'+result.scheduledId);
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
  async function cancel(target: {scheduledId:string; cancelTicket:string}, done: () => void, refused: (text: string) => void) {
    if (lock.current || !target.cancelTicket) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setListError('');
    setListNote('');
    const forget = () => setWaiting(changeScheduled(accountId, waiting, videos => videos.filter(item => item.scheduledId !== target.scheduledId)));
    try {
      const result = await send<{status:string}>({step:'cancel', accountId, cancelTicket:target.cancelTicket, confirm:true});
      if (result.status !== 'cancelled') throw new Error('Cancellation unconfirmed');
      forget();
      done();
    } catch (cause) {
      // A receipt this profile cannot open will never work here: it leaves the list, the video stays on Mastodon.
      if ((cause as {code?: unknown} | null)?.code === 'invalid_ticket') forget();
      refused(unconfirmed);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const field = 'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base focus-visible:outline-blue-600';
  return <div className="mt-2 w-full"><details className="w-full"><summary className="cursor-pointer py-2 text-sm font-semibold text-blue-700">{title}</summary>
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
      {cancelTicket && <button type="button" disabled={busy} onClick={() => void cancel({scheduledId:currentId, cancelTicket}, () => { setReceipt(cancelled); setCancelTicket(''); setCurrentId(''); }, setError)} className="min-h-11 rounded-lg border border-slate-300 px-4">{cancelLabel}</button>}
      {receipt && <button type="reset" disabled={busy} onClick={()=>{storedVideo.clear();setTicket('');setReceipt('');setCancelTicket('');setCurrentId('');setError('');setMessage('');}}>{restart}</button>}
    </form></details>
    {others.length > 0 && <section aria-labelledby={listId} className="grid gap-2 pb-3 text-sm">
      <p id={listId} className="font-semibold">{scheduled}</p>
      <ul className="grid gap-2">{others.map(item => <li key={item.scheduledId} className="flex flex-wrap items-center justify-between gap-2">
        <span id={listId+item.scheduledId}>{showTime(item.scheduledAt)} · #{item.scheduledId}</span>
        <button type="button" disabled={busy} aria-describedby={listId+item.scheduledId}
          onClick={() => void cancel(item, () => setListNote(cancelled+' · '+showTime(item.scheduledAt)), setListError)}
          className="min-h-11 rounded-lg border border-slate-300 px-4">{cancelLabel}</button>
      </li>)}</ul>
      <p className="text-[#526078]">{keptHere}</p>
    </section>}
    {listError && <p role="alert" className="text-sm">{listError}</p>}
    <p role="status" className="text-sm">{listNote}</p>
  </div>;
}
