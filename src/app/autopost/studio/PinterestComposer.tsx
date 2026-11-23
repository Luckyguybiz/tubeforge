'use client';
import { useRef, useState, type FormEvent } from 'react';
import type { StudioLanguage } from '../market-locales';
import type { PinterestBoard } from '@/lib/autopost/social/pinterest-video';
import { MAX_UPLOAD_BYTES, studioRequest, StudioError } from './studio-api';
import { pinterestFileAccept, pinterestMediaType, validPinLink } from '@/lib/autopost/social/pinterest-pin-input';
import { storageFullMessage, useStudioUpload } from './useStudioUpload';

const copy = {
  en:['Video','Pin title','Description','Prepare video','Publish Pin','Processing video. Check again.','Open published Pin','Check your board before creating another Pin.','Could not prepare the video. Try again.','Create another Pin'],
  ru:['Видео','Название пина','Описание','Подготовить видео','Опубликовать пин','Видео обрабатывается. Проверьте ещё раз.','Открыть опубликованный пин','Проверьте доску перед созданием следующего пина.','Не удалось подготовить видео. Попробуйте ещё раз.','Создать ещё один пин'],
  es:['Vídeo','Título del Pin','Descripción','Preparar vídeo','Publicar Pin','Procesando el vídeo. Comprueba de nuevo.','Abrir Pin publicado','Comprueba el tablero antes de crear otro Pin.','No se pudo preparar el vídeo. Inténtalo de nuevo.','Crear otro Pin'],
  'pt-br':['Vídeo','Título do Pin','Descrição','Preparar vídeo','Publicar Pin','Processando o vídeo. Verifique novamente.','Abrir Pin publicado','Confira a pasta antes de criar outro Pin.','Não foi possível preparar o vídeo. Tente novamente.','Criar outro Pin'],
  de:['Video','Pin-Titel','Beschreibung','Video vorbereiten','Pin veröffentlichen','Das Video wird verarbeitet. Prüfe es erneut.','Veröffentlichten Pin öffnen','Prüfe die Pinnwand, bevor du einen weiteren Pin erstellst.','Das Video konnte nicht vorbereitet werden. Versuche es erneut.','Weiteren Pin erstellen'],
  fr:['Vidéo','Titre de l’épingle','Description','Préparer la vidéo','Publier l’épingle','Traitement en cours. Vérifiez à nouveau.','Ouvrir l’épingle publiée','Vérifiez le tableau avant de créer une autre épingle.','Impossible de préparer la vidéo. Réessayez.','Créer une autre épingle'],
};

const chooseFile = {
  en:'Choose video',ru:'Выбрать видео',es:'Elegir vídeo','pt-br':'Escolher vídeo',de:'Video auswählen',fr:'Choisir une vidéo',
};

const pinFields = {
  en: { link:'Destination link (optional)', format:'Choose an MP4, MOV or M4V video.', url:'Use an http:// or https:// website link.' },
  ru: { link:'Ссылка для перехода (необязательно)', format:'Выберите видео MP4, MOV или M4V.', url:'Укажите ссылку на сайт с http:// или https://.' },
  es: { link:'Enlace de destino (opcional)', format:'Elige un vídeo MP4, MOV o M4V.', url:'Usa un enlace web que empiece por http:// o https://.' },
  'pt-br': { link:'Link de destino (opcional)', format:'Escolha um vídeo MP4, MOV ou M4V.', url:'Use um link que comece com http:// ou https://.' },
  de: { link:'Zieladresse (optional)', format:'Wähle ein Video im Format MP4, MOV oder M4V.', url:'Gib eine Webadresse mit http:// oder https:// ein.' },
  fr: { link:'Lien de destination (facultatif)', format:'Choisissez une vidéo MP4, MOV ou M4V.', url:'Utilisez un lien commençant par http:// ou https://.' },
};

export function PinterestComposer({accountId,board,lang,visibilityLabel,onBusy}:{accountId:string;board:PinterestBoard;lang:StudioLanguage;visibilityLabel:string;onBusy:(busy:boolean)=>void}) {
  const [video,title,description,prepare,publish,processing,open,check,failed,another]=copy[lang];
  const [ticket,setTicket]=useState('');
  const [filename,setFilename]=useState('');
  const [pin,setPin]=useState('');
  const [uncertain,setUncertain]=useState(false);
  const [note,setNote]=useState('');
  const [progress,setProgress]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const storedVideo = useStudioUpload();
  const lock=useRef(false);
  const send=<T,>(body:object)=>studioRequest<T>('/pinterest/pins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(lock.current || uncertain || pin) return;
    const form=event.currentTarget;
    lock.current=true;setBusy(true);onBusy(true);setNote('');
    try {
      if(!ticket) {
        const input=form.elements.namedItem('video');
        const file=input instanceof HTMLInputElement ? input.files?.[0] : null;
        const fields=new FormData(form);
        const ext = file?.name.match(/\.([^.]+)$/)?.[1] ?? '';
        if (!pinterestMediaType(ext)) {setNote(pinFields[lang].format);return;}
        if (!file || !file.size || file.size > MAX_UPLOAD_BYTES) {setNote(failed);return;}
        const link = String(fields.get('link') ?? '').trim();
        if (link && !validPinLink(link)) {setNote(pinFields[lang].url);return;}
        const fileId = await storedVideo.upload(file, setProgress);
        const result=await send<{ticket:string}>({step:'prepare',accountId,fileId,board:{id:board.id,privacy:board.privacy},
          title:fields.get('title'),description:fields.get('description'),...(link ? {link} : {})});
        setTicket(result.ticket);
      } else {
        const result=await send<{status:'processing'}|{status:'published';pinId:string;boardId:string}>({step:'publish',confirm:true,accountId,ticket});
        if(result.status==='processing') setNote(processing);
        else if(result.status==='published' && result.boardId===board.id && /^\d+$/.test(result.pinId)) setPin(result.pinId);
        else setUncertain(true);
      }
    } catch(e) {
      if (e instanceof StudioError && e.code === 'file_missing') storedVideo.clear();
      if(ticket && (!(e instanceof StudioError) || ['unknown_delivery','ticket_unavailable'].includes(e.code))) setUncertain(true);
      else if (e instanceof StudioError && e.code==='unsupported_pinterest_video') setNote(pinFields[lang].format);
      else setNote(e instanceof StudioError && e.code==='storage_full' ? storageFullMessage[lang] : failed);
    } finally {lock.current=false;setBusy(false);onBusy(false);setProgress(null);}
  }
  const field='mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3';
  return <form onSubmit={submit} className="grid gap-3 rounded-xl bg-slate-50 p-3">
    <strong>{board.name} · {visibilityLabel}</strong>
    <fieldset disabled={busy || !!ticket} className="grid gap-2">
      <label className="block">{video}
        <span className={field+' relative flex items-center overflow-hidden focus-within:outline-2 focus-within:outline-blue-600'}>
          <span aria-hidden="true" className="truncate">{filename || chooseFile[lang]}</span>
          <input className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={video}
            type="file" accept={pinterestFileAccept} name="video" required onChange={event=>setFilename(event.target.files?.[0]?.name ?? '')} />
        </span>
      </label>
      <label>{title}<input className={field} name="title" maxLength={100} required /></label>
      <label>{description}<textarea className={field} name="description" maxLength={800} /></label>
      <label>{pinFields[lang].link}<input className={field} type="url" name="link" maxLength={2048} /></label>
    </fieldset>
    {uncertain && <p role="alert">{check}</p>}
    {pin && <a href={'https://www.pinterest.com/pin/'+pin+'/'} className="font-semibold text-blue-700 underline">{open}</a>}
    {(note || progress!==null) && <p role="status">{note || progress+'%'}</p>}
    {!uncertain && !pin && <button disabled={busy} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white">{ticket?publish:prepare}</button>}
    {pin && <button type="reset" onClick={()=>{storedVideo.clear();setPin('');setTicket('');setNote('');setFilename('');}} className="min-h-11">{another}</button>}
  </form>;
}
