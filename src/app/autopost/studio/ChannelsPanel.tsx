'use client';
import type { StudioLanguage } from '../market-locales';

import { useEffect, useState } from 'react';
import { SocialPlatformIcon } from '@/components/SocialPlatformIcon';
import { MemberVideoComposer } from './MemberVideoComposer';
import { PinterestBoards } from './PinterestBoards';
import { MastodonComposer } from './MastodonComposer';
import { VimeoComposer } from './VimeoComposer';
import { VimeoIcon } from './VimeoIcon';
import { TelegramPanel } from './TelegramPanel';
import { ChannelSchedule } from './ChannelSchedule';
import { ConfirmDialog } from './ConfirmDialog';
import { ArrowUpRight, CalendarDays, Check, CircleAlert, Link2, LockKeyhole, Plus } from 'lucide-react';
import { StudioError, studioRequest, platformLabel, type StudioChannel, type StudioData } from './studio-api';

const channelRemoveCopy = {
  ru: { action: 'Отключить', busy: 'Отключаем', confirm: 'Отключить «{title}» от студии? Доступ к аккаунту будет отозван, запланированные для него видео удалятся из студии. Уже опубликованное останется в {platform}.', uploading: 'Сейчас загружается видео. Попробуйте через несколько минут.', error: 'Не удалось отключить канал. Обновите страницу и попробуйте снова.' },
  en: { action: 'Disconnect', busy: 'Disconnecting', confirm: 'Disconnect “{title}” from the studio? We revoke access to the account and remove its scheduled videos from the studio. Posts already published stay on {platform}.', uploading: 'A video is uploading right now. Try again in a few minutes.', error: 'Could not disconnect the channel. Refresh the page and try again.' },
  es: { action: 'Desconectar', busy: 'Desconectando', confirm: '¿Desconectar «{title}» del estudio? Revocamos el acceso a la cuenta y quitamos del estudio sus videos programados. Lo ya publicado se queda en {platform}.', uploading: 'Se está subiendo un video. Inténtalo de nuevo en unos minutos.', error: 'No se pudo desconectar el canal. Actualiza la página e inténtalo de nuevo.' },
  'pt-br': { action: 'Desconectar', busy: 'Desconectando', confirm: 'Desconectar “{title}” do estúdio? Revogamos o acesso à conta e removemos do estúdio os vídeos agendados. O que já foi publicado continua no {platform}.', uploading: 'Um vídeo está sendo enviado agora. Tente novamente em alguns minutos.', error: 'Não foi possível desconectar o canal. Atualize a página e tente novamente.' },
  de: { action: 'Trennen', busy: 'Wird getrennt', confirm: '„{title}“ vom Studio trennen? Wir widerrufen den Zugriff auf das Konto und entfernen die geplanten Videos aus dem Studio. Bereits Veröffentlichtes bleibt auf {platform}.', uploading: 'Gerade wird ein Video hochgeladen. Versuche es in ein paar Minuten erneut.', error: 'Der Kanal konnte nicht getrennt werden. Lade die Seite neu und versuche es erneut.' },
  fr: { action: 'Déconnecter', busy: 'Déconnexion', confirm: 'Déconnecter « {title} » du studio ? Nous révoquons l’accès au compte et retirons du studio ses vidéos programmées. Ce qui est déjà publié reste sur {platform}.', uploading: 'Une vidéo est en cours d’envoi. Réessayez dans quelques minutes.', error: 'Impossible de déconnecter la chaîne. Actualisez la page et réessayez.' },
} as const;

export type StudioNetwork = StudioChannel['platform'];
type Language = StudioLanguage;
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
const secretBoardsLabel = {ru:'Включить секретные доски',en:'Include secret boards',es:'Incluir tableros secretos','pt-br':'Incluir pastas secretas',de:'Geheime Pinnwände einbeziehen',fr:'Inclure les tableaux secrets'};
const linkedinRemoval = {
  ru: ['Отключить в студии', 'Управлять доступом в LinkedIn'],
  en: ['Disconnect from studio', 'Manage access on LinkedIn'],
  es: ['Desconectar del estudio', 'Gestionar el acceso en LinkedIn'],
  'pt-br': ['Desconectar do estúdio', 'Gerenciar acesso no LinkedIn'],
  de: ['Vom Studio trennen', 'Zugriff bei LinkedIn verwalten'],
  fr: ['Déconnecter du studio', 'Gérer l’accès sur LinkedIn'],
};
const mastodonCopy = {
  ru: { access: 'Тестовый доступ для mastodon.social.', disconnect: 'Отключить', error: 'Не удалось подтвердить отключение. Обновите список и попробуйте снова.' },
  en: { access: 'Test access for mastodon.social.', disconnect: 'Disconnect', error: 'Could not confirm disconnection. Refresh and try again.' },
  es: { access: 'Acceso de prueba a mastodon.social.', disconnect: 'Desconectar', error: 'No se pudo confirmar la desconexión. Actualiza la página e inténtalo de nuevo.' },
  'pt-br': { access: 'Acesso de teste ao mastodon.social.', disconnect: 'Desconectar', error: 'Não foi possível confirmar a desconexão. Atualize a página e tente novamente.' },
  de: { access: 'Testzugang für mastodon.social.', disconnect: 'Trennen', error: 'Die Trennung konnte nicht bestätigt werden. Lade die Seite neu und versuche es erneut.' },
  fr: { access: 'Accès de test à mastodon.social.', disconnect: 'Déconnecter', error: 'La déconnexion n’a pas pu être confirmée. Actualisez la page et réessayez.' },
};
const vimeoCopy = {
  ru: { access: 'Тестовый доступ: публикация видео в ваш аккаунт Vimeo.', confirmRemove: 'Отключить профиль Vimeo от студии? Опубликованные видео останутся в Vimeo.', manage: 'Управлять доступом в Vimeo' },
  en: { access: 'Test access: publish videos to your Vimeo account.', confirmRemove: 'Disconnect this Vimeo profile from the studio? Published videos stay on Vimeo.', manage: 'Manage access on Vimeo' },
  es: { access: 'Acceso de prueba: publica vídeos en tu cuenta de Vimeo.', confirmRemove: '¿Desconectar este perfil de Vimeo del estudio? Los vídeos publicados se quedan en Vimeo.', manage: 'Gestionar el acceso en Vimeo' },
  'pt-br': { access: 'Acesso de teste: publique vídeos na sua conta do Vimeo.', confirmRemove: 'Desconectar este perfil do Vimeo do estúdio? Os vídeos publicados continuam no Vimeo.', manage: 'Gerenciar acesso no Vimeo' },
  de: { access: 'Testzugang: Videos in deinem Vimeo-Konto veröffentlichen.', confirmRemove: 'Dieses Vimeo-Profil vom Studio trennen? Veröffentlichte Videos bleiben auf Vimeo.', manage: 'Zugriff bei Vimeo verwalten' },
  fr: { access: 'Accès de test : publiez des vidéos sur votre compte Vimeo.', confirmRemove: 'Déconnecter ce profil Vimeo du studio ? Les vidéos publiées restent sur Vimeo.', manage: 'Gérer l’accès sur Vimeo' },
};
/** TikTok web sign-in waits for TikTok to approve the web configuration (AUTOPOST_TIKTOK_WEB); the phone app connects now. */
const IPHONE_APP_URL = 'https://apps.apple.com/app/id6835879670';
const tiktokPendingCopy: Record<Language, { text: string; link: string }> = {
  ru: { text: 'TikTok на сайте заработает, когда TikTok одобрит наш веб-доступ. Подключить TikTok можно уже сейчас в приложении на телефоне.', link: 'Скачать в App Store' },
  en: { text: 'TikTok on the website opens once TikTok approves our web access. You can connect TikTok in the phone app now.', link: 'Download on the App Store' },
  es: { text: 'TikTok en la web se abrirá cuando TikTok apruebe nuestro acceso web. Ya puedes conectar TikTok en la app del teléfono.', link: 'Descargar en el App Store' },
  'pt-br': { text: 'O TikTok no site será liberado quando o TikTok aprovar nosso acesso web. Você já pode conectar o TikTok no app do celular.', link: 'Baixar na App Store' },
  de: { text: 'TikTok auf der Website wird freigeschaltet, sobald TikTok unseren Webzugang genehmigt. In der Handy-App kannst du TikTok schon jetzt verbinden.', link: 'Im App Store laden' },
  fr: { text: 'TikTok sur le site sera disponible dès que TikTok aura approuvé notre accès web. Vous pouvez déjà associer TikTok dans l’app mobile.', link: 'Télécharger dans l’App Store' },
};
/** Facebook Login button wording and colour from Meta's login guidelines; shown until the first Page is connected. */
const continueWithFacebook: Record<Language, string> = {
  ru: 'Продолжить через Facebook', en: 'Continue with Facebook', es: 'Continuar con Facebook',
  'pt-br': 'Continuar com o Facebook', de: 'Mit Facebook fortfahren', fr: 'Continuer avec Facebook',
};
const connectedIcon: Record<StudioNetwork, string> = {
  youtube: 'bg-[#ffedef] text-[#cc1532]', instagram: 'bg-[#fcecf5] text-[#a72b71]', tiktok: 'bg-[#e9f4f2] text-[#152c31]', facebook: 'bg-[#e8f0fe] text-[#1559c9]',
  bluesky: 'bg-[#e6f1ff] text-[#0b62c4]', threads: 'bg-[#efefef] text-[#101010]',
};
/** Bluesky accounts outside bsky.social sign in on their own server, found from the handle. */
const blueskyServerCopy: Record<Language, { summary: string; label: string; hint: string }> = {
  ru: { summary: 'Аккаунт Bluesky на другом сервере?', label: 'Имя пользователя Bluesky', hint: 'Например, name.bsky.social или ваш домен. Вход откроется на сервере этого аккаунта.' },
  en: { summary: 'Bluesky account on another server?', label: 'Bluesky handle', hint: 'For example, name.bsky.social or your own domain. Sign-in opens on the server of this account.' },
  es: { summary: '¿Cuenta de Bluesky en otro servidor?', label: 'Usuario de Bluesky', hint: 'Por ejemplo, name.bsky.social o tu propio dominio. El inicio de sesión se abrirá en el servidor de esa cuenta.' },
  'pt-br': { summary: 'Conta do Bluesky em outro servidor?', label: 'Usuário do Bluesky', hint: 'Por exemplo, name.bsky.social ou seu próprio domínio. O login abrirá no servidor dessa conta.' },
  de: { summary: 'Bluesky-Konto auf einem anderen Server?', label: 'Bluesky-Handle', hint: 'Zum Beispiel name.bsky.social oder deine eigene Domain. Die Anmeldung öffnet sich auf dem Server dieses Kontos.' },
  fr: { summary: 'Compte Bluesky sur un autre serveur ?', label: 'Pseudo Bluesky', hint: 'Par exemple, name.bsky.social ou votre propre domaine. La connexion s’ouvrira sur le serveur de ce compte.' },
};
const copy = {
  ru: {
    schedule: 'Настроить расписание', yours: 'Мои каналы', add: 'Подключить площадку', another: "Добавить ещё", count: "Подключено каналов", first: 'Подключите первый канал',
    intro: 'Выберите площадку и подтвердите доступ. После подключения вы сможете загрузить первый ролик.',
    addVideo: 'Добавить ролик', connect: 'Подключить', reconnect: 'Подключить заново', opening: 'Открываем',
    connected: 'Подключён', lost: 'Требуется подключение', limited: 'Доступ ограничен', review: 'Пока недоступно для этого кабинета',
    queued: 'В расписании', next: 'Следующий выход', paused: 'На паузе', off: 'Расписание выключено',
    youtube: 'Видео и Shorts', instagram: "Для Reels нужен профессиональный аккаунт Instagram, связанный со страницей Facebook.", tiktok: 'Короткие видео', facebook: 'Reels на страницах Facebook, которыми вы управляете.', bluesky: 'Посты с видео в вашем аккаунте Bluesky.', threads: 'Видео в вашем профиле Threads.',
  },
  en: {
    schedule: 'Edit schedule', yours: 'My channels', add: 'Connect a platform', another: "Add another", count: "Connected channels", first: 'Connect your first channel',
    intro: 'Choose a platform and authorize access. Then you can upload your first video.',
    addVideo: 'Add video', connect: 'Connect', reconnect: 'Reconnect', opening: 'Opening',
    connected: 'Connected', lost: 'Reconnect required', limited: 'Limited access', review: 'Not yet available in this workspace',
    queued: 'Scheduled', next: 'Next to publish', paused: 'Paused', off: 'Scheduling is off',
    youtube: 'Videos and Shorts', instagram: "Reels require a professional Instagram account linked to a Facebook Page.", tiktok: 'Short videos', facebook: 'Reels on Facebook Pages you manage.', bluesky: 'Video posts on your Bluesky account.', threads: 'Video posts on your Threads profile.',
  },
  es: {
    schedule: "Editar calendario", yours: "Mis canales", add: "Conectar una plataforma", another: "Añadir otro", count: "Canales conectados", first: "Conecta tu primer canal",
    intro: "Elige una plataforma y autoriza el acceso. Después podrás subir tu primer vídeo.",
    addVideo: "Añadir vídeo", connect: "Conectar", reconnect: "Volver a conectar", opening: "Abriendo",
    connected: "Conectado", lost: "Vuelve a conectar", limited: "Acceso limitado", review: "Todavía no disponible en este espacio",
    queued: "Programado", next: "Próxima publicación", paused: "En pausa", off: "Programación desactivada",
    youtube: "Vídeos y Shorts", instagram: "Para publicar reels necesitas una cuenta profesional de Instagram vinculada a una página de Facebook.", tiktok: "Vídeos cortos", facebook: "Reels en las páginas de Facebook que administras.", bluesky: "Publicaciones con vídeo en tu cuenta de Bluesky.", threads: "Publicaciones con vídeo en tu perfil de Threads.",
  },
  "pt-br": {
    schedule: "Editar agenda", yours: "Meus canais", add: "Conectar uma plataforma", another: "Adicionar outro", count: "Canais conectados", first: "Conecte seu primeiro canal",
    intro: "Escolha uma plataforma e autorize o acesso. Depois, envie seu primeiro vídeo.",
    addVideo: "Adicionar vídeo", connect: "Conectar", reconnect: "Reconectar", opening: "Abrindo",
    connected: "Conectado", lost: "Reconexão necessária", limited: "Acesso limitado", review: "Ainda indisponível neste espaço",
    queued: "Agendado", next: "Próxima publicação", paused: "Em pausa", off: "Agendamento desativado",
    youtube: "Vídeos e Shorts", instagram: "Para publicar reels, conecte uma conta profissional do Instagram vinculada a uma Página do Facebook.", tiktok: "Vídeos curtos", facebook: "Reels nas Páginas do Facebook que você gerencia.", bluesky: "Posts com vídeo na sua conta do Bluesky.", threads: "Posts com vídeo no seu perfil do Threads.",
  },
  de: {
    schedule: "Zeitplan bearbeiten", yours: "Meine Kanäle", add: "Plattform verbinden", another: "Weiteren hinzufügen", count: "Verbundene Kanäle", first: "Verbinde deinen ersten Kanal",
    intro: "Wähle eine Plattform und erlaube den Zugriff. Danach kannst du dein erstes Video hochladen.",
    addVideo: "Video hinzufügen", connect: "Verbinden", reconnect: "Erneut verbinden", opening: "Wird geöffnet",
    connected: "Verbunden", lost: "Erneut verbinden", limited: "Eingeschränkter Zugriff", review: "In diesem Arbeitsbereich noch nicht verfügbar",
    queued: "Geplant", next: "Nächste Veröffentlichung", paused: "Pausiert", off: "Zeitplan ausgeschaltet",
    youtube: "Videos und Shorts", instagram: "Für Reels brauchst du ein professionelles Instagram-Konto, das mit einer Facebook-Seite verknüpft ist.", tiktok: "Kurzvideos", facebook: "Reels auf Facebook-Seiten, die du verwaltest.", bluesky: "Videobeiträge in deinem Bluesky-Konto.", threads: "Videobeiträge in deinem Threads-Profil.",
  },
  fr: {
    schedule: "Modifier le calendrier", yours: "Mes chaînes", add: "Associer une plateforme", another: "Ajouter une chaîne", count: "Chaînes associées", first: "Associez votre première chaîne",
    intro: "Choisissez une plateforme et autorisez l’accès. Vous pourrez ensuite envoyer votre première vidéo.",
    addVideo: "Ajouter une vidéo", connect: "Associer", reconnect: "Reconnecter", opening: "Ouverture",
    connected: "Connectée", lost: "Reconnexion nécessaire", limited: "Accès limité", review: "Pas encore disponible dans cet espace",
    queued: "Planifiée", next: "Prochaine publication", paused: "En pause", off: "Programmation désactivée",
    youtube: "Vidéos et Shorts", instagram: "Pour publier des reels, utilisez un compte Instagram professionnel associé à une Page Facebook.", tiktok: "Vidéos courtes", facebook: "Reels sur les Pages Facebook que vous gérez.", bluesky: "Publications vidéo sur votre compte Bluesky.", threads: "Publications vidéo sur votre profil Threads.",
  },
};

const skipInitialWords = new Set(['and', 'of', 'the', 'for', 'a', 'an', 'и', 'в', 'на', 'за', 'для', 'по', 'с', 'из']);

function channelInitials(name: string): string {
  const words = name.replace(/[«»"']/g, '').trim().split(/\s+/).filter(Boolean);
  const meaningful = words.filter((w) => /^\p{L}/u.test(w) && !skipInitialWords.has(w.toLowerCase()));
  const use = meaningful.length ? meaningful : words;
  return ((use[0]?.[0] ?? '') + (use[1]?.[0] ?? '')).toUpperCase();
}

function LinkedInProfileName({id,active}:{id:string;active:boolean}) {
  const [profile,setProfile] = useState<{accountId:string;name:string} | null>(null);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    studioRequest<{accountId:string;name:string}>('/linkedin/profile?accountId='+encodeURIComponent(id),{signal:controller.signal})
      .then(result => { if (!controller.signal.aborted && result.accountId === id) setProfile(result); })
      .catch(() => {});
    return () => controller.abort();
  },[id,active]);
  return <span className="break-words">{active && profile?.accountId === id && profile.name
    ? profile.name + ' · #' + id.slice('urn:li:person:'.length)
    : 'LinkedIn · #' + id.slice('urn:li:person:'.length)}</span>;
}

function ChannelPortrait({ channel }: { channel: StudioChannel }) {
  return <span aria-hidden="true" className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-[#e8edf6] text-sm font-bold text-[#314566]">
    {channelInitials(channel.title)}
    {channel.thumbnail && <img key={channel.thumbnail} src={channel.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
}

export function ChannelsPanel({ lang, data, connect, opening, create, refresh, onRulesSaved }: {
  lang: Language; data: StudioData; opening: StudioNetwork | 'mastodon' | 'linkedin' | 'pinterest' | 'vimeo' | null; refresh: () => void;
  connect: (platform: StudioNetwork | 'mastodon' | 'linkedin' | 'pinterest' | 'vimeo', includeSecretBoards?:boolean, handle?: string) => void; create: (channelId: string) => void;
  onRulesSaved: (channel: StudioChannel) => void;
}) {
  const c = copy[lang];
  // Instagram Login (the production sign-in) needs only a professional account; the Facebook Login fallback also needs a Page.
  const instagramHint = data.instagramLogin === 'facebook' ? c.instagram : {
    ru: 'Для Reels подключите профессиональный аккаунт Instagram.',
    en: 'Connect a professional Instagram account to publish Reels.',
    es: 'Conecta una cuenta profesional de Instagram para publicar reels.',
    'pt-br': 'Conecte uma conta profissional do Instagram para publicar reels.',
    de: 'Verbinde ein professionelles Instagram-Konto, um Reels zu veröffentlichen.',
    fr: 'Connectez un compte Instagram professionnel pour publier des reels.',
  }[lang];
  const [editing, setEditing] = useState<StudioChannel | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<'linkedin' | 'mastodon' | 'pinterest' | 'vimeo' | null>(null);
  const [asking, setAsking] = useState<{ text: string; run: () => void } | null>(null);
  function disconnect(platform: 'linkedin' | 'mastodon' | 'pinterest' | 'vimeo', accountId: string) {
    if (removing) return;
    if (platform === 'vimeo') setAsking({ text: vimeoCopy[lang].confirmRemove, run: () => void removeAccount(platform, accountId) });
    else void removeAccount(platform, accountId);
  }
  async function removeAccount(platform: 'linkedin' | 'mastodon' | 'pinterest' | 'vimeo', accountId: string) {
    setRemoving(accountId);
    setRemoveError(null);
    try {
      await studioRequest('/'+platform+'/disconnect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId }) });
      refresh();
    } catch { setRemoveError(platform); }
    finally { setRemoving(null); }
  }
  const [channelError, setChannelError] = useState<{ id: string; text: string } | null>(null);
  function disconnectOwned(channel: StudioChannel) {
    if (removing) return;
    const text = channelRemoveCopy[lang].confirm.replace('{title}', channel.title).replace('{platform}', platformLabel[channel.platform]);
    setAsking({ text, run: () => void removeOwned(channel) });
  }
  async function removeOwned(channel: StudioChannel) {
    const r = channelRemoveCopy[lang];
    setRemoving(channel.id);
    setChannelError(null);
    try {
      await studioRequest('/channels/' + encodeURIComponent(channel.id) + '/disconnect', { method: 'POST' });
      refresh();
    } catch (error) {
      setChannelError({ id: channel.id, text: error instanceof StudioError && error.code === 'upload_in_progress' ? r.uploading : r.error });
    } finally { setRemoving(null); }
  }
  const [secretBoards,setSecretBoards]=useState(false);
  const [blueskyHandle, setBlueskyHandle] = useState('');
  const first = data.channels.length === 0;
  const networks = data.networks ?? { youtube: true, facebook: false, instagram: false, tiktok: false, bluesky: false, threads: false };
  const tiktokPending = data.tiktokWebConnect === false;
  const pending = tiktokPendingCopy[lang];
  const timestamp = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return <div className={'studio-surface mt-6 grid items-start gap-5 ' + (first ? 'max-w-3xl' : 'xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)]')}>
    {asking && <ConfirmDialog lang={lang} text={asking.text} confirmLabel={channelRemoveCopy[lang].action}
      onClose={() => setAsking(null)} onConfirm={() => { const run = asking.run; setAsking(null); run(); }} />}
    {!first && <section aria-labelledby="studio-owned-channels" className="min-w-0 overflow-hidden rounded-2xl bg-white">
      <h2 id="studio-owned-channels" className="px-5 pt-5 !text-xl font-semibold tracking-tight sm:px-6">{c.yours}</h2>
      <ul className="divide-y divide-[#e5eaf1] px-5 sm:px-6">
        {data.channels.map(channel => {
          const usable = channel.available && channel.connection === 'ok';
          const paused = !!channel.pausedUntil && Date.parse(channel.pausedUntil) > Date.now();
          return <li key={channel.id} className="py-5">
            <div className="flex min-w-0 items-center gap-3"><ChannelPortrait channel={channel} />
              <div className="grid min-w-0 flex-1 gap-x-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <h3 className="break-words !text-base font-semibold sm:col-start-1 sm:row-start-1">{channel.title}</h3>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:contents">
                  <p className="text-sm text-[#526078] sm:col-start-1 sm:row-start-2">{platformLabel[channel.platform]}</p>
                  <span className={'inline-flex items-center gap-1 text-xs font-semibold sm:col-start-2 sm:row-span-2 sm:row-start-1 ' + (usable ? 'text-[#176644]' : 'text-[#875017]')}>
                    {usable ? <Check size={14} aria-hidden /> : <CircleAlert size={14} aria-hidden />}
                    {usable ? c.connected : channel.available ? c.lost : c.limited}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-l-2 border-[#d9e4fa] pl-3 text-sm">
              <div className="text-[#526078]">
                <p>{c.queued} <strong className="tabular-nums text-[#15203a]">{channel.scheduledCount}</strong></p>
                {paused || !channel.autopostEnabled ? <p>{paused ? c.paused : c.off}</p> : channel.nextPublishAt && <p>{c.next} · {timestamp.format(new Date(channel.nextPublishAt))}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-1">
              {channel.available && <button type="button" aria-haspopup="dialog" onClick={() => setEditing(channel)} className={'inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 font-semibold text-[#214bbb] hover:bg-[#edf2ff] ' + focus}><CalendarDays size={15} aria-hidden />{c.schedule}</button>}
              {usable ? <button type="button" onClick={() => create(channel.id)} className={'inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#edf2ff] px-3 text-sm font-semibold text-[#214bbb] hover:bg-[#dfe8ff] ' + focus}><Plus size={15} aria-hidden />{c.addVideo}</button>
                : networks[channel.platform] && !(channel.platform === 'tiktok' && tiktokPending) && <button type="button" disabled={!!opening} aria-describedby={channel.platform === 'instagram' ? 'studio-instagram-requirement' : undefined} onClick={() => connect(channel.platform)} className={'min-h-10 rounded-lg px-3 font-semibold text-[#214bbb] underline ' + focus}>{c.reconnect}</button>}
              <button type="button" disabled={!!removing} aria-label={channelRemoveCopy[lang].action + ' ' + channel.title} onClick={() => disconnectOwned(channel)} className={'min-h-10 rounded-lg px-2 font-semibold text-[#526078] hover:bg-[#f2f4f8] hover:text-[#9f1d2c] disabled:opacity-60 ' + focus}>{removing === channel.id ? channelRemoveCopy[lang].busy : channelRemoveCopy[lang].action}</button>
              </div>
            </div>
            {channel.platform === 'tiktok' && tiktokPending && !usable && <p className="mt-2 text-sm leading-relaxed text-[#526078]">{pending.text}</p>}
            {channelError?.id === channel.id && <p role="alert" className="mt-2 text-sm text-[#9f1d2c]">{channelError.text}</p>}
          </li>;
        })}
      </ul>
    </section>}
    <section aria-labelledby="studio-add-channels" className="min-w-0 overflow-hidden rounded-2xl bg-white">
      <div className="border-b border-[#e5eaf1] px-5 py-5 sm:px-6">
        <div className="flex items-center gap-2"><Link2 size={21} aria-hidden className="shrink-0 text-[#2854ec]" />
          <h2 id="studio-add-channels" tabIndex={-1} className={'rounded !text-xl font-semibold tracking-tight ' + focus}>{first ? c.first : c.add}</h2>
        </div>
        {first && <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#526078]">{c.intro}</p>}
      </div>
      <ul className="divide-y divide-[#e5eaf1]">
        {(Object.keys(platformLabel) as StudioNetwork[]).map(platform => {
          const enabled = networks[platform];
          const count = data.channels.filter(channel => channel.platform === platform && channel.connection === 'ok' && channel.available).length;
          const name = platformLabel[platform];
          const action = opening === platform ? c.opening : count ? c.another : c.connect;
          const waiting = enabled && platform === 'tiktok' && tiktokPending;
          const status = !enabled ? c.review : waiting ? pending.text : count ? c.count + ' · ' + count : platform === 'instagram' ? instagramHint : c[platform];
          const instagramHintId = enabled && platform === 'instagram' ? 'studio-instagram-requirement' : undefined;
          return <li key={platform} className={'group relative grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-5 ' + (enabled ? 'hover:bg-[#f6f8fe] focus-within:bg-[#f6f8fe]' : '')}>
            <span aria-hidden="true" className={'grid size-10 place-items-center rounded-xl ' + (enabled && count ? connectedIcon[platform] : 'bg-[#eff1f5] text-[#647084]') + (enabled ? ' motion-safe:transition-transform motion-safe:group-hover:scale-105' : '')}>
              <SocialPlatformIcon platform={name} size={22} />
            </span>
            <div className="min-w-0"><h3 className="!text-base font-semibold">{name}</h3>
              <p id={count ? undefined : instagramHintId} className="mt-0.5 text-xs leading-5 text-[#526078]">{status}</p>
              {instagramHintId && count > 0 && <p id={instagramHintId} className="text-xs leading-5 text-[#526078]">{instagramHint}</p>}
            </div>
            {waiting ? <a href={IPHONE_APP_URL} target="_blank" rel="noopener noreferrer"
              className={'inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-semibold text-[#214bbb] after:absolute after:inset-0 ' + focus}>{pending.link}</a>
            : enabled && platform === 'facebook' && !count ? <button type="button" disabled={!!opening} onClick={() => connect(platform)}
              className={'inline-flex min-h-10 items-center gap-2 rounded-md bg-[#1877F2] px-3 text-sm font-semibold text-white after:absolute after:inset-0 hover:bg-[#166fe5] disabled:opacity-60 ' + focus}>
              <SocialPlatformIcon platform="Facebook" size={18} color="#ffffff" />{opening === platform ? c.opening : continueWithFacebook[lang]}</button>
            : enabled ? <button type="button" aria-describedby={instagramHintId} aria-label={count && !opening ? name + ', ' + action : action + ' ' + name} disabled={!!opening} onClick={() => connect(platform)}
              className={'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-[#214bbb] after:absolute after:inset-0 disabled:opacity-50 ' + focus}>
              {action}<Plus size={16} aria-hidden /></button> : <LockKeyhole size={16} aria-hidden className="mx-2 text-[#758095]" />}
          </li>;
        })}
      </ul>
      {networks.bluesky && <details className="border-t border-[#e5eaf1] px-4 py-3 text-sm sm:px-5">
        <summary className={'min-h-10 cursor-pointer rounded py-2 font-semibold text-[#214bbb] ' + focus}>{blueskyServerCopy[lang].summary}</summary>
        <form className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={event => {
          event.preventDefault();
          if (blueskyHandle.trim()) connect('bluesky', undefined, blueskyHandle.trim());
        }}>
          <label className="grid gap-1 font-semibold">{blueskyServerCopy[lang].label}
            <input type="text" value={blueskyHandle} onChange={event => setBlueskyHandle(event.target.value)} required maxLength={253}
              inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="name.bsky.social"
              aria-describedby="studio-bluesky-server-hint" className={'min-h-11 rounded-lg border border-[#cfd8e6] px-3 font-normal ' + focus} />
          </label>
          <button type="submit" disabled={!!opening || !blueskyHandle.trim()} className={'min-h-11 rounded-lg bg-[#edf2ff] px-4 font-semibold text-[#214bbb] hover:bg-[#dfe8ff] disabled:opacity-50 ' + focus}>
            {opening === 'bluesky' ? c.opening : c.connect}</button>
          <p id="studio-bluesky-server-hint" className="text-xs leading-5 text-[#526078] sm:col-span-2">{blueskyServerCopy[lang].hint}</p>
        </form>
      </details>}
    </section>
    {data.telegram && (data.telegram.canConnect || data.telegram.channels.length > 0 || !!data.telegram.identity) && <TelegramPanel data={data.telegram} lang={lang} refresh={refresh} />}
    {data.mastodon && (data.mastodon.canConnect || data.mastodon.accountIds.length > 0) && <section aria-labelledby="studio-mastodon" className="rounded-2xl bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="studio-mastodon" className="!text-xl font-semibold">Mastodon</h2>
        {data.mastodon.canConnect && <button type="button" disabled={!!opening} onClick={() => connect('mastodon')}
          className={'min-h-11 font-semibold text-[#214bbb] ' + focus}>
          {opening === 'mastodon' ? c.opening : data.mastodon.accountIds.length ? c.another : c.connect}
        </button>}
      </div>
      <p className="text-sm text-[#526078]">{mastodonCopy[lang].access}</p>
      <ul className="divide-y divide-[#e5eaf1]">{data.mastodon.accountIds.map(id => <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-2">
        <span className="break-all text-sm">{id.replace('mastodon.social:', 'mastodon.social · #')}</span>
        <button type="button" disabled={!!removing} onClick={() => void disconnect('mastodon', id)}
          aria-label={mastodonCopy[lang].disconnect + ' ' + id} className={'min-h-11 text-sm font-semibold text-[#214bbb] ' + focus}>{mastodonCopy[lang].disconnect}</button>
        {data.mastodon?.canConnect && <MastodonComposer accountId={id} lang={lang} />}
      </li>)}</ul>
      {removeError === 'mastodon' && <p role="alert" className="text-sm text-rose-800">{mastodonCopy[lang].error}</p>}
    </section>}
    {data.linkedin && (data.linkedin.canConnect || data.linkedin.profiles.length > 0) && <section aria-labelledby="studio-linkedin" className="rounded-2xl bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="studio-linkedin" className="!text-xl font-semibold">LinkedIn</h2>
        {data.linkedin.canConnect && <button type="button" disabled={!!opening} onClick={() => connect('linkedin')}
          className={'min-h-11 px-1 font-semibold text-[#214bbb] disabled:opacity-50 ' + focus}>
          {opening === 'linkedin' ? c.opening : data.linkedin.profiles.some(profile => profile.expired) ? c.reconnect : data.linkedin.profiles.length ? c.another : c.connect}
        </button>}
      </div>
      <ul className="divide-y divide-[#e5eaf1]">{data.linkedin.profiles.map(profile => <li key={profile.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
        <LinkedInProfileName id={profile.id} active={!!data.linkedin?.canConnect && !profile.expired} />
        <span>{profile.expired ? c.lost : c.connected}</span>
        <button type="button" disabled={!!removing} onClick={() => void disconnect('linkedin', profile.id)}
          aria-label={linkedinRemoval[lang][0]+' '+profile.id} className={'min-h-11 text-sm font-semibold text-[#214bbb] '+focus}>{linkedinRemoval[lang][0]}</button>
        {data.linkedin?.canConnect && !profile.expired && <MemberVideoComposer platform="linkedin" accountId={profile.id} lang={lang} />}
      </li>)}</ul>
      {removeError === 'linkedin' && <p role="alert" className="text-sm text-rose-800">{mastodonCopy[lang].error}</p>}
      {data.linkedin.profiles.length > 0 && <a href="https://www.linkedin.com/help/linkedin/answer/a521848/" className={'text-sm text-[#214bbb] underline '+focus}>{linkedinRemoval[lang][1]}</a>}
    </section>}
    {data.pinterest && (data.pinterest.canConnect || data.pinterest.accountIds.length > 0) && <section aria-labelledby="studio-pinterest" className="rounded-2xl bg-white p-5">
      <h2 id="studio-pinterest" className="!text-xl font-semibold">Pinterest</h2>
      {data.pinterest.canConnect && <><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={secretBoards} onChange={event=>setSecretBoards(event.target.checked)} />{secretBoardsLabel[lang]}</label>
      <button type="button" disabled={!!opening} onClick={()=>connect('pinterest',secretBoards)} className={'min-h-11 font-semibold text-[#214bbb] '+focus}>
        {opening==='pinterest'?c.opening:data.pinterest.accountIds.length?c.another:c.connect}
      </button></>}
      <ul className="divide-y divide-slate-200">{data.pinterest.accountIds.map(id=><li key={id} className="py-2">
        <span className="text-sm">Pinterest · #{id.replace(/^pinterest:/,'')}</span>
        <button type="button" disabled={!!removing} onClick={()=>void disconnect('pinterest',id)}
          aria-label={linkedinRemoval[lang][0]+' '+id} className={'ml-3 min-h-11 text-sm font-semibold text-[#214bbb] '+focus}>{linkedinRemoval[lang][0]}</button>
        {data.pinterest?.canConnect && <PinterestBoards key={id} accountId={id} lang={lang} />}
      </li>)}</ul>
      {removeError === 'pinterest' && <p role="alert" className="text-sm text-rose-800">{mastodonCopy[lang].error}</p>}
    </section>}
    {data.vimeo && (data.vimeo.canConnect || data.vimeo.accountIds.length > 0) && <section aria-labelledby="studio-vimeo" className="rounded-2xl bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={'grid size-10 place-items-center rounded-xl ' + (data.vimeo.accountIds.length ? 'bg-[#e5f6fc] text-[#0a6d94]' : 'bg-[#eff1f5] text-[#647084]')}><VimeoIcon size={22} /></span>
          <h2 id="studio-vimeo" className="!text-xl font-semibold">Vimeo</h2>
        </div>
        {data.vimeo.canConnect && <button type="button" disabled={!!opening} onClick={() => connect('vimeo')}
          className={'min-h-11 px-1 font-semibold text-[#214bbb] disabled:opacity-50 ' + focus}>
          {opening === 'vimeo' ? c.opening : data.vimeo.accountIds.length ? c.another : c.connect}
        </button>}
      </div>
      <p className="mt-1 text-sm text-[#526078]">{vimeoCopy[lang].access}</p>
      <ul className="divide-y divide-[#e5eaf1]">{data.vimeo.accountIds.map(id => <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span>Vimeo · #{id.replace(/^vimeo:/, '')}</span>
        <button type="button" disabled={!!removing} onClick={() => void disconnect('vimeo', id)}
          aria-label={linkedinRemoval[lang][0] + ' ' + id} className={'min-h-11 text-sm font-semibold text-[#214bbb] ' + focus}>{linkedinRemoval[lang][0]}</button>
        {data.vimeo?.canConnect && <VimeoComposer key={id} accountId={id} lang={lang} />}
      </li>)}</ul>
      {removeError === 'vimeo' && <p role="alert" className="text-sm text-rose-800">{mastodonCopy[lang].error}</p>}
      {data.vimeo.accountIds.length > 0 && <a href="https://vimeo.com/settings/apps" target="_blank" rel="noopener noreferrer" className={'text-sm text-[#214bbb] underline ' + focus}>{vimeoCopy[lang].manage}</a>}
    </section>}
    {editing && <ChannelSchedule channel={editing} lang={lang} close={() => setEditing(null)} saved={settings => {
      onRulesSaved({ ...editing, ...settings });
      setEditing(null);
    }} />}
  </div>;
}

/** The rail lists the first channels; the rest are one click away in the channels page. */
const RAIL_CHANNELS = 3;
const allChannelsCopy: Record<Language, string> = {
  ru: 'Все каналы', en: 'All channels', es: 'Todos los canales', 'pt-br': 'Todos os canais', de: 'Alle Kanäle', fr: 'Toutes les chaînes',
};

export function ChannelRail({ channels, lang, openChannels }: { channels: StudioChannel[]; lang: Language; openChannels: () => void }) {
  return <section className="rounded-2xl bg-white p-5">
    <div className="flex items-center justify-between gap-2"><h2 className="!text-base font-semibold">{copy[lang].yours}</h2><button type="button" onClick={openChannels} aria-label={copy[lang].yours} className={'grid size-9 place-items-center rounded-lg text-[#214bbb] hover:bg-[#edf2ff] ' + focus}><ArrowUpRight size={18} aria-hidden /></button></div>
    <ul className="mt-1 divide-y divide-[#e5eaf1]">{channels.slice(0, RAIL_CHANNELS).map(channel => <li key={channel.id} className="flex items-center gap-3 py-3"><ChannelPortrait channel={channel} /><div className="min-w-0"><p className="truncate text-sm font-semibold">{channel.title}</p><p className="text-xs text-[#526078]">{platformLabel[channel.platform]}</p></div></li>)}</ul>
    {channels.length > RAIL_CHANNELS && <button type="button" onClick={openChannels} className={'mt-1 min-h-10 rounded-lg text-sm font-semibold text-[#214bbb] hover:underline ' + focus}>
      {allChannelsCopy[lang]} · <span className="tabular-nums">{channels.length}</span></button>}
  </section>;
}
