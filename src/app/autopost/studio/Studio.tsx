'use client';
import { rememberLanguage, savedLanguage } from '../launch-language';
import { documentLabels, isStudioLanguage, marketLabels, marketLang, marketManifest, marketPath, productDescriptor, productDocumentPath, productName, studioLanguages,
  type StudioLanguage } from '../market-locales';
import { extraMarketCopy } from '../market-copy/extra';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { signOut } from 'next-auth/react';
import { ArrowLeft, ChevronLeft, ChevronRight, CreditCard, ExternalLink, Film, Layers, LogOut, MessageSquare, Plus, Radio, Search, UserX } from 'lucide-react';
import { useLocaleStore } from '@/stores/useLocaleStore';
import { cn } from '@/lib/utils';
import { InstallStudio } from '../InstallStudio';
import { ChannelRail, ChannelsPanel, type StudioNetwork } from './ChannelsPanel';
import { EmptySchedule } from './EmptySchedule';
import { Composer } from './Composer';
import { PostDetails } from './PostDetails';
import { PlansPanel } from './PlansPanel';
import { PolicyUpdateDialog } from '@/components/legal/PolicyUpdateDialog';
import { platformLabel, StudioError, studioRequest, type ComposerStart, type StudioData } from './studio-api';
import type { MobilePost } from '@/lib/autopost/present';

type Tab = 'schedule' | 'stock' | 'history';
type Language = StudioLanguage;
const titles = {
  ru: {
    schedule: 'Расписание',
    stock: 'В запасе',
    history: 'История',
    create: 'Новый ролик',
    language: 'Язык',
    calendar: 'Календарь',
    channels: 'Каналы',
    queue: 'Публикации',
    search: 'Найти ролик',
    allDates: 'Все даты', clear: 'Сбросить фильтры', weekEmpty: 'На выбранные даты публикаций пока нет.', count: 'Публикаций',
    all: 'Все площадки',
    next: 'Следующий выход',
    empty: 'Здесь пока нет роликов',
    retry: 'Обновить',
    loadError: 'Данные не обновились. Проверьте интернет и нажмите «Обновить».',
    connect: 'Подключить канал', backPlatform: 'В TubeForge', dates: 'Даты публикации',
    connectionCancelled: 'Вы отменили подключение. Можно выбрать площадку снова.',
    connectionExpired: 'Время подключения истекло. Начните заново из этого кабинета.',
    connectionFailed: 'Канал не подключён. Проверьте разрешения аккаунта и повторите попытку.',
    connectionUploadPermission: "Подключите YouTube ещё раз и разрешите загрузку видео.",
    connectionSocialPermission: "Подключите площадку заново, выберите нужный аккаунт и подтвердите запрошенные разрешения.",
    connectionReadPermission: "Подключите YouTube ещё раз и разрешите просмотр сведений о канале.",
    connectionTaken: 'Этот канал уже связан с другим профилем TubeForge.',
    connectionMissing: 'В выбранном аккаунте не найден подходящий канал.',
    connectionBusy: 'Слишком много попыток. Попробуйте через несколько минут.',
    added: 'Канал подключён',
    pastWeek: 'Прошлая неделя',
    nextWeek: 'Следующая неделя',
    filterEmpty: 'По этим фильтрам ничего не найдено',
    openPost: 'Открыть публикацию',
    noTitle: 'Без названия',
  },
  en: {
    schedule: 'Schedule',
    stock: 'In stock',
    history: 'History',
    create: 'New video',
    language: 'Language',
    calendar: 'Calendar',
    channels: 'Channels',
    queue: 'Publishing',
    search: 'Find a video',
    allDates: 'All dates', clear: 'Clear filters', weekEmpty: 'No publications scheduled for these dates.', count: 'Publications',
    all: 'All platforms',
    next: 'Next to publish',
    empty: 'No videos here yet',
    retry: 'Refresh',
    loadError: 'Could not refresh the workspace. Check your connection and try again.',
    connect: 'Connect a channel', backPlatform: 'Back to TubeForge', dates: 'Publishing dates',
    connectionCancelled: 'Connection cancelled. You can choose a platform again.',
    connectionExpired: 'This connection expired. Start again from this workspace.',
    connectionFailed: 'Channel not connected. Check the account permissions and try again.',
    connectionUploadPermission: "Connect YouTube again and allow video uploads.",
    connectionSocialPermission: "Reconnect the platform, select the account you want to use, and grant the requested permissions.",
    connectionReadPermission: "Connect YouTube again and allow access to view your channel.",
    connectionTaken: 'This channel is already linked to a different TubeForge profile.',
    connectionMissing: 'No eligible channel was found in the selected account.',
    connectionBusy: 'Too many attempts. Try again in a few minutes.',
    added: 'Channel connected',
    pastWeek: 'Previous week',
    nextWeek: 'Next week',
    filterEmpty: 'No results for these filters',
    openPost: 'Open publication',
    noTitle: 'Untitled',
  },
  es: {
    schedule: "Calendario",
    stock: "En reserva",
    history: "Historial",
    create: "Nuevo vídeo",
    language: "Idioma",
    calendar: "Calendario",
    channels: "Canales",
    queue: "Publicaciones",
    search: "Buscar un vídeo",
    allDates: "Todas las fechas", clear: "Borrar filtros", weekEmpty: "No hay publicaciones en estas fechas.", count: "Publicaciones",
    all: "Todas las plataformas",
    next: "Próxima publicación",
    empty: "Aún no hay vídeos",
    retry: "Actualizar",
    loadError: "No se pudo actualizar el espacio. Comprueba tu conexión e inténtalo de nuevo.",
    connect: "Conectar un canal", backPlatform: "Volver a TubeForge", dates: "Fechas de publicación",
    connectionCancelled: "Conexión cancelada. Puedes volver a elegir una plataforma.",
    connectionExpired: "La conexión ha caducado. Iníciala otra vez desde este espacio.",
    connectionFailed: "El canal no se ha conectado. Comprueba los permisos de la cuenta e inténtalo de nuevo.",
    connectionUploadPermission: "Vuelve a conectar YouTube y permite que se suban vídeos.",
    connectionSocialPermission: "Vuelve a conectar la plataforma, selecciona la cuenta que quieres usar y concede los permisos solicitados.",
    connectionReadPermission: "Vuelve a conectar YouTube y permite el acceso a los datos de tu canal.",
    connectionTaken: "El canal ya está vinculado a otro perfil de TubeForge.",
    connectionMissing: "No se encontró un canal compatible en la cuenta seleccionada.",
    connectionBusy: "Demasiados intentos. Vuelve a intentarlo en unos minutos.",
    added: "Canal conectado",
    pastWeek: "Semana anterior",
    nextWeek: "Semana siguiente",
    filterEmpty: "Sin resultados con estos filtros",
    openPost: "Abrir publicación",
    noTitle: "Sin título",
  },
  "pt-br": {
    schedule: "Agenda",
    stock: "Na reserva",
    history: "Histórico",
    create: "Novo vídeo",
    language: "Idioma",
    calendar: "Calendário",
    channels: "Canais",
    queue: "Publicações",
    search: "Buscar vídeo",
    allDates: "Todas as datas", clear: "Limpar filtros", weekEmpty: "Nenhuma publicação agendada para estas datas.", count: "Publicações",
    all: "Todas as plataformas",
    next: "Próxima publicação",
    empty: "Nenhum vídeo por aqui",
    retry: "Atualizar",
    loadError: "Não foi possível atualizar o espaço. Confira a conexão e tente novamente.",
    connect: "Conectar um canal", backPlatform: "Voltar ao TubeForge", dates: "Datas de publicação",
    connectionCancelled: "Conexão cancelada. Você pode escolher a plataforma novamente.",
    connectionExpired: "A conexão expirou. Inicie novamente por este espaço.",
    connectionFailed: "O canal não foi conectado. Confira as permissões da conta e tente novamente.",
    connectionUploadPermission: "Conecte o YouTube novamente e permita o envio de vídeos.",
    connectionSocialPermission: "Conecte a plataforma novamente, selecione a conta desejada e conceda as permissões solicitadas.",
    connectionReadPermission: "Conecte o YouTube novamente e permita o acesso aos dados do seu canal.",
    connectionTaken: "O canal já está vinculado a outro perfil do TubeForge.",
    connectionMissing: "Nenhum canal compatível foi encontrado na conta selecionada.",
    connectionBusy: "Muitas tentativas. Tente novamente em alguns minutos.",
    added: "Canal conectado",
    pastWeek: "Semana anterior",
    nextWeek: "Próxima semana",
    filterEmpty: "Nenhum resultado com estes filtros",
    openPost: "Abrir publicação",
    noTitle: "Sem título",
  },
  de: {
    schedule: "Zeitplan",
    stock: "Im Vorrat",
    history: "Verlauf",
    create: "Neues Video",
    language: "Sprache",
    calendar: "Kalender",
    channels: "Kanäle",
    queue: "Veröffentlichungen",
    search: "Video suchen",
    allDates: "Alle Termine", clear: "Filter zurücksetzen", weekEmpty: "Für diesen Zeitraum sind keine Veröffentlichungen geplant.", count: "Beiträge",
    all: "Alle Plattformen",
    next: "Nächste Veröffentlichung",
    empty: "Noch keine Videos",
    retry: "Aktualisieren",
    loadError: "Der Arbeitsbereich konnte nicht aktualisiert werden. Prüfe die Verbindung und versuche es erneut.",
    connect: "Kanal verbinden", backPlatform: "Zurück zu TubeForge", dates: "Veröffentlichungstermine",
    connectionCancelled: "Verbindung abgebrochen. Du kannst die Plattform erneut auswählen.",
    connectionExpired: "Diese Verbindung ist abgelaufen. Starte sie in diesem Arbeitsbereich erneut.",
    connectionFailed: "Kanal nicht verbunden. Prüfe die Kontoberechtigungen und versuche es erneut.",
    connectionUploadPermission: "Verbinde YouTube erneut und erlaube das Hochladen von Videos.",
    connectionSocialPermission: "Verbinde die Plattform erneut, wähle das gewünschte Konto und erteile die angeforderten Berechtigungen.",
    connectionReadPermission: "Verbinde YouTube erneut und erlaube den Zugriff auf deine Kanalinformationen.",
    connectionTaken: "Der Kanal ist bereits mit einem anderen TubeForge-Profil verbunden.",
    connectionMissing: "Im ausgewählten Konto wurde kein unterstützter Kanal gefunden.",
    connectionBusy: "Zu viele Versuche. Versuche es in ein paar Minuten erneut.",
    added: "Kanal verbunden",
    pastWeek: "Vorherige Woche",
    nextWeek: "Nächste Woche",
    filterEmpty: "Keine Treffer für diese Filter",
    openPost: "Beitrag öffnen",
    noTitle: "Ohne Titel",
  },
  fr: {
    schedule: "Calendrier",
    stock: "En réserve",
    history: "Historique",
    create: "Nouvelle vidéo",
    language: "Langue",
    calendar: "Calendrier",
    channels: "Chaînes",
    queue: "Publication",
    search: "Rechercher une vidéo",
    allDates: "Toutes les dates", clear: "Effacer les filtres", weekEmpty: "Aucune publication prévue pour ces dates.", count: "Publications",
    all: "Toutes les plateformes",
    next: "Prochaine publication",
    empty: "Aucune vidéo pour le moment",
    retry: "Actualiser",
    loadError: "Impossible d’actualiser l’espace. Vérifiez votre connexion et réessayez.",
    connect: "Associer une chaîne", backPlatform: "Retour à TubeForge", dates: "Dates de publication",
    connectionCancelled: "Connexion annulée. Vous pouvez choisir à nouveau une plateforme.",
    connectionExpired: "La connexion a expiré. Relancez-la depuis cet espace.",
    connectionFailed: "Chaîne non connectée. Vérifiez les autorisations du compte et réessayez.",
    connectionUploadPermission: "Reconnectez YouTube et autorisez la mise en ligne de vidéos.",
    connectionSocialPermission: "Reconnectez la plateforme, sélectionnez le compte souhaité et accordez les autorisations demandées.",
    connectionReadPermission: "Reconnectez YouTube et autorisez la consultation des informations de votre chaîne.",
    connectionTaken: "La chaîne est déjà associée à un autre profil TubeForge.",
    connectionMissing: "Aucune chaîne compatible trouvée dans le compte sélectionné.",
    connectionBusy: "Trop de tentatives. Réessayez dans quelques minutes.",
    added: "Chaîne connectée",
    pastWeek: "Semaine précédente",
    nextWeek: "Semaine suivante",
    filterEmpty: "Aucun résultat pour ces filtres",
    openPost: "Ouvrir la publication",
    noTitle: "Sans titre",
  },
};
const statusText: Record<Language, Record<MobilePost['status'], string>> = {
  ru: { ready: 'В запасе', scheduled: 'Запланирован', uploading: 'Загрузка', processing: 'Обработка', published: 'Вышел', failed: 'Ошибка', cancelled: 'Отменён' },
  en: { ready: 'In stock', scheduled: 'Scheduled', uploading: 'Uploading', processing: 'Processing', published: 'Published', failed: 'Needs attention', cancelled: 'Cancelled' },
  es: { ready: "En reserva", scheduled: "Programado", uploading: "Subiendo", processing: "Procesando", published: "Publicados", failed: "Necesitan atención", cancelled: "Cancelado" },
  "pt-br": { ready: "Na reserva", scheduled: "Agendado", uploading: "Enviando", processing: "Processando", published: "Publicados", failed: "Precisam de atenção", cancelled: "Cancelado" },
  de: { ready: "Im Vorrat", scheduled: "Geplant", uploading: "Wird hochgeladen", processing: "In Verarbeitung", published: "Veröffentlicht", failed: "Handlungsbedarf", cancelled: "Abgebrochen" },
  fr: { ready: "En réserve", scheduled: "Planifiée", uploading: "En cours d’envoi", processing: "Traitement en cours", published: "Publiées", failed: "À vérifier", cancelled: "Annulée" },
};
const tone: Record<MobilePost['status'], string> = {
  ready: 'text-slate-600', scheduled: 'text-blue-700', uploading: 'text-blue-700', processing: 'text-blue-700',
  published: 'text-emerald-700', failed: 'text-rose-700', cancelled: 'text-slate-600',
};
const tabStatus: Record<Tab, MobilePost['status'][]> = {
  schedule: ['scheduled', 'uploading', 'processing', 'failed'],
  stock: ['ready'],
  history: ['published', 'cancelled'],
};
const channelPlanLimit: Record<Language, string> = {
  ru: 'На вашем тарифе закончились места для каналов. Отключите один из каналов или выберите тариф больше в разделе «Тарифы».',
  en: 'Your plan has no room for another channel. Disconnect a channel or choose a larger plan in Plans.',
  es: 'Tu plan no tiene espacio para otro canal. Desconecta un canal o elige un plan mayor en Planes.',
  'pt-br': 'Seu plano não tem espaço para outro canal. Desconecte um canal ou escolha um plano maior em Planos.',
  de: 'Dein Tarif hat keinen Platz für einen weiteren Kanal. Trenne einen Kanal oder wähle unter Tarife einen größeren Tarif.',
  fr: 'Votre forfait n’a plus de place pour une autre chaîne. Déconnectez une chaîne ou choisissez un forfait plus grand dans Forfaits.',
};
const facebookNoPage: Record<Language, string> = {
  ru: 'Страница Facebook не найдена. Подключите заново и отметьте хотя бы одну страницу, которой вы управляете.',
  en: 'No Facebook Page was found. Reconnect and select at least one Page you manage.',
  es: 'No se encontró ninguna página de Facebook. Vuelve a conectar y selecciona al menos una página que administres.',
  'pt-br': 'Nenhuma Página do Facebook foi encontrada. Reconecte e selecione pelo menos uma Página que você gerencia.',
  de: 'Keine Facebook-Seite gefunden. Verbinde erneut und wähle mindestens eine Seite aus, die du verwaltest.',
  fr: 'Aucune Page Facebook trouvée. Reconnectez-vous et sélectionnez au moins une Page que vous gérez.',
};
/** Pinterest video Pins need a public board; the connection stops before a channel exists without one. */
const pinterestNoBoard: Record<Language, string> = {
  ru: 'На Pinterest нет публичной доски. Создайте её на Pinterest и подключите профиль снова.',
  en: 'Your Pinterest profile has no public board. Create one on Pinterest, then connect again.',
  es: 'Tu perfil de Pinterest no tiene ningún tablero público. Crea uno en Pinterest y vuelve a conectar.',
  'pt-br': 'Seu perfil do Pinterest não tem nenhuma pasta pública. Crie uma no Pinterest e conecte novamente.',
  de: 'Dein Pinterest-Profil hat keine öffentliche Pinnwand. Erstelle eine auf Pinterest und verbinde dich erneut.',
  fr: 'Votre profil Pinterest n’a aucun tableau public. Créez-en un sur Pinterest, puis reconnectez-vous.',
};
/** Bluesky sign-in problems: the typed handle, an unanswered server, a sign-in to another account than the typed one. */
const blueskyErrors: Record<Language, { handle: string; provider: string; otherAccount: string }> = {
  ru: { handle: 'Аккаунт Bluesky с таким именем не найден. Проверьте имя пользователя, например name.bsky.social.', provider: 'Bluesky не ответил. Попробуйте через минуту.', otherAccount: 'Вход выполнен в другой аккаунт Bluesky, не в указанный. Подключите заново и войдите в нужный аккаунт.' },
  en: { handle: 'No Bluesky account was found for this handle. Check it, for example name.bsky.social.', provider: 'Bluesky did not answer. Try again in a minute.', otherAccount: 'You signed in to a different Bluesky account than the one you entered. Reconnect and sign in to that account.' },
  es: { handle: 'No se encontró ninguna cuenta de Bluesky con ese usuario. Revísalo, por ejemplo name.bsky.social.', provider: 'Bluesky no respondió. Inténtalo de nuevo en un minuto.', otherAccount: 'Iniciaste sesión en otra cuenta de Bluesky, no en la indicada. Vuelve a conectar e inicia sesión en esa cuenta.' },
  'pt-br': { handle: 'Nenhuma conta do Bluesky foi encontrada com esse usuário. Confira, por exemplo name.bsky.social.', provider: 'O Bluesky não respondeu. Tente novamente em um minuto.', otherAccount: 'Você entrou em outra conta do Bluesky, não na informada. Reconecte e entre nessa conta.' },
  de: { handle: 'Für dieses Handle wurde kein Bluesky-Konto gefunden. Prüfe es, zum Beispiel name.bsky.social.', provider: 'Bluesky hat nicht geantwortet. Versuche es in einer Minute erneut.', otherAccount: 'Du hast dich bei einem anderen Bluesky-Konto angemeldet als angegeben. Verbinde erneut und melde dich bei diesem Konto an.' },
  fr: { handle: 'Aucun compte Bluesky ne correspond à ce pseudo. Vérifiez-le, par exemple name.bsky.social.', provider: 'Bluesky n’a pas répondu. Réessayez dans une minute.', otherAccount: 'Vous vous êtes connecté à un autre compte Bluesky que celui indiqué. Reconnectez-vous avec ce compte.' },
};
const vimeoUploadPending: Record<Language, string> = {
  ru: 'Vimeo ещё не одобрил загрузку для приложения. Подключите Vimeo после одобрения.',
  en: 'Vimeo has not approved uploads for this app yet. Connect Vimeo once it is approved.',
  es: 'Vimeo todavía no ha aprobado las subidas para esta aplicación. Conecta Vimeo cuando lo apruebe.',
  'pt-br': 'O Vimeo ainda não aprovou envios para este aplicativo. Conecte o Vimeo depois da aprovação.',
  de: 'Vimeo hat das Hochladen für diese App noch nicht freigegeben. Verbinde Vimeo nach der Freigabe.',
  fr: 'Vimeo n’a pas encore autorisé les envois pour cette application. Connectez Vimeo après l’autorisation.',
};
const plansTitle: Record<Language, string> = { ru: 'Тарифы', en: 'Plans', es: 'Planes', 'pt-br': 'Planos', de: 'Tarife', fr: 'Forfaits' };
/** Sign-out and account deletion, always reachable from the studio (Meta and Apple review this). */
const accountCopy: Record<Language, { signOut: string; deleteAccount: string }> = {
  ru: { signOut: 'Выйти', deleteAccount: 'Удалить аккаунт' },
  en: { signOut: 'Sign out', deleteAccount: 'Delete account' },
  es: { signOut: 'Cerrar sesión', deleteAccount: 'Eliminar cuenta' },
  'pt-br': { signOut: 'Sair', deleteAccount: 'Excluir conta' },
  de: { signOut: 'Abmelden', deleteAccount: 'Konto löschen' },
  fr: { signOut: 'Se déconnecter', deleteAccount: 'Supprimer le compte' },
};
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A5BFF]';

function dayKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function withDayOffset(date: Date, offset: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + offset);
  return result;
}

function safePlatformUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && ['www.youtube.com', 'www.instagram.com', 'www.tiktok.com', 'www.facebook.com', 'bsky.app', 'www.threads.com', 'threads.com', 'www.threads.net', 'threads.net', 'www.linkedin.com', 'www.pinterest.com'].includes(url.hostname)) return url.href;
  } catch { /* The queue can contain historical external links. */ }
  return null;
}

export function Studio({ initialLanguage, launchLanguage }: { initialLanguage?: StudioLanguage; launchLanguage?: StudioLanguage } = {}) {
  const locale = useLocaleStore((s) => s.locale);
  const t = useLocaleStore((s) => s.t);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const [choice, setChoice] = useState<StudioLanguage | undefined>(initialLanguage ?? launchLanguage);
  const lang = choice ?? (isStudioLanguage(locale) ? locale : 'en');
  const market = extraMarketCopy(lang);
  // A studio language restored from storage also drives the shared labels (support, install), or they stay in the site language.
  useEffect(() => {
    if ((lang === 'en' || lang === 'ru' || lang === 'es') && locale !== lang) setLocale(lang);
  }, [lang, locale, setLocale]);
  useEffect(() => {
    try {
      if (initialLanguage) rememberLanguage(initialLanguage);
      else {
        const saved = savedLanguage() ?? null;
        if (isStudioLanguage(saved)) setChoice(saved);
      }
    } catch { /* Storage is optional in private browsing. */ }
  }, [initialLanguage]);
  useEffect(() => {
    const previous = document.documentElement.lang;
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const previousManifest = manifest?.getAttribute('href');
    const title = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    const previousTitle = title?.content;
    document.documentElement.lang = marketLang(lang);
    document.title = productName(lang);
    if (manifest) manifest.href = marketManifest(lang);
    if (title) title.content = productName(lang);
    return () => {
      document.documentElement.lang = previous;
      if (manifest && previousManifest) manifest.href = previousManifest;
      if (title && previousTitle) title.content = previousTitle;
    };
  }, [lang]);
  const switchLanguage = (code: string) => {
    if (!isStudioLanguage(code)) return;
    setChoice(code);
    if (code === 'en' || code === 'ru' || code === 'es') setLocale(code);
    rememberLanguage(code);
    const next = new URL(window.location.href);
    next.searchParams.delete('launchLang');
    next.searchParams.set('lang', code);
    window.history.replaceState(window.history.state, '', next.pathname + next.search);
  };
  const extra = {
    en: ['Workspace sections', 'Schedule saved', ' to '], ru: ['Разделы кабинета', 'Расписание сохранено', ' до '],
    es: ['Secciones del estudio', 'Calendario guardado', ' al '], 'pt-br': ['Seções do estúdio', 'Agenda salva', ' a '],
    de: ['Bereiche des Studios', 'Zeitplan gespeichert', ' bis '], fr: ['Rubriques du studio', 'Calendrier enregistré', ' au '],
  }[lang];
  const c = titles[lang];
  const [data, setData] = useState<StudioData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('schedule');
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get('view');
  const surface = view === 'channels' ? 'channels' : view === 'plans' ? 'plans' : 'queue';
  const setSurface = (value: 'queue' | 'channels' | 'plans') => {
    const query = new URLSearchParams();
    if (value !== 'queue') query.set('view', value);
    if (lang !== 'en' || params.has('lang')) query.set('lang', lang);
    router.push('/autopost/studio' + (query.size ? '?' + query.toString() : ''), { scroll: false });
  };
  const [opening, setOpening] = useState<StudioNetwork | 'mastodon' | 'vimeo' | null>(null);
  const openingRef = useRef(false);
  const [connectError, setConnectError] = useState('');
  const [network, setNetwork] = useState('');
  const [query, setQuery] = useState('');
  const [week, setWeek] = useState(() => {
    const date = new Date();
    return withDayOffset(date, -((date.getDay() + 6) % 7));
  });
  const [weekOnly, setWeekOnly] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [compose, setCompose] = useState<ComposerStart | null>(null);
  const [selectedPost, setSelectedPost] = useState<MobilePost | null>(null);
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController | null>(null);
  const account = accountCopy[lang];
  const [leaving, setLeaving] = useState(false);
  // The TubeForge session ends; the sign-in screen opens in the studio language and leads back to the studio.
  async function leave() {
    if (leaving) return;
    setLeaving(true);
    const back = '/autopost/studio' + (lang === 'en' ? '' : '?lang=' + lang);
    try { await signOut({ redirectTo: '/autopost/login?callbackUrl=' + encodeURIComponent(back) }); }
    catch { setLeaving(false); }
  }

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await studioRequest<StudioData>('', { signal: controller.signal });
      if (!controller.signal.aborted) { setData(result); setError(''); }
    } catch (reason) {
      if (!controller.signal.aborted && reason instanceof StudioError && reason.code === 'unauthorized') {
        setData(null);
        router.replace('/autopost/login?callbackUrl=' + encodeURIComponent('/autopost/studio' + window.location.search));
        return;
      }
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'unavailable');
    }
  }, [router]);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 30_000);
    return () => { window.clearInterval(interval); request.current?.abort(); };
  }, [load]);

  const channels = data?.channels;
  const posts = data?.posts;
  const byChannel = useMemo(() => new Map((channels ?? []).map((channel) => [channel.id, channel])), [channels]);
  const selectedChannel = selectedPost ? byChannel.get(selectedPost.channelId) : undefined;
  const visibleWeek = Array.from({ length: 7 }, (_, index) => withDayOffset(week, index));
  const weekStart = dayKey(week);
  const weekEnd = dayKey(visibleWeek[6]);
  const filtered = (posts ?? []).filter((post) => (
    tabStatus[tab].includes(post.status)
    && (!network || byChannel.get(post.channelId)?.platform === network)
    && (!query || (post.title + ' ' + (byChannel.get(post.channelId)?.title ?? '')).toLowerCase().includes(query.trim().toLowerCase()))
  ));
  const counts = new Map<string, number>();
  const matching = filtered.filter((post) => {
    const date = post.publishAt ? dayKey(new Date(post.publishAt)) : '';
    if (date) counts.set(date, (counts.get(date) ?? 0) + 1);
    return day ? date === day : !weekOnly || (date >= weekStart && date <= weekEnd);
  });
  function resetFilters() {
    setQuery(''); setNetwork(''); setDay(null); setWeekOnly(false);
  }
  const next = posts?.find((post) => post.status === 'scheduled' && post.publishAt);
  const time = (value: string) => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  const hasChannel = channels?.some((channel) => channel.available && channel.connection === 'ok') ?? false;
  const today = dayKey(new Date());
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zoneLabel = new Intl.DateTimeFormat(lang, { timeZoneName: 'short' }).formatToParts(new Date()).find(part => part.type === 'timeZoneName')?.value;
  const endOfWeek = visibleWeek[6];
  const startLabel = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: week.getFullYear() !== endOfWeek.getFullYear() ? 'numeric' : undefined }).format(week);
  const endLabel = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(endOfWeek);
  const weekLabel = (lang === 'ru' ? 'От ' : '') + startLabel + extra[2] + endLabel;
  const chooseChannels = surface !== 'plans' && (surface === 'channels' || (!!data && !data.channels.length && !data.posts.length));
  const returnedChannel = params.get('status') === 'ok' ? byChannel.get(params.get('channelId') ?? '') : null;
  const reason = params.get('status') === 'error' ? params.get('reason') : null;
  const reasonLabel = reason === 'cancelled' ? c.connectionCancelled
    : reason === 'signed_out' || reason === 'expired' ? c.connectionExpired
    : reason === 'social_scope_missing' ? c.connectionSocialPermission
    : reason === 'scope_missing' ? c.connectionUploadPermission
    : reason === 'read_scope_missing' ? c.connectionReadPermission
    : reason === 'channel_taken' ? c.connectionTaken
    : reason === 'vimeo_upload_pending' ? vimeoUploadPending[lang]
    : reason === 'facebook_no_page' ? facebookNoPage[lang]
    : reason === 'pinterest_no_board' ? pinterestNoBoard[lang]
    : reason === 'bluesky_other_account' ? blueskyErrors[lang].otherAccount
    : reason === 'plan_limit' ? channelPlanLimit[lang]
    : reason === 'no_channel' || reason === 'social_no_channel' ? c.connectionMissing : c.connectionFailed;
  const startVideo = (initial: ComposerStart = {}) => {
    setNotice('');
    setCompose({ ...initial, day: day && day >= today ? day : undefined });
  };

  useEffect(() => {
    // Browsers can restore a returning OAuth tab from the back-forward cache.
    const reset = () => { openingRef.current = false; setOpening(null); };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  async function connect(platform: StudioNetwork | 'mastodon' | 'vimeo', _includeSecretBoards = false, handle?: string) {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(platform);
    setConnectError('');
    try {
      const { authorizationUrl } = await studioRequest<{ authorizationUrl: string }>('/connect', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, lang, ...(platform === 'bluesky' && handle ? { handle } : {}),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }),
      });
      window.location.assign(authorizationUrl);
    } catch (e) {
      openingRef.current = false;
      setOpening(null);
      const code = e instanceof StudioError ? e.code : '';
      setConnectError(code === 'rate_limited' ? c.connectionBusy
        : platform === 'bluesky' && code === 'handle_not_found' ? blueskyErrors[lang].handle
        : platform === 'bluesky' && code === 'provider_error' ? blueskyErrors[lang].provider : c.connectionFailed);
    }
  }

  return (
    <div className="autopost-studio min-h-dvh bg-[#f2f4f8] text-[#15203a] selection:bg-[#dbe5ff]">
      <div className="mx-auto grid max-w-[1600px] md:grid-cols-[222px_minmax(0,1fr)]">
        <aside className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-b border-[#dfe5ef] bg-[#f9fafc] px-4 pt-3 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:items-stretch md:border-b-0 md:border-r md:px-5 md:pt-7">
          <Link href={marketPath(lang)} className={cn('inline-flex items-center gap-3 rounded-lg font-semibold', focus)}>
            <Image src="/autopost/icon.png" width={34} height={34} alt="" className="rounded-lg" />
            <span>{productName(lang)}{lang !== "ru" && <span className="block text-xs font-medium text-[#526078]">{productDescriptor[lang]}</span>}</span>
          </Link>
          <nav aria-label={extra[0]} className="col-span-2 row-start-2 mt-3 grid grid-cols-2 gap-1 pb-2 md:mt-10 md:flex md:flex-col md:gap-2">
            <button type="button" aria-pressed={surface === 'queue'} onClick={() => setSurface('queue')} className={cn('flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-semibold hover:bg-white sm:px-3 sm:text-sm md:justify-start', surface === 'queue' && 'bg-[#e5ecff] text-[#214bbb]', focus)}><Layers size={17} aria-hidden />{c.queue}</button>
            <button type="button" aria-pressed={surface === 'channels'} onClick={() => setSurface('channels')} className={cn('flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-semibold hover:bg-white sm:px-3 sm:text-sm md:justify-start', surface === 'channels' && 'bg-[#e5ecff] text-[#214bbb]', focus)}><Radio size={17} aria-hidden />{c.channels}</button>
            <button type="button" aria-pressed={surface === 'plans'} onClick={() => setSurface('plans')} className={cn('flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-semibold hover:bg-white sm:px-3 sm:text-sm md:justify-start', surface === 'plans' && 'bg-[#e5ecff] text-[#214bbb]', focus)}><CreditCard size={17} aria-hidden />{plansTitle[lang]}</button>
          </nav>
          <div className="col-start-2 row-start-1 flex items-center gap-0.5 md:mt-auto md:flex-col md:items-stretch md:border-t md:border-[#dfe5ef] md:py-4">
            <Link href="/dashboard" aria-label={c.backPlatform} title={c.backPlatform} className={cn('inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-sm text-[#485a74] hover:bg-white md:justify-start', focus)}><ArrowLeft size={16} aria-hidden /><span className="hidden md:inline">{c.backPlatform}</span></Link>
            <Link href={lang === 'en' ? '/support' : '/support?lang=' + lang} aria-label={(market?.support ?? t('autopost.support'))} title={(market?.support ?? t('autopost.support'))} className={cn('inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-white md:justify-start', focus)}><MessageSquare size={16} aria-hidden /><span className="hidden md:inline">{(market?.support ?? t('autopost.support'))}</span></Link>
            <InstallStudio compactOnMobile messages={market} />
            {/* On phones these two sit in the page footer, so the top bar keeps room for the product name. */}
            <button type="button" data-action="sign-out" disabled={leaving} onClick={() => void leave()} className={cn('hidden min-h-10 items-center gap-2 rounded-lg px-2 text-sm text-[#485a74] hover:bg-white disabled:opacity-60 md:inline-flex md:justify-start', focus)}><LogOut size={16} aria-hidden />{account.signOut}</button>
            <a href={productDocumentPath(lang, 'delete-account')} className={cn('hidden min-h-10 items-center gap-2 rounded-lg px-2 text-sm text-[#485a74] hover:bg-white md:inline-flex md:justify-start', focus)}><UserX size={16} aria-hidden />{account.deleteAccount}</a>
          </div>
        </aside>
        <main lang={marketLang(lang)} className="min-w-0 px-4 pb-12 pt-5 sm:px-8 md:pt-8 xl:px-12">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dbe1eb] pb-5">
            <h1 className="text-3xl font-semibold tracking-tight text-[#15203a] sm:text-4xl">{surface === 'plans' ? plansTitle[lang] : c[surface]}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label={c.language} value={lang} onChange={(event) => switchLanguage(event.target.value)} className={cn('min-h-11 rounded-lg border border-[#dbe2ef] bg-white px-2 text-sm', focus)}>
                 {studioLanguages.map(code => <option key={code} value={code}>{marketLabels[code]}</option>)}
              </select>
              {data && surface === 'queue' && hasChannel && <button type="button" onClick={() => startVideo()} className={cn('inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#2854ec] px-4 font-semibold text-white transition-colors hover:bg-[#2048cf]', focus)}><Plus size={18} aria-hidden />{c.create}</button>}
              {data && ((surface === 'channels' && data.channels.length > 0) || (!hasChannel && !chooseChannels && surface !== 'plans')) && <button type="button" onClick={() => {
                if (!chooseChannels) { setSurface('channels'); return; }
                const heading = document.getElementById('studio-add-channels');
                heading?.focus({ preventScroll: true });
                heading?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
              }} className={cn('inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#2854ec] px-4 font-semibold text-white hover:bg-[#2048cf]', focus)}><Plus size={18} aria-hidden />{c.connect}</button>}
            </div>
          </header>
          {notice && <p role="status" className="mt-4 rounded-xl bg-[#e5f4ed] p-4 text-sm font-semibold text-emerald-900">{notice}</p>}
          {error && <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 text-sm text-rose-800">{c.loadError}<button type="button" onClick={() => void load()} className={cn('font-semibold underline', focus)}>{c.retry}</button></div>}
          {!data && !error && surface !== 'plans' && <div aria-busy="true" className="mt-6 space-y-3"><div className="h-20 rounded-xl bg-white" /><div className="h-44 rounded-xl bg-white" /></div>}
          {chooseChannels && (connectError || reason) && <p role="alert" className="mt-4 rounded-xl bg-[#fff2e7] p-4 text-sm text-[#743e17]">{connectError || reasonLabel}</p>}
          {chooseChannels && returnedChannel?.connection === 'ok' && <p role="status" className="mt-4 rounded-xl bg-[#e5f4ed] p-4 text-sm font-semibold text-emerald-900">{c.added} · {returnedChannel.title}</p>}
          {data && chooseChannels && <ChannelsPanel lang={lang} data={data} opening={opening} connect={connect} refresh={() => void load()} create={channelId => startVideo({ channelId })} onRulesSaved={channel => {
            setData(current => current && ({ ...current, channels: current.channels.map(item => item.id === channel.id ? { ...item, rules: channel.rules, pausedUntil: channel.pausedUntil } : item) }));
            setNotice((extra[1] + ' · ') + channel.title);
            void load();
          }} />}
          {surface === 'plans' && <PlansPanel lang={lang} status={params.get('status')} />}
          {data && !chooseChannels && surface !== 'plans' && <div className="studio-surface mt-6 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
            <section aria-label={c.queue} className="min-w-0 overflow-hidden rounded-xl bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7ebf3] px-4 py-3 sm:px-5">
                <div className="flex flex-wrap gap-1" aria-label={c.queue}>
                  {(['schedule', 'stock', 'history'] as const).map((item) => <button key={item} type="button" onClick={() => { setTab(item); setDay(null); setWeekOnly(false); }} aria-pressed={tab === item} className={cn('min-h-9 rounded-lg px-3 text-sm font-semibold hover:bg-[#edf2ff]', tab === item ? 'bg-[#e8eeff] text-[#2048c6]' : 'text-slate-600', focus)}>{c[item]}</button>)}
                </div>
                <select aria-label={c.all} value={network} onChange={(event) => setNetwork(event.target.value)} className={cn('h-9 max-w-full rounded-lg border border-[#dbe2ef] bg-white px-2 text-sm', focus)}>
                  <option value="">{c.all}</option>
                  {Object.entries(platformLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              {tab === 'schedule' && <div className="border-b border-[#e7ebf3] px-4 py-4 sm:px-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="min-w-0"><p className="text-sm font-semibold">{weekLabel}</p><p title={zone} className="mt-0.5 text-xs text-[#526078]">{zoneLabel}</p></div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-pressed={!weekOnly && !day} onClick={() => { setWeekOnly(false); setDay(null); }} className={cn('min-h-9 rounded-md px-2 text-xs font-semibold', !weekOnly && !day ? 'bg-[#e8eeff] text-[#2048c6]' : 'text-slate-600 hover:bg-[#edf2ff]', focus)}>{c.allDates}</button>
                    <button type="button" onClick={() => { setWeekOnly(true); setWeek(withDayOffset(week, -7)); setDay(null); }} aria-label={c.pastWeek} className={cn('rounded-md p-1.5 text-slate-700 hover:bg-slate-100', focus)}><ChevronLeft size={17} aria-hidden /></button>
                    <button type="button" onClick={() => { setWeekOnly(true); setWeek(withDayOffset(week, 7)); setDay(null); }} aria-label={c.nextWeek} className={cn('rounded-md p-1.5 text-slate-700 hover:bg-slate-100', focus)}><ChevronRight size={17} aria-hidden /></button>
                  </div>
                </div>
                <div aria-label={c.dates} className="grid grid-cols-7 gap-1">
                  {visibleWeek.map((date) => {
                    const key = dayKey(date);
                    return <button key={key} type="button" aria-label={new Intl.DateTimeFormat(lang, { dateStyle: 'full' }).format(date) + '. ' + c.count + ': ' + (counts.get(key) ?? 0)} aria-current={key === today ? 'date' : undefined} aria-pressed={day === key} onClick={() => setDay(day === key ? null : key)} className={cn('grid min-h-14 place-content-center rounded-lg text-center transition-colors hover:bg-[#edf2ff]', day === key ? 'bg-[#2854ec] text-white hover:bg-[#2048cf]' : 'text-slate-700', focus)}>
                      <span className="text-xs">{new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(date)}</span>
                      <span className={cn('text-base font-semibold tabular-nums', key === today && day !== key && 'text-[#2048c6]')}>{date.getDate()}</span>
                      <span aria-hidden className={cn('mx-auto mt-1 h-1 w-3 rounded-full', counts.has(key) ? (day === key ? 'bg-white' : 'bg-[#2854ec]') : 'bg-transparent')} />
                    </button>;
                  })}
                </div>
              </div>}
              <div className="px-4 pt-4 sm:px-5">
                <label className="flex items-center gap-2 rounded-lg border border-[#dbe2ef] px-3 text-slate-600 focus-within:border-[#2854ec]">
                  <Search size={17} aria-hidden /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={c.search} placeholder={c.search} className="h-10 min-w-0 flex-1 bg-transparent text-sm text-[#15203a] outline-none placeholder:text-slate-600" />
                </label>
              </div>
              {matching.length ? <ul className="divide-y divide-[#e7ebf3] px-4 pb-2 pt-2 sm:px-5">
                {matching.map((post) => {
                  const channel = byChannel.get(post.channelId);
                  const href = post.status === 'published' ? safePlatformUrl(post.platformUrl) : null;
                  return <li key={post.id} className="flex items-center gap-3 py-3">
                    <span className="flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#ecf0f7] text-slate-500">{post.thumbnailUrl ? <img src={post.thumbnailUrl} alt="" className="size-full object-cover" loading="lazy" /> : <Film size={17} aria-hidden />}</span>
                    <div className="min-w-0 flex-1">
                      <button type="button" aria-haspopup="dialog" onClick={() => setSelectedPost(post)} className={cn('block max-w-full truncate rounded text-left text-sm font-semibold hover:text-[#234bc5] hover:underline sm:text-base', focus)}>
                        {post.title || c.noTitle}
                      </button>
                      <p className="truncate text-xs text-slate-600">{channel ? platformLabel[channel.platform] + ' · ' + channel.title : ''}{post.publishAt ? ' · ' + time(post.publishAt) : ''}</p>
                    </div>
                    <span className={cn('inline-flex max-w-28 shrink-0 items-center gap-1.5 text-right text-xs font-semibold', tone[post.status])}><span aria-hidden className="hidden size-1.5 rounded-full bg-current sm:inline-block" />{statusText[lang][post.status]}</span>
                    {href && <a href={href} target="_blank" rel="noopener noreferrer" aria-label={c.openPost} className={cn('shrink-0 rounded-md p-1.5 text-[#234bc5] hover:bg-[#edf2ff]', focus)}><ExternalLink size={16} aria-hidden /></a>}
                  </li>;
                })}
              </ul> : tab === 'schedule' && !query && !network && (!day || day >= today) && hasChannel ? <EmptySchedule lang={lang} create={file => startVideo({ file })} /> : <div className="px-5 py-8 text-sm text-slate-600"><p>{query || network ? c.filterEmpty : day || weekOnly ? c.weekEmpty : c.empty}</p>
                {(query || network || day || weekOnly) && <button type="button" onClick={resetFilters} className={cn('mt-2 min-h-10 rounded text-sm font-semibold text-[#214bbb] underline underline-offset-4', focus)}>{c.clear}</button>}
              </div>}
            </section>
            <aside className="grid gap-4">
              {next && <section className="space-y-2 rounded-2xl bg-[#1c3354] p-5 text-white">
                <h2 className="text-sm font-semibold text-[#ccdcf4]">{c.next}</h2>
                <button type="button" aria-haspopup="dialog" onClick={() => setSelectedPost(next)} className="block min-h-11 rounded text-left text-xl font-semibold leading-tight break-words underline decoration-[#627f9f] underline-offset-4 hover:decoration-white focus-visible:outline-2 focus-visible:outline-white">{next.title || c.noTitle}</button>
                {next.publishAt && <p className="text-sm text-[#d2dff0]">{time(next.publishAt)}</p>}
              </section>}
              <ChannelRail channels={data.channels} lang={lang} openChannels={() => setSurface('channels')} />
            </aside>
          </div>}
          <footer className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#dbe1eb] pt-5 text-sm text-[#485a74]">
            <a href={productDocumentPath(lang, 'privacy')} className={cn('rounded underline underline-offset-4 hover:text-[#15203a]', focus)}>{documentLabels[lang].privacy}</a>
            <a href={productDocumentPath(lang, 'terms')} className={cn('rounded underline underline-offset-4 hover:text-[#15203a]', focus)}>{documentLabels[lang].terms}</a>
            <a href={productDocumentPath(lang, 'delete-account')} className={cn('rounded underline underline-offset-4 hover:text-[#15203a] md:hidden', focus)}>{account.deleteAccount}</a>
            <button type="button" data-action="sign-out" disabled={leaving} onClick={() => void leave()} className={cn('min-h-6 rounded font-semibold text-[#214bbb] underline underline-offset-4 disabled:opacity-60 md:hidden', focus)}>{account.signOut}</button>
          </footer>
        </main>
      </div>
      {selectedPost && <PostDetails key={selectedPost.id} lang={lang} post={selectedPost}
        status={statusText[lang][selectedPost.status]}
        channel={selectedChannel ? platformLabel[selectedChannel.platform] + ' · ' + selectedChannel.title : ''}
        canPublish={Boolean(selectedChannel?.available && selectedChannel.connection === 'ok')}
        onClose={() => setSelectedPost(null)} onRefresh={() => void load()}
        onChanged={(post) => {
          setSelectedPost(null);
          resetFilters();
          setTab(post.status === 'cancelled' ? 'history' : 'schedule');
          setNotice((post.title || c.noTitle) + ' · ' + statusText[lang][post.status] + (post.publishAt ? ' · ' + time(post.publishAt) : ''));
          void load();
        }}
      />}
      <PolicyUpdateDialog lang={lang} privacyHref={productDocumentPath(lang, 'privacy')} paused={surface === 'channels'} onManage={() => setSurface('channels')} />
      {compose && channels && <Composer lang={lang} channels={channels} pinterestTrial={data?.pinterestTrial !== false} initial={compose} onClose={() => setCompose(null)} onScheduled={(post) => {
        setCompose(null);
        setSurface('queue');
        setTab(post.status === 'ready' ? 'stock' : 'schedule');
        resetFilters();
        setNotice((post.title || c.noTitle) + ' · ' + statusText[lang][post.status] + (post.publishAt ? ' · ' + time(post.publishAt) : ''));
        void load();
      }} />}
    </div>
  );
}
