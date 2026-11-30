'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { StudioLanguage } from '../market-locales';
import { studioRequest, StudioError, isStudioVideo } from './studio-api';
import { storageFullMessage, useStudioUpload } from './useStudioUpload';

import { fitsLinkedInFile } from '@/lib/autopost/social/linkedin-media-limits';

const requirements = {
  en:'MP4, 75 KB to 500 MB, 3 seconds to 30 minutes.',
  ru:'MP4, от 75 КБ до 500 МБ, от 3 секунд до 30 минут.',
  es:'MP4, de 75 KB a 500 MB y de 3 segundos a 30 minutos.',
  'pt-br':'MP4, de 75 KB a 500 MB e de 3 segundos a 30 minutos.',
  de:'MP4, 75 KB bis 500 MB, 3 Sekunden bis 30 Minuten.',
  fr:'MP4, de 75 Ko à 500 Mo et de 3 secondes à 30 minutes.',
};

const text = {
  en:['Post a video','Video','Post text','Audience','Connections','Anyone','Prepare video','Confirm publication','The video is processing. Check again in a minute.','Open published post','Check your LinkedIn profile before posting again.','Could not complete this step.','New video'],
  ru:['Опубликовать видео','Видео','Текст публикации','Аудитория','Контакты','Все','Подготовить видео','Подтвердить публикацию','Видео обрабатывается. Проверьте через минуту.','Открыть публикацию','Проверьте профиль LinkedIn перед новой публикацией.','Не удалось выполнить действие.','Новое видео'],
  de:['Video posten','Video','Beitragstext','Sichtbarkeit','Kontakte','Alle','Video vorbereiten','Veröffentlichung bestätigen','Das Video wird verarbeitet. Prüfe es in einer Minute erneut.','Beitrag öffnen','Prüfe vor einem weiteren Beitrag dein LinkedIn-Profil.','Dieser Schritt ist fehlgeschlagen.','Neues Video'],
  es:['Publicar vídeo','Vídeo','Texto de la publicación','Audiencia','Contactos','Todos','Preparar vídeo','Confirmar publicación','El vídeo se está procesando. Vuelve a comprobarlo en un minuto.','Abrir publicación','Revisa tu perfil de LinkedIn antes de volver a publicar.','No se pudo completar este paso.','Nuevo vídeo'],
  fr:['Publier une vidéo','Vidéo','Texte de la publication','Audience','Relations','Tout le monde','Préparer la vidéo','Confirmer la publication','La vidéo est en cours de traitement. Réessayez dans une minute.','Ouvrir la publication','Vérifiez votre profil LinkedIn avant de publier à nouveau.','Cette étape a échoué.','Nouvelle vidéo'],
  'pt-br':['Publicar vídeo','Vídeo','Texto da publicação','Público','Conexões','Todos','Preparar vídeo','Confirmar publicação','O vídeo está sendo processado. Confira novamente em um minuto.','Abrir publicação','Confira seu perfil do LinkedIn antes de publicar novamente.','Não foi possível concluir esta etapa.','Novo vídeo'],
};

const telegramText = {
  en:['MP4, MOV or WebM up to 50 MB. Caption up to 1024 characters.','Check the Telegram channel before posting again.','Telegram did not accept this video. Check the file and try again.'],
  ru:['MP4, MOV или WebM до 50 МБ. Подпись до 1024 символов.','Проверьте канал в Telegram перед новой публикацией.','Telegram не принял это видео. Проверьте файл и попробуйте снова.'],
  es:['MP4, MOV o WebM de hasta 50 MB. Texto de hasta 1024 caracteres.','Revisa el canal de Telegram antes de volver a publicar.','Telegram no aceptó este vídeo. Revisa el archivo e inténtalo de nuevo.'],
  'pt-br':['MP4, MOV ou WebM de até 50 MB. Legenda de até 1024 caracteres.','Confira o canal no Telegram antes de publicar novamente.','O Telegram não aceitou este vídeo. Confira o arquivo e tente novamente.'],
  de:['MP4, MOV oder WebM bis 50 MB. Text bis 1024 Zeichen.','Prüfe vor einem weiteren Beitrag den Telegram-Kanal.','Telegram hat dieses Video nicht angenommen. Prüfe die Datei und versuche es erneut.'],
  fr:['MP4, MOV ou WebM jusqu’à 50 Mo. Texte jusqu’à 1024 caractères.','Vérifiez le canal Telegram avant de publier à nouveau.','Telegram n’a pas accepté cette vidéo. Vérifiez le fichier et réessayez.'],
};
const TELEGRAM_BYTES = 50 * 1024 * 1024;

const publishedLabel = { en:'Published',ru:'Опубликовано',de:'Veröffentlicht',es:'Publicado',fr:'Publié','pt-br':'Publicado' };

export function MemberVideoComposer({accountId,lang,platform}:{accountId:string;lang:StudioLanguage;platform:'linkedin'|'threads'|'telegram'}) {
  const linkedin = platform === 'linkedin';
  const telegram = platform === 'telegram';
  const [telegramLimits,telegramCheck,telegramRejected]=telegramText[lang];
  const captionLimit = telegram ? 1024 : 500;
  const [title,video,caption,audience,connections,everyone,prepare,confirm,processing,open,check,failed,restart]=text[lang];
  const stored=useStudioUpload();
  const lock=useRef(false);
  const [busy,setBusy]=useState(false),[ticket,setTicket]=useState(''),[note,setNote]=useState('');
  const [permalink,setPermalink]=useState<string|null>(null);
  const [post,setPost]=useState(''),[uncertain,setUncertain]=useState(false),[progress,setProgress]=useState(0);
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(lock.current || post || uncertain) return;
    const form=e.currentTarget;
    lock.current=true;setBusy(true);setNote('');setProgress(0);
    const send=<T,>(data:object)=>studioRequest<T>('/'+platform+'/posts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    try {
      if(!ticket){
        const input=form.elements.namedItem('video');
        const file=input instanceof HTMLInputElement ? input.files?.[0] : null;
        if(!file || !isStudioVideo(file)){setNote(failed);return;}
        if(linkedin && !fitsLinkedInFile(file.name.split('.').pop() ?? '',file.size)){setNote(requirements[lang]);return;}
        const fields=new FormData(form);
        if (telegram && file.size > TELEGRAM_BYTES) {setNote(telegramLimits);return;}
        if (!linkedin && Array.from(String(fields.get('caption') ?? '')).length > captionLimit) {
          setNote(caption+' · '+captionLimit);return;
        }
        const fileId=await stored.upload(file,setProgress);
        const result=await send<{ticket:string}>({step:'prepare',accountId,fileId,...(linkedin ? {audience:fields.get('audience')} : {}),caption:fields.get('caption')});
        setTicket(result.ticket);
      }else{
        const result=await send<{status:string;postId?:string;permalink?:string|null}>({step:'publish',accountId,ticket,confirm:true});
        if(result.status==='processing') setNote(processing);
        else if(result.status==='published' && result.postId && (linkedin ? /^urn:li:(share|ugcPost):\d+$/ : telegram ? /^\d{1,12}$/ : /^\d{1,90}$/).test(result.postId)) {
          setPost(result.postId);
          setPermalink(linkedin ? 'https://www.linkedin.com/feed/update/'+result.postId+'/' : result.permalink ?? null);
        }
        else setUncertain(true);
      }
    }catch(err){
      if(err instanceof StudioError && err.code==='file_missing')stored.clear();
      if(telegram && err instanceof StudioError && err.code==='telegram_rejected'){setTicket('');setNote(telegramRejected);return;}
      if(telegram && err instanceof StudioError && err.code==='telegram_video_too_large'){setTicket('');setNote(telegramLimits);return;}
      if(ticket && (!(err instanceof StudioError)||['unknown_delivery','ticket_unavailable'].includes(err.code))) setUncertain(true);
      else if (err instanceof StudioError && err.code==='storage_full') setNote(storageFullMessage[lang]);
      else setNote(err instanceof StudioError && err.code==='linkedin_video_spec' ? requirements[lang] : failed);
    }finally{lock.current=false;setBusy(false);}
  }
  return <details className="w-full"><summary className="cursor-pointer py-2 font-semibold text-blue-700">{title}</summary>
    <form onSubmit={submit} className="grid gap-3 rounded-xl bg-slate-50 p-3">
      <fieldset disabled={busy || !!ticket} className="grid gap-3">
        <label>{video}<input required type="file" name="video" accept={linkedin ? ".mp4,video/mp4" : ".mp4,.mov,.webm"} className="block w-full py-2"/></label>
        {linkedin && <p className="text-sm text-slate-600">{requirements[lang]}</p>}
        {telegram && <p className="text-sm text-slate-600">{telegramLimits}</p>}
        <label>{caption}<textarea name="caption" maxLength={linkedin ? 3000 : undefined} className="block w-full rounded border p-2"/></label>
        {linkedin && <label>{audience}<select name="audience" defaultValue="CONNECTIONS" className="ml-2 rounded border p-2"><option value="CONNECTIONS">{connections}</option><option value="PUBLIC">{everyone}</option></select></label>}
      </fieldset>
      {uncertain && <p role="alert">{linkedin ? check : telegram ? telegramCheck : check.replace('LinkedIn','Threads')}</p>}
      <p role="status">{note || (busy && progress>0 ? progress+'%' : '')}</p>
      {post && !linkedin && <p role="status">{publishedLabel[lang]} · #{post}</p>}
      {post && permalink && <a href={permalink} className="underline">{open}</a>}
      {!post && !uncertain && <button disabled={busy} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white">{ticket?confirm:prepare}</button>}
      {post && <button type="reset" onClick={()=>{stored.clear();setPermalink(null);setPost('');setTicket('');setNote('');}}>{restart}</button>}
    </form></details>;
}
