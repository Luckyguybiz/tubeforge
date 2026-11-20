'use client';
import { useEffect, useRef, useState } from 'react';
import type { StudioLanguage } from '../market-locales';
import type { PinterestBoard } from '@/lib/autopost/social/pinterest-video';
import { PinterestComposer } from './PinterestComposer';
import { StudioError, studioRequest } from './studio-api';

const copy = {
  ru:['Выбрать доску','Доска','Выберите доску','Публичная','Секретная','Ещё доски','Доступных досок нет','Повторить','Не удалось загрузить доски','Подключите профиль заново','Загрузка…'],
  en:['Choose a board','Board','Select a board','Public','Secret','More boards','No available boards','Try again','Could not load boards','Reconnect the profile','Loading…'],
  es:['Elegir un tablero','Tablero','Selecciona un tablero','Público','Secreto','Más tableros','No hay tableros disponibles','Reintentar','No se han podido cargar los tableros','Vuelve a conectar el perfil','Cargando…'],
  'pt-br':['Escolher uma pasta','Pasta','Selecione uma pasta','Pública','Secreta','Mais pastas','Nenhuma pasta disponível','Tentar de novo','Não foi possível carregar as pastas','Reconecte o perfil','Carregando…'],
  de:['Pinnwand auswählen','Pinnwand','Pinnwand wählen','Öffentlich','Geheim','Weitere Pinnwände','Keine verfügbaren Pinnwände','Erneut versuchen','Pinnwände konnten nicht geladen werden','Profil erneut verbinden','Wird geladen…'],
  fr:['Choisir un tableau','Tableau','Sélectionnez un tableau','Public','Secret','Autres tableaux','Aucun tableau disponible','Réessayer','Impossible de charger les tableaux','Reconnectez le profil','Chargement…'],
};
type BoardPage = {boards:PinterestBoard[];nextBookmark:string|null};

export function PinterestBoards({accountId,lang}:{accountId:string;lang:StudioLanguage}) {
  const [open,label,placeholder,visible,secret,more,empty,retry,failed,lost,loading]=copy[lang];
  const [boards,setBoards]=useState<PinterestBoard[]>([]);
  const [selected,setSelected]=useState('');
  const [posting,setPosting]=useState(false);
  const destination=boards.find(board=>board.id===selected);
  const [next,setNext]=useState<string|null>(null);
  const [started,setStarted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  async function load() {
    if(active.current) return;
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);setStarted(true);setError('');
    try {
      const params=new URLSearchParams({accountId});
      if(next) params.set('bookmark',next);
      const page=await studioRequest<BoardPage>('/pinterest/boards?'+params,{signal:controller.signal});
      if(controller.signal.aborted) return;
      setBoards(previous=>[...new Map([...previous,...page.boards].map(b=>[b.id,b])).values()]);
      setNext(page.nextBookmark===next?null:page.nextBookmark);
    } catch(e) {
      if(!controller.signal.aborted) setError(e instanceof StudioError && e.code==='channel_lost'?lost:failed);
    } finally {
      active.current=null;
      if(!controller.signal.aborted) setBusy(false);
    }
  }
  return <div className="mt-2 grid gap-2 text-sm">
    {boards.length>0 && <label>{label}<select disabled={posting} value={selected} onChange={event=>setSelected(event.target.value)}
      className="block min-h-11 w-full rounded-lg border border-slate-300 px-3">
      <option value="">{placeholder}</option>
      {boards.map(b=><option key={b.id} value={b.id}>{b.name} · {b.privacy==='SECRET'?secret:visible}</option>)}
    </select></label>}
    {destination && <PinterestComposer key={accountId+':'+destination.id+':'+destination.privacy} accountId={accountId} board={destination} lang={lang}
      visibilityLabel={destination.privacy==='SECRET'?secret:visible} onBusy={setPosting} />}
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">{loading}</p>}
    {!busy && started && !error && !next && !boards.length && <p role="status">{empty}</p>}
    {(!started || next || error) && <button type="button" disabled={busy} className="min-h-11 justify-self-start font-semibold text-blue-700" onClick={()=>void load()}>{error?retry:started?more:open}</button>}
  </div>;
}
