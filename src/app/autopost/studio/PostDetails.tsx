'use client';
import type { StudioLanguage } from '../market-locales';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { MobilePost } from '@/lib/autopost/present';
import { StudioError, studioRequest } from './studio-api';

const labels = {
  ru: {
    lostAccess: "Доступ к каналу утрачен. Подключите тот же канал ещё раз, затем проверьте расписание ролика.", openChannels: "Открыть каналы",
    quotaNext: "Дневная квота YouTube исчерпана. Ролик в очереди. Следующая попытка",
    quotaUnscheduled: "Дневная квота YouTube исчерпана. Ролик в очереди без времени. Проверьте расписание канала и выберите свободный слот.",
    quotaStopped: "YouTube отклонил загрузку из-за квоты. Автоматический повтор остановлен. Проверьте квоту перед новой отправкой.",
    privateOnly: "Пока TikTok не завершил проверку, видео можно публиковать только как приватные. Сделайте аккаунт TikTok закрытым и выберите видимость «Только я».",
    retry: "Повторить публикацию", queue: "Вернуть ролик в очередь", retryPrompt: "Ролик будет отправлен по расписанию канала с прежними настройками видимости.",
    fallbackTitle: 'Ролик', close: 'Закрыть', change: 'Перенести', date: 'Новая дата', time: 'Время',
    save: 'Сохранить время', cancel: 'Снять с публикации', confirm: 'Снять ролик', back: 'Назад',
    prompt: 'Ролик останется в истории. Задание больше не отправится на публикацию.',
    changed: 'Задание изменилось. Откройте карточку снова, чтобы увидеть актуальный статус.',
    conflict: 'Это время недоступно по правилам канала. Выберите другой слот.',
    future: 'Укажите дату и время не раньше чем через 15 минут.',
    unavailable: 'Публикация на этой площадке пока недоступна для аккаунта.',
    failure: 'Не удалось подтвердить изменение. Обновите очередь, чтобы проверить результат.',
    pending: 'Сохраняем', zone: 'Часовой пояс',
  },
  en: {
    lostAccess: "Channel access was lost. Reconnect the same channel, then check the schedule for this video.", openChannels: "Open channels",
    quotaNext: "The daily YouTube quota has been reached. Your video is queued. Next attempt",
    quotaUnscheduled: "The daily YouTube quota has been reached. Your video is queued without a time. Check the channel schedule and choose an available slot.",
    quotaStopped: "YouTube rejected the upload because of its quota. Automatic retries have stopped. Check the quota before sending again.",
    privateOnly: "Until TikTok finishes its review, videos can only be posted as private. Make the TikTok account private and choose Only me.",
    retry: "Retry publication", queue: "Return video to queue", retryPrompt: "The video will use the channel schedule and its original visibility settings.",
    fallbackTitle: 'Video', close: 'Close', change: 'Reschedule', date: 'New date', time: 'Time',
    save: 'Save time', cancel: 'Cancel publication', confirm: 'Cancel video', back: 'Back',
    prompt: 'The video will stay in your history. The queue will stop sending it for publication.',
    changed: 'The job changed. Reopen its details to see the current status.',
    conflict: 'This time conflicts with the channel schedule. Choose a different slot.',
    future: 'Choose a time at least 15 minutes in the future.',
    unavailable: 'Publishing to this network is unavailable for this account.',
    failure: 'Could not confirm the change. Refresh the queue to check the result.',
    pending: 'Saving', zone: 'Time zone',
  },
  es: {
    lostAccess: "Se perdió el acceso al canal. Vuelve a conectar el mismo canal y consulta el horario del vídeo.", openChannels: "Abrir canales",
    quotaNext: "Se alcanzó la cuota diaria de YouTube. El vídeo sigue en la cola. Próximo intento",
    quotaUnscheduled: "Se alcanzó la cuota diaria de YouTube. El vídeo sigue en la cola sin hora asignada. Revisa el calendario del canal y elige un horario disponible.",
    quotaStopped: "YouTube rechazó la subida por falta de cuota. Los reintentos automáticos se han detenido. Comprueba la cuota antes de volver a enviar el vídeo.",
    privateOnly: "Hasta que TikTok termine su revisión, los vídeos solo se pueden publicar como privados. Configura la cuenta de TikTok como privada y elige Solo yo.",
    retry: "Reintentar publicación", queue: "Volver a poner el vídeo en la cola", retryPrompt: "Se usarán el horario del canal y la visibilidad original del vídeo.",
    fallbackTitle: "Vídeo", close: "Cerrar", change: "Reprogramar", date: "Nueva fecha", time: "Hora",
    save: "Guardar horario", cancel: "Cancelar publicación", confirm: "Cancelar vídeo", back: "Volver",
    prompt: "El vídeo seguirá en el historial y se detendrá su envío para publicación.",
    changed: "La publicación cambió. Vuelve a abrir sus detalles para ver el estado actual.",
    conflict: "El horario entra en conflicto con el calendario del canal. Elige otro.",
    future: "Elige una hora al menos 15 minutos posterior a la actual.",
    unavailable: "Esta cuenta no puede publicar en esa red.",
    failure: "No se pudo confirmar el cambio. Actualiza la cola para comprobar el resultado.",
    pending: "Guardando", zone: "Zona horaria",
  },
  "pt-br": {
    lostAccess: "O acesso ao canal foi perdido. Reconecte o mesmo canal e confira a programação do vídeo.", openChannels: "Abrir canais",
    quotaNext: "A cota diária do YouTube foi atingida. O vídeo está na fila. Próxima tentativa",
    quotaUnscheduled: "A cota diária do YouTube foi atingida. O vídeo está na fila sem horário. Confira a agenda do canal e escolha um horário disponível.",
    quotaStopped: "O YouTube recusou o envio por falta de cota. As tentativas automáticas terminaram. Confira a cota antes de enviar o vídeo novamente.",
    privateOnly: "Até o TikTok concluir a revisão, os vídeos só podem ser publicados como privados. Torne a conta do TikTok privada e selecione Somente eu.",
    retry: "Tentar publicar novamente", queue: "Voltar para a fila", retryPrompt: "O vídeo seguirá a programação do canal com a visibilidade original.",
    fallbackTitle: "Vídeo", close: "Fechar", change: "Reagendar", date: "Nova data", time: "Horário",
    save: "Salvar horário", cancel: "Cancelar publicação", confirm: "Cancelar vídeo", back: "Voltar",
    prompt: "O vídeo ficará no histórico e deixará de ser enviado para publicação.",
    changed: "A publicação mudou. Reabra os detalhes para ver o status atual.",
    conflict: "O horário entra em conflito com a agenda do canal. Escolha outro.",
    future: "Escolha um horário pelo menos 15 minutos à frente.",
    unavailable: "Esta conta não pode publicar nessa rede.",
    failure: "Não foi possível confirmar a alteração. Atualize a fila para conferir o resultado.",
    pending: "Salvando", zone: "Fuso horário",
  },
  de: {
    lostAccess: "Der Zugriff auf den Kanal ist abgelaufen. Verbinde denselben Kanal erneut und prüfe den Termin für das Video.", openChannels: "Kanäle öffnen",
    quotaNext: "Das Tageskontingent für YouTube ist ausgeschöpft. Das Video wartet in der Warteschlange. Nächster Versuch",
    quotaUnscheduled: "Das Tageskontingent für YouTube ist ausgeschöpft. Für das Video ist kein Termin geplant. Prüfe den Kanalzeitplan und wähle einen freien Termin.",
    quotaStopped: "YouTube hat den Upload wegen des Kontingents abgelehnt. Die automatischen Versuche sind beendet. Prüfe das Kontingent vor dem erneuten Senden.",
    privateOnly: "Bis TikTok die Prüfung abgeschlossen hat, können Videos nur privat veröffentlicht werden. Stelle das TikTok-Konto auf privat und wähle „Nur ich“.",
    retry: "Veröffentlichung erneut versuchen", queue: "Video wieder einreihen", retryPrompt: "Das Video verwendet den Kanalzeitplan und die ursprünglichen Sichtbarkeitseinstellungen.",
    fallbackTitle: "Video", close: "Schließen", change: "Verschieben", date: "Neues Datum", time: "Uhrzeit",
    save: "Termin speichern", cancel: "Veröffentlichung abbrechen", confirm: "Video absetzen", back: "Zurück",
    prompt: "Das Video bleibt im Verlauf und wird nicht mehr zur Veröffentlichung gesendet.",
    changed: "Der Beitrag hat sich geändert. Öffne die Details erneut, um den aktuellen Status zu sehen.",
    conflict: "Der Termin kollidiert mit dem Kanalzeitplan. Wähle einen anderen Termin.",
    future: "Wähle eine Uhrzeit mindestens 15 Minuten in der Zukunft.",
    unavailable: "Dieses Konto kann nicht in diesem Netzwerk veröffentlichen.",
    failure: "Die Änderung wurde nicht bestätigt. Aktualisiere die Warteschlange, um das Ergebnis zu prüfen.",
    pending: "Wird gespeichert", zone: "Zeitzone",
  },
  fr: {
    lostAccess: "L’accès à la chaîne a été perdu. Reconnectez la même chaîne, puis vérifiez l’horaire de la vidéo.", openChannels: "Ouvrir les chaînes",
    quotaNext: "Le quota quotidien de YouTube est atteint. La vidéo reste en attente. Prochaine tentative",
    quotaUnscheduled: "Le quota quotidien de YouTube est atteint. La vidéo reste en attente sans horaire. Consultez le calendrier de la chaîne et choisissez un créneau libre.",
    quotaStopped: "YouTube a refusé l’envoi en raison du quota. Les tentatives automatiques ont cessé. Vérifiez le quota avant de renvoyer la vidéo.",
    privateOnly: "Tant que TikTok n’a pas terminé sa vérification, les vidéos ne peuvent être publiées qu’en privé. Passez le compte TikTok en privé et choisissez Moi uniquement.",
    retry: "Réessayer la publication", queue: "Remettre en file d’attente", retryPrompt: "La vidéo suivra le calendrier de la chaîne avec sa visibilité initiale.",
    fallbackTitle: "Vidéo", close: "Fermer", change: "Reprogrammer", date: "Nouvelle date", time: "Heure",
    save: "Enregistrer l’horaire", cancel: "Annuler la publication", confirm: "Annuler la vidéo", back: "Retour",
    prompt: "La vidéo restera dans l’historique. La file cessera de l’envoyer pour publication.",
    changed: "La publication a changé. Rouvrez sa fiche pour consulter son état actuel.",
    conflict: "Cet horaire est incompatible avec le calendrier de la chaîne. Choisissez un autre créneau.",
    future: "Choisissez une heure dans au moins 15 minutes.",
    unavailable: "Ce compte ne peut pas publier sur ce réseau.",
    failure: "La modification n’a pas été confirmée. Actualisez la file pour vérifier le résultat.",
    pending: "Enregistrement", zone: "Fuseau horaire",
  },
};

const action = 'min-h-10 rounded-lg border border-[#dbe2ef] bg-white px-4 text-sm font-semibold hover:bg-[#f0f4ff] focus-visible:outline-2 focus-visible:outline-[#2854ec] disabled:opacity-50';
const primary = 'min-h-10 rounded-lg bg-[#2854ec] px-4 text-sm font-semibold text-white hover:bg-[#2048cf] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec] disabled:opacity-50';
const field = 'min-h-11 min-w-0 w-full rounded-lg border border-[#c4cedf] bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-[#2854ec]';

export function PostDetails({ lang, post, channel, status, canPublish, onClose, onChanged, onRefresh }: {
  lang: StudioLanguage;
  post: MobilePost;
  channel: string;
  status: string;
  canPublish: boolean;
  onClose: () => void;
  onChanged: (post: MobilePost) => void;
  onRefresh: () => void;
}) {
  const c = labels[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'details' | 'reschedule' | 'cancel' | 'retry'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const sending = useRef(false);
  const editable = post.fromApp && (post.status === 'scheduled' || post.status === 'ready');
  const retryable = Boolean(canPublish && post.fromApp && post.status === 'failed' && post.retryRevision);
  const existing = post.publishAt ? new Date(post.publishAt) : null;
  const quotaDeferred = post.error?.retrying && post.slotReason === 'quota_moved'
    && (post.status === 'scheduled' || post.status === 'ready');
  const quotaStopped = post.status === 'failed' && post.error?.code === 'quota';
  const digits = (v: number) => String(v).padStart(2, '0');
  const defaultDay = existing ? [existing.getFullYear(), digits(existing.getMonth() + 1), digits(existing.getDate())].join('-') : '';
  const defaultTime = existing ? digits(existing.getHours()) + ':' + digits(existing.getMinutes()) : '';

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || stale || mode === 'details' || (mode === 'retry' ? !retryable : !editable)) return;
    let body: { action: 'reschedule' | 'cancel'; expectedAt: string | null; at?: string } | { action: 'retry'; revision: string };
    if (mode === 'retry') {
      if (!post.retryRevision) return;
      body = { action: 'retry', revision: post.retryRevision };
    } else {
      body = { action: mode, expectedAt: post.publishAt };
    }
    if (mode === 'reschedule') {
      const values = new FormData(event.currentTarget);
      const when = new Date(String(values.get('day')) + 'T' + String(values.get('time')));
      if (!Number.isFinite(when.getTime()) || when.getTime() < Date.now() + 15 * 60_000) {
        setError(c.future);
        return;
      }
      body = { action: 'reschedule', expectedAt: post.publishAt, at: when.toISOString() };
    }
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await studioRequest<{ post: MobilePost }>('/posts/' + encodeURIComponent(post.id), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      onChanged(result.post);
    } catch (cause) {
      const code = cause instanceof StudioError ? cause.code : '';
      if (code === 'invalid_state' || code === 'post_not_found') {
        setStale(true);
        setError(c.changed);
      } else if (['cap', 'gap', 'paused', 'past', 'horizon', 'too_soon'].includes(code)) {
        setError(c.conflict);
      } else {
        setError(code === 'platform_unavailable' ? c.unavailable : c.failure);
      }
      onRefresh();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="studio-post-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} className="studio-compose fixed inset-0 m-auto max-h-[94dvh] w-[min(94vw,520px)] max-w-none overflow-auto rounded-2xl border-0 bg-white p-5 text-[#15203a] shadow-xl sm:p-7">
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h2 id="studio-post-title" className="break-words text-xl font-semibold">{post.title || c.fallbackTitle}</h2><p className="mt-1 text-sm text-slate-600">{channel}</p></div>
      <button type="button" aria-label={c.close} disabled={busy} onClick={onClose} className="rounded-md p-2 hover:bg-slate-100 focus-visible:outline-2"><X size={18} aria-hidden /></button>
    </header>
    <p className="my-4 border-y border-[#e7ebf3] py-3 text-sm font-medium">{status}{existing && !quotaDeferred && ' · ' + new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(existing)}</p>
    {post.description && <p className="mb-4 whitespace-pre-wrap break-words text-sm">{post.description}</p>}
    {quotaDeferred || quotaStopped ? <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
      {quotaStopped ? c.quotaStopped : existing ? <>{c.quotaNext}{' · '}
        <time dateTime={post.publishAt!}>{new Intl.DateTimeFormat(lang, {
          year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
        }).format(existing)}</time></> : c.quotaUnscheduled}
    </p> : post.error?.code === 'auth' ? <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
      {c.lostAccess}{' '}<a className="font-semibold underline" href={'/autopost/studio?view=channels&lang=' + lang}>{c.openChannels}</a>
    </p> : post.error && <p className="mb-4 break-words rounded-lg bg-[#fcebee] p-3 text-sm text-rose-900">{/unaudited_client_can_only_post_to_private_accounts|tiktok_private_only/.test(post.error.message) ? c.privateOnly : post.error.message}</p>}
    {(editable || retryable) && (mode === 'details' ? <div className="flex flex-wrap gap-2">
      {retryable && <button type="button" className={primary} onClick={() => setMode('retry')}>{c.retry}</button>}
      {editable && canPublish && <button type="button" className={primary} onClick={() => setMode('reschedule')}>{c.change}</button>}
      {editable && <button type="button" className={action} onClick={() => setMode('cancel')}>{c.cancel}</button>}
    </div> : <form onSubmit={(event) => void change(event)}>
      {mode === 'reschedule' ? <fieldset disabled={busy || stale} className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">{c.date}<input name="day" type="date" required defaultValue={defaultDay} className={field} /></label>
        <label className="grid gap-1.5 text-sm font-semibold">{c.time}<input name="time" type="time" required defaultValue={defaultTime} className={field} /></label>
        <p className="col-span-2 text-xs text-slate-600">{c.zone} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      </fieldset> : <p className="text-sm">{mode === 'retry' ? c.retryPrompt : c.prompt}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-800">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={busy || stale} className={primary}>{busy ? c.pending : mode === 'retry' ? c.queue : mode === 'cancel' ? c.confirm : c.save}</button>
        <button type="button" disabled={busy} className={action} onClick={() => { if (stale) onClose(); else { setMode('details'); setError(''); } }}>{stale ? c.close : c.back}</button>
      </div>
    </form>)}
  </dialog>;
}
