'use client';
import { useRef, useState, type FormEvent } from 'react';
import type { StudioLanguage } from '../market-locales';
import { MAX_UPLOAD_BYTES, studioRequest, StudioError } from './studio-api';
import { storageFullMessage, useStudioUpload } from './useStudioUpload';
import {
  VIMEO_DESCRIPTION_MAX, VIMEO_TITLE_MAX, isVimeoUrl, vimeoFileAccept, vimeoMediaType, type VimeoPrivacy,
} from '@/lib/autopost/social/vimeo-input';

const text = {
  ru: {
    summary: 'Опубликовать видео', video: 'Видео', choose: 'Выбрать видео', title: 'Название', description: 'Описание', privacy: 'Кто может смотреть',
    anybody: 'Все', unlisted: 'По ссылке', nobody: 'Только я', hint: 'MP4, MOV или M4V. После загрузки Vimeo обработает видео, обычно это занимает несколько минут.',
    prepare: 'Подготовить видео', confirm: 'Проверьте перед публикацией', publish: 'Опубликовать в Vimeo', edit: 'Изменить',
    processing: 'Видео загружено. Vimeo обрабатывает его, ссылка заработает после обработки.', open: 'Открыть в Vimeo', another: 'Новое видео',
    format: 'Выберите видео MP4, MOV или M4V до 2 ГБ.', empty: 'Укажите название видео.', failed: 'Не удалось выполнить действие. Попробуйте ещё раз.',
    unapproved: 'Vimeo ещё не одобрил загрузку для приложения. Попробуйте позже, видео останется подготовленным 30 минут.',
    quota: 'В аккаунте Vimeo закончилось место или недельная квота загрузок.', plan: 'Доступ по ссылке недоступен на вашем тарифе Vimeo. Выберите другой вариант.',
    busy: 'Слишком много попыток. Попробуйте через несколько минут.', lost: 'Подключите Vimeo заново.',
    check: 'Vimeo не подтвердил загрузку. Проверьте свои видео в Vimeo перед новой попыткой.',
  },
  en: {
    summary: 'Publish a video', video: 'Video', choose: 'Choose video', title: 'Title', description: 'Description', privacy: 'Who can watch',
    anybody: 'Anyone', unlisted: 'Anyone with the link', nobody: 'Only me', hint: 'MP4, MOV or M4V. Vimeo processes the video after upload, which usually takes a few minutes.',
    prepare: 'Prepare video', confirm: 'Review before publishing', publish: 'Publish to Vimeo', edit: 'Edit',
    processing: 'Video uploaded. Vimeo is processing it, and the link will work once processing finishes.', open: 'Open on Vimeo', another: 'New video',
    format: 'Choose an MP4, MOV or M4V video up to 2 GB.', empty: 'Add a video title.', failed: 'Could not complete this step. Try again.',
    unapproved: 'Vimeo has not approved uploads for this app yet. Try again later. The video stays prepared for 30 minutes.',
    quota: 'Your Vimeo account is out of storage or weekly upload quota.', plan: 'Your Vimeo plan does not allow link-only videos. Choose another option.',
    busy: 'Too many attempts. Try again in a few minutes.', lost: 'Reconnect Vimeo.',
    check: 'Vimeo did not confirm the upload. Check your Vimeo videos before trying again.',
  },
  es: {
    summary: 'Publicar un vídeo', video: 'Vídeo', choose: 'Elegir vídeo', title: 'Título', description: 'Descripción', privacy: 'Quién puede verlo',
    anybody: 'Todos', unlisted: 'Con el enlace', nobody: 'Solo yo', hint: 'MP4, MOV o M4V. Vimeo procesa el vídeo después de subirlo, normalmente en unos minutos.',
    prepare: 'Preparar vídeo', confirm: 'Revisa antes de publicar', publish: 'Publicar en Vimeo', edit: 'Editar',
    processing: 'Vídeo subido. Vimeo lo está procesando y el enlace funcionará cuando termine.', open: 'Abrir en Vimeo', another: 'Nuevo vídeo',
    format: 'Elige un vídeo MP4, MOV o M4V de hasta 2 GB.', empty: 'Añade un título al vídeo.', failed: 'No se pudo completar este paso. Inténtalo de nuevo.',
    unapproved: 'Vimeo todavía no ha aprobado las subidas para esta aplicación. Inténtalo más tarde. El vídeo seguirá preparado 30 minutos.',
    quota: 'Tu cuenta de Vimeo no tiene espacio o agotó la cuota semanal de subidas.', plan: 'Tu plan de Vimeo no permite vídeos visibles solo con enlace. Elige otra opción.',
    busy: 'Demasiados intentos. Vuelve a intentarlo en unos minutos.', lost: 'Vuelve a conectar Vimeo.',
    check: 'Vimeo no confirmó la subida. Revisa tus vídeos en Vimeo antes de volver a intentarlo.',
  },
  'pt-br': {
    summary: 'Publicar um vídeo', video: 'Vídeo', choose: 'Escolher vídeo', title: 'Título', description: 'Descrição', privacy: 'Quem pode assistir',
    anybody: 'Todos', unlisted: 'Quem tiver o link', nobody: 'Só eu', hint: 'MP4, MOV ou M4V. O Vimeo processa o vídeo depois do envio, o que costuma levar alguns minutos.',
    prepare: 'Preparar vídeo', confirm: 'Confira antes de publicar', publish: 'Publicar no Vimeo', edit: 'Editar',
    processing: 'Vídeo enviado. O Vimeo está processando, e o link vai funcionar quando terminar.', open: 'Abrir no Vimeo', another: 'Novo vídeo',
    format: 'Escolha um vídeo MP4, MOV ou M4V de até 2 GB.', empty: 'Adicione um título ao vídeo.', failed: 'Não foi possível concluir esta etapa. Tente novamente.',
    unapproved: 'O Vimeo ainda não aprovou envios para este aplicativo. Tente mais tarde. O vídeo fica preparado por 30 minutos.',
    quota: 'Sua conta do Vimeo está sem espaço ou sem cota semanal de envios.', plan: 'Seu plano do Vimeo não permite vídeos acessíveis só por link. Escolha outra opção.',
    busy: 'Muitas tentativas. Tente novamente em alguns minutos.', lost: 'Reconecte o Vimeo.',
    check: 'O Vimeo não confirmou o envio. Confira seus vídeos no Vimeo antes de tentar novamente.',
  },
  de: {
    summary: 'Video veröffentlichen', video: 'Video', choose: 'Video auswählen', title: 'Titel', description: 'Beschreibung', privacy: 'Wer darf es ansehen',
    anybody: 'Alle', unlisted: 'Alle mit dem Link', nobody: 'Nur ich', hint: 'MP4, MOV oder M4V. Vimeo verarbeitet das Video nach dem Hochladen, meist dauert das einige Minuten.',
    prepare: 'Video vorbereiten', confirm: 'Vor dem Veröffentlichen prüfen', publish: 'Auf Vimeo veröffentlichen', edit: 'Bearbeiten',
    processing: 'Video hochgeladen. Vimeo verarbeitet es, danach funktioniert der Link.', open: 'Auf Vimeo öffnen', another: 'Neues Video',
    format: 'Wähle ein Video im Format MP4, MOV oder M4V bis 2 GB.', empty: 'Gib einen Titel für das Video ein.', failed: 'Dieser Schritt ist fehlgeschlagen. Versuche es erneut.',
    unapproved: 'Vimeo hat das Hochladen für diese App noch nicht freigegeben. Versuche es später erneut. Das Video bleibt 30 Minuten vorbereitet.',
    quota: 'In deinem Vimeo-Konto ist kein Speicherplatz oder kein wöchentliches Upload-Kontingent mehr frei.', plan: 'Dein Vimeo-Tarif erlaubt keine Videos, die nur über den Link sichtbar sind. Wähle eine andere Option.',
    busy: 'Zu viele Versuche. Versuche es in ein paar Minuten erneut.', lost: 'Verbinde Vimeo erneut.',
    check: 'Vimeo hat den Upload nicht bestätigt. Prüfe deine Videos auf Vimeo, bevor du es erneut versuchst.',
  },
  fr: {
    summary: 'Publier une vidéo', video: 'Vidéo', choose: 'Choisir une vidéo', title: 'Titre', description: 'Description', privacy: 'Qui peut regarder',
    anybody: 'Tout le monde', unlisted: 'Personnes ayant le lien', nobody: 'Moi uniquement', hint: 'MP4, MOV ou M4V. Vimeo traite la vidéo après l’envoi, généralement en quelques minutes.',
    prepare: 'Préparer la vidéo', confirm: 'Vérifiez avant de publier', publish: 'Publier sur Vimeo', edit: 'Modifier',
    processing: 'Vidéo envoyée. Vimeo la traite, le lien fonctionnera une fois le traitement terminé.', open: 'Ouvrir sur Vimeo', another: 'Nouvelle vidéo',
    format: 'Choisissez une vidéo MP4, MOV ou M4V de 2 Go maximum.', empty: 'Ajoutez un titre à la vidéo.', failed: 'Cette étape a échoué. Réessayez.',
    unapproved: 'Vimeo n’a pas encore autorisé les envois pour cette application. Réessayez plus tard. La vidéo reste préparée pendant 30 minutes.',
    quota: 'Votre compte Vimeo n’a plus d’espace ou de quota d’envoi hebdomadaire.', plan: 'Votre offre Vimeo ne permet pas les vidéos accessibles uniquement par lien. Choisissez une autre option.',
    busy: 'Trop de tentatives. Réessayez dans quelques minutes.', lost: 'Reconnectez Vimeo.',
    check: 'Vimeo n’a pas confirmé l’envoi. Vérifiez vos vidéos sur Vimeo avant de réessayer.',
  },
} satisfies Record<StudioLanguage, Record<string, string>>;

type Prepared = { ticket: string; title: string; privacy: VimeoPrivacy };

export function VimeoComposer({ accountId, lang }: { accountId: string; lang: StudioLanguage }) {
  const c = text[lang];
  const stored = useStudioUpload();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [filename, setFilename] = useState('');
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [published, setPublished] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const send = <T,>(body: object) => studioRequest<T>('/vimeo/videos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const privacyLabel = (value: VimeoPrivacy) => c[value];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || published || uncertain) return;
    const form = event.currentTarget;
    lock.current = true; setBusy(true); setNote('');
    try {
      if (!prepared) {
        const input = form.elements.namedItem('video');
        const file = input instanceof HTMLInputElement ? input.files?.[0] : null;
        const fields = new FormData(form);
        const title = String(fields.get('title') ?? '').trim();
        const privacy = String(fields.get('privacy') ?? 'anybody') as VimeoPrivacy;
        if (!file || !file.size || file.size > MAX_UPLOAD_BYTES || !vimeoMediaType(file.name.match(/\.([^.]+)$/)?.[1] ?? '')) { setNote(c.format); return; }
        if (!title) { setNote(c.empty); return; }
        const fileId = await stored.upload(file, setProgress);
        const result = await send<{ ticket: string }>({ step: 'prepare', accountId, fileId, title, description: String(fields.get('description') ?? ''), privacy });
        setPrepared({ ticket: result.ticket, title, privacy });
      } else {
        const result = await send<{ status: string; videoId?: string; link?: string }>({ step: 'publish', confirm: true, accountId, ticket: prepared.ticket });
        if (result.status === 'processing' && result.link && isVimeoUrl(result.link)) setPublished(result.link);
        else setUncertain(true);
      }
    } catch (error) {
      const code = error instanceof StudioError ? error.code : 'network';
      if (code === 'file_missing') { stored.clear(); setPrepared(null); setNote(c.failed); }
      else if (code === 'vimeo_upload_unapproved') setNote(c.unapproved);
      else if (code === 'vimeo_quota') setNote(c.quota);
      else if (code === 'vimeo_privacy_unavailable') { setPrepared(null); setNote(c.plan); }
      else if (code === 'rate_limited') setNote(c.busy);
      else if (code === 'channel_lost') setNote(c.lost);
      else if (code === 'unsupported_vimeo_video') setNote(c.format);
      else if (code === 'storage_full') setNote(storageFullMessage[lang]);
      else if (prepared && ['upload_incomplete', 'unknown_delivery', 'ticket_unavailable', 'network'].includes(code)) {
        setUncertain(true);
      } else setNote(c.failed);
    } finally { lock.current = false; setBusy(false); setProgress(null); }
  }

  function restart() {
    stored.clear(); setPrepared(null); setPublished(null); setUncertain(false); setNote(''); setFilename('');
  }

  const field = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3';
  return <details className="w-full"><summary className="cursor-pointer py-2 font-semibold text-blue-700">{c.summary}</summary>
    <form onSubmit={submit} className="grid gap-3 rounded-xl bg-slate-50 p-3">
      <fieldset disabled={busy || !!prepared} className="grid gap-2">
        <label className="block">{c.video}
          <span className={field + ' relative flex items-center overflow-hidden focus-within:outline-2 focus-within:outline-blue-600'}>
            <span aria-hidden="true" className="truncate">{filename || c.choose}</span>
            <input className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={c.video} type="file" accept={vimeoFileAccept}
              name="video" required onChange={event => { stored.clear(); setFilename(event.target.files?.[0]?.name ?? ''); }} />
          </span>
        </label>
        <p className="text-sm text-slate-600">{c.hint}</p>
        <label>{c.title}<input className={field} name="title" maxLength={VIMEO_TITLE_MAX} required /></label>
        <label>{c.description}<textarea className={field + ' py-2'} name="description" rows={3} maxLength={VIMEO_DESCRIPTION_MAX} /></label>
        <label>{c.privacy}<select className={field} name="privacy" defaultValue="anybody">
          <option value="anybody">{c.anybody}</option><option value="unlisted">{c.unlisted}</option><option value="nobody">{c.nobody}</option>
        </select></label>
      </fieldset>
      {prepared && !published && !uncertain && <div className="rounded-lg bg-white p-3 text-sm">
        <p className="font-semibold">{c.confirm}</p>
        <p className="break-words"><strong>{prepared.title}</strong> · {privacyLabel(prepared.privacy)}</p>
      </div>}
      {uncertain && <p role="alert">{c.check}</p>}
      {uncertain && <a href="https://vimeo.com/manage/videos" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline">{c.open}</a>}
      {published && <p role="status">{c.processing}</p>}
      {published && <a href={published} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline">{c.open}</a>}
      {(note || progress !== null) && <p role="status">{note || progress + '%'}</p>}
      {!published && !uncertain && <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white disabled:opacity-60">{prepared ? c.publish : c.prepare}</button>
        {prepared && <button type="button" disabled={busy} onClick={() => { setPrepared(null); setNote(''); }} className="min-h-11 px-3 font-semibold text-blue-700">{c.edit}</button>}
      </div>}
      {(published || uncertain) && <button type="reset" onClick={restart} className="min-h-11">{c.another}</button>}
    </form></details>;
}
