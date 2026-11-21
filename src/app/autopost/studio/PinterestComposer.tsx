'use client';
import { useRef, useState, type FormEvent } from 'react';
import type { StudioLanguage } from '../market-locales';
import type { PinterestBoard } from '@/lib/autopost/social/pinterest-video';
import { isStudioVideo, studioRequest, StudioError } from './studio-api';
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
        if(!file || !isStudioVideo(file)) {setNote(failed);return;}
        const fileId = await storedVideo.upload(file, setProgress);
        const result=await send<{ticket:string}>({step:'prepare',accountId,fileId,board:{id:board.id,privacy:board.privacy},
          title:fields.get('title'),description:fields.get('description')});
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
            type="file" accept=".mp4,.mov,.webm" name="video" required onChange={event=>setFilename(event.target.files?.[0]?.name ?? '')} />
        </span>
      </label>
      <label>{title}<input className={field} name="title" maxLength={100} required /></label>
      <label>{description}<textarea className={field} name="description" maxLength={800} /></label>
    </fieldset>
    {uncertain && <p role="alert">{check}</p>}
    {pin && <a href={'https://www.pinterest.com/pin/'+pin+'/'} className="font-semibold text-blue-700 underline">{open}</a>}
    {(note || progress!==null) && <p role="status">{note || progress+'%'}</p>}
    {!uncertain && !pin && <button disabled={busy} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white">{ticket?publish:prepare}</button>}
    {pin && <button type="reset" onClick={()=>{storedVideo.clear();setPin('');setTicket('');setNote('');setFilename('');}} className="min-h-11">{another}</button>}
  </form>;
}
