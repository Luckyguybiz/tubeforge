'use client';
import { useEffect, useRef, useState } from 'react';
import type { StudioLanguage } from '../market-locales';
import type { PinterestBoard } from '@/lib/autopost/social/pinterest-video';
import { StudioError, studioRequest } from './studio-api';

const copy: Record<StudioLanguage, { label: string; choose: string; more: string; empty: string; failed: string; lost: string; retry: string; loading: string }> = {
  ru: { label: 'Доска', choose: 'Выберите доску', more: 'Ещё доски', empty: 'Публичных досок нет. Создайте доску на Pinterest.', failed: 'Не удалось загрузить доски.', lost: 'Подключите профиль Pinterest заново.', retry: 'Повторить', loading: 'Загружаем доски…' },
  en: { label: 'Board', choose: 'Select a board', more: 'More boards', empty: 'No public boards. Create a board on Pinterest.', failed: 'Could not load boards.', lost: 'Reconnect the Pinterest profile.', retry: 'Try again', loading: 'Loading boards…' },
  es: { label: 'Tablero', choose: 'Selecciona un tablero', more: 'Más tableros', empty: 'No hay tableros públicos. Crea un tablero en Pinterest.', failed: 'No se han podido cargar los tableros.', lost: 'Vuelve a conectar el perfil de Pinterest.', retry: 'Reintentar', loading: 'Cargando tableros…' },
  'pt-br': { label: 'Pasta', choose: 'Selecione uma pasta', more: 'Mais pastas', empty: 'Nenhuma pasta pública. Crie uma pasta no Pinterest.', failed: 'Não foi possível carregar as pastas.', lost: 'Reconecte o perfil do Pinterest.', retry: 'Tentar de novo', loading: 'Carregando pastas…' },
  de: { label: 'Pinnwand', choose: 'Pinnwand wählen', more: 'Weitere Pinnwände', empty: 'Keine öffentlichen Pinnwände. Erstelle eine Pinnwand auf Pinterest.', failed: 'Pinnwände konnten nicht geladen werden.', lost: 'Verbinde das Pinterest-Profil erneut.', retry: 'Erneut versuchen', loading: 'Pinnwände werden geladen…' },
  fr: { label: 'Tableau', choose: 'Sélectionnez un tableau', more: 'Autres tableaux', empty: 'Aucun tableau public. Créez un tableau sur Pinterest.', failed: 'Impossible de charger les tableaux.', lost: 'Reconnectez le profil Pinterest.', retry: 'Réessayer', loading: 'Chargement des tableaux…' },
};

type BoardPage = { boards: PinterestBoard[]; nextBookmark: string | null };

/** The public board a Pinterest post goes to; the composer sends its id with the post (pinterestBoardId). */
export function PinterestBoardField({ accountId, lang, value, onChange, className }: {
  accountId: string; lang: StudioLanguage; value: string; onChange: (id: string) => void; className: string;
}) {
  const t = copy[lang];
  const [boards, setBoards] = useState<PinterestBoard[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'lost'>('loading');
  const active = useRef<AbortController | null>(null);

  async function load(bookmark: string | null) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState('loading');
    try {
      const params = new URLSearchParams({ accountId });
      if (bookmark) params.set('bookmark', bookmark);
      const page = await studioRequest<BoardPage>('/pinterest/boards?' + params, { signal: controller.signal });
      if (controller.signal.aborted) return;
      // Video Pins in the studio go to public boards only: the post is public once Pinterest grants Standard access.
      const open = page.boards.filter(board => board.privacy === 'PUBLIC');
      setBoards(previous => [...new Map([...(bookmark ? previous : []), ...open].map(board => [board.id, board])).values()]);
      setNext(page.nextBookmark && page.nextBookmark !== bookmark ? page.nextBookmark : null);
      setState('ready');
    } catch (error) {
      if (!controller.signal.aborted) setState(error instanceof StudioError && error.code === 'channel_lost' ? 'lost' : 'failed');
    }
  }

  useEffect(() => {
    setBoards([]);
    setNext(null);
    void load(null);
    return () => active.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  // The only public board is the obvious choice.
  useEffect(() => {
    if (state === 'ready' && !next && boards.length === 1 && !value) onChange(boards[0].id);
  }, [state, next, boards, value, onChange]);

  return <div className="grid gap-1.5 text-sm">
    <label className="grid gap-1.5 font-semibold">{t.label}
      <select data-field="pinterest-board" required value={value} disabled={!boards.length} onChange={event => onChange(event.target.value)} className={className}>
        <option value="">{t.choose}</option>
        {boards.map(board => <option key={board.id} value={board.id}>{board.name}</option>)}
      </select>
    </label>
    {state === 'loading' && <p role="status" className="text-xs text-slate-600">{t.loading}</p>}
    {state === 'ready' && !boards.length && !next && <p role="status" className="text-xs text-slate-700">{t.empty}</p>}
    {(state === 'failed' || state === 'lost') && <p role="alert" className="text-xs text-rose-800">{state === 'lost' ? t.lost : t.failed}{' '}
      {state === 'failed' && <button type="button" className="font-semibold underline" onClick={() => void load(null)}>{t.retry}</button>}</p>}
    {state === 'ready' && next && <button type="button" className="min-h-10 justify-self-start font-semibold text-[#214bbb]" onClick={() => void load(next)}>{t.more}</button>}
  </div>;
}
