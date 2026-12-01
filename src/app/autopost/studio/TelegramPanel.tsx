'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { StudioLanguage } from '../market-locales';
import { MemberVideoComposer } from './MemberVideoComposer';
import { studioRequest, StudioError, type StudioTelegram } from './studio-api';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
const text = {
  ru: {
    confirmRemove: 'Отключить канал? Запланированные ролики этого канала будут удалены из очереди.',
    access: 'Тестовый доступ. Публикация видео в ваш канал от имени нашего бота.',
    signIn: 'Войти через Telegram', opening: 'Открываем', signedIn: 'Вы вошли как', signOut: 'Выйти из Telegram',
    step: 'Добавьте бота администратором канала с правом публиковать сообщения, затем укажите канал.',
    addBot: 'Добавить бота в канал', channel: 'Канал', placeholder: '@channel или t.me/channel', connect: 'Подключить канал', checking: 'Проверяем',
    disconnect: 'Отключить', removed: 'Бот остаётся в канале, пока вы не удалите его в Telegram.',
    errors: {
      invalid_login: 'Вход через Telegram не подтвердился. Войдите ещё раз.', identity_taken: 'Этот аккаунт Telegram уже привязан к другому кабинету.',
      channel_not_found: 'Канал не найден. Проверьте имя и что бот уже добавлен в канал.', not_channel_admin: 'Подключить канал может только его администратор с правом публикации.',
      bot_not_admin: 'Сделайте бота администратором канала с правом публиковать сообщения.', not_a_channel: 'Подключаются только каналы Telegram.',
      channel_taken: 'Этот канал уже подключён в другом кабинете.', identity_required: 'Сначала войдите через Telegram.', rate_limited: 'Слишком много попыток. Повторите позже.',
      invalid_input: 'Укажите канал как @имя или ссылку t.me.', fallback: 'Не удалось выполнить действие. Повторите попытку.',
    },
  },
  en: {
    confirmRemove: 'Disconnect this channel? Its scheduled videos will be removed from the queue.',
    access: 'Test access. Videos are posted to your channel by our bot.',
    signIn: 'Sign in with Telegram', opening: 'Opening', signedIn: 'Signed in as', signOut: 'Sign out of Telegram',
    step: 'Make the bot a channel administrator that can post messages, then enter the channel.',
    addBot: 'Add the bot to a channel', channel: 'Channel', placeholder: '@channel or t.me/channel', connect: 'Connect channel', checking: 'Checking',
    disconnect: 'Disconnect', removed: 'The bot stays in the channel until you remove it in Telegram.',
    errors: {
      invalid_login: 'Telegram did not confirm the sign-in. Sign in again.', identity_taken: 'This Telegram account is linked to another workspace.',
      channel_not_found: 'Channel not found. Check the name and that the bot is already in the channel.', not_channel_admin: 'Only a channel administrator who can post can connect it.',
      bot_not_admin: 'Make the bot a channel administrator that can post messages.', not_a_channel: 'Only Telegram channels can be connected.',
      channel_taken: 'This channel is connected to another workspace.', identity_required: 'Sign in with Telegram first.', rate_limited: 'Too many attempts. Try again later.',
      invalid_input: 'Enter the channel as @name or a t.me link.', fallback: 'Could not complete this step. Try again.',
    },
  },
  es: {
    confirmRemove: '¿Desconectar este canal? Sus vídeos programados se quitarán de la cola.',
    access: 'Acceso de prueba. Nuestro bot publica los vídeos en tu canal.',
    signIn: 'Iniciar sesión con Telegram', opening: 'Abriendo', signedIn: 'Sesión iniciada como', signOut: 'Cerrar sesión de Telegram',
    step: 'Haz que el bot sea administrador del canal con permiso para publicar y luego indica el canal.',
    addBot: 'Añadir el bot a un canal', channel: 'Canal', placeholder: '@canal o t.me/canal', connect: 'Conectar canal', checking: 'Comprobando',
    disconnect: 'Desconectar', removed: 'El bot sigue en el canal hasta que lo quites en Telegram.',
    errors: {
      invalid_login: 'Telegram no confirmó el inicio de sesión. Vuelve a intentarlo.', identity_taken: 'Esta cuenta de Telegram está vinculada a otro espacio.',
      channel_not_found: 'No se encontró el canal. Revisa el nombre y que el bot ya esté en el canal.', not_channel_admin: 'Solo un administrador con permiso para publicar puede conectar el canal.',
      bot_not_admin: 'Haz que el bot sea administrador con permiso para publicar mensajes.', not_a_channel: 'Solo se pueden conectar canales de Telegram.',
      channel_taken: 'Este canal ya está conectado en otro espacio.', identity_required: 'Primero inicia sesión con Telegram.', rate_limited: 'Demasiados intentos. Inténtalo más tarde.',
      invalid_input: 'Indica el canal como @nombre o un enlace t.me.', fallback: 'No se pudo completar este paso. Inténtalo de nuevo.',
    },
  },
  'pt-br': {
    confirmRemove: 'Desconectar este canal? Os vídeos agendados dele serão removidos da fila.',
    access: 'Acesso de teste. Nosso bot publica os vídeos no seu canal.',
    signIn: 'Entrar com o Telegram', opening: 'Abrindo', signedIn: 'Conectado como', signOut: 'Sair do Telegram',
    step: 'Torne o bot administrador do canal com permissão para publicar e depois informe o canal.',
    addBot: 'Adicionar o bot a um canal', channel: 'Canal', placeholder: '@canal ou t.me/canal', connect: 'Conectar canal', checking: 'Verificando',
    disconnect: 'Desconectar', removed: 'O bot continua no canal até você removê-lo no Telegram.',
    errors: {
      invalid_login: 'O Telegram não confirmou a entrada. Entre novamente.', identity_taken: 'Esta conta do Telegram está vinculada a outro espaço.',
      channel_not_found: 'Canal não encontrado. Confira o nome e se o bot já está no canal.', not_channel_admin: 'Só um administrador com permissão para publicar pode conectar o canal.',
      bot_not_admin: 'Torne o bot administrador com permissão para publicar mensagens.', not_a_channel: 'Só é possível conectar canais do Telegram.',
      channel_taken: 'Este canal já está conectado em outro espaço.', identity_required: 'Primeiro entre com o Telegram.', rate_limited: 'Muitas tentativas. Tente mais tarde.',
      invalid_input: 'Informe o canal como @nome ou um link t.me.', fallback: 'Não foi possível concluir esta etapa. Tente novamente.',
    },
  },
  de: {
    confirmRemove: 'Diesen Kanal trennen? Seine geplanten Videos werden aus der Warteschlange entfernt.',
    access: 'Testzugang. Unser Bot veröffentlicht die Videos in deinem Kanal.',
    signIn: 'Mit Telegram anmelden', opening: 'Wird geöffnet', signedIn: 'Angemeldet als', signOut: 'Von Telegram abmelden',
    step: 'Mache den Bot zum Kanaladministrator mit dem Recht, Nachrichten zu posten, und gib dann den Kanal an.',
    addBot: 'Bot zu einem Kanal hinzufügen', channel: 'Kanal', placeholder: '@kanal oder t.me/kanal', connect: 'Kanal verbinden', checking: 'Wird geprüft',
    disconnect: 'Trennen', removed: 'Der Bot bleibt im Kanal, bis du ihn in Telegram entfernst.',
    errors: {
      invalid_login: 'Telegram hat die Anmeldung nicht bestätigt. Melde dich erneut an.', identity_taken: 'Dieses Telegram-Konto ist mit einem anderen Arbeitsbereich verknüpft.',
      channel_not_found: 'Kanal nicht gefunden. Prüfe den Namen und ob der Bot schon im Kanal ist.', not_channel_admin: 'Nur ein Administrator mit Posting-Recht kann den Kanal verbinden.',
      bot_not_admin: 'Mache den Bot zum Administrator mit dem Recht, Nachrichten zu posten.', not_a_channel: 'Es lassen sich nur Telegram-Kanäle verbinden.',
      channel_taken: 'Dieser Kanal ist mit einem anderen Arbeitsbereich verbunden.', identity_required: 'Melde dich zuerst mit Telegram an.', rate_limited: 'Zu viele Versuche. Versuche es später erneut.',
      invalid_input: 'Gib den Kanal als @name oder t.me-Link an.', fallback: 'Dieser Schritt ist fehlgeschlagen. Versuche es erneut.',
    },
  },
  fr: {
    confirmRemove: 'Déconnecter ce canal ? Ses vidéos programmées seront retirées de la file.',
    access: 'Accès de test. Notre bot publie les vidéos dans votre canal.',
    signIn: 'Se connecter avec Telegram', opening: 'Ouverture', signedIn: 'Connecté en tant que', signOut: 'Se déconnecter de Telegram',
    step: 'Nommez le bot administrateur du canal avec le droit de publier, puis indiquez le canal.',
    addBot: 'Ajouter le bot à un canal', channel: 'Canal', placeholder: '@canal ou t.me/canal', connect: 'Associer le canal', checking: 'Vérification',
    disconnect: 'Déconnecter', removed: 'Le bot reste dans le canal jusqu’à ce que vous le retiriez dans Telegram.',
    errors: {
      invalid_login: 'Telegram n’a pas confirmé la connexion. Reconnectez-vous.', identity_taken: 'Ce compte Telegram est lié à un autre espace.',
      channel_not_found: 'Canal introuvable. Vérifiez le nom et que le bot est déjà dans le canal.', not_channel_admin: 'Seul un administrateur autorisé à publier peut associer le canal.',
      bot_not_admin: 'Nommez le bot administrateur avec le droit de publier des messages.', not_a_channel: 'Seuls les canaux Telegram peuvent être associés.',
      channel_taken: 'Ce canal est associé à un autre espace.', identity_required: 'Connectez-vous d’abord avec Telegram.', rate_limited: 'Trop de tentatives. Réessayez plus tard.',
      invalid_input: 'Indiquez le canal sous la forme @nom ou un lien t.me.', fallback: 'Cette étape a échoué. Réessayez.',
    },
  },
} satisfies Record<StudioLanguage, unknown>;

type Copy = (typeof text)['ru'];
const message = (c: Copy, error: unknown) => {
  const code = error instanceof StudioError ? error.code : '';
  return (c.errors as Record<string, string>)[code] ?? c.errors.fallback;
};

/** Reads the signed tgAuthResult that Telegram appends to the return URL. */
function takeLoginResult() {
  const match = window.location.hash.match(/^#tgAuthResult=([A-Za-z0-9_\-+/=%]{20,6000})$/);
  if (!match && !window.location.hash.startsWith('#tgAuthResult')) return null;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  try { return match ? decodeURIComponent(match[1]) : ''; } catch { return ''; }
}

export function TelegramPanel({ data, lang, refresh }: { data: StudioTelegram; lang: StudioLanguage; refresh: () => void }) {
  const c = text[lang];
  const [busy, setBusy] = useState<'login' | 'channel' | 'remove' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const handled = useRef(false);
  const post = (path: string, body: object | null, method = 'POST') => studioRequest<unknown>('/telegram/' + path, {
    method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  });

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const result = takeLoginResult();
    if (result === null) return;
    if (!result) { setError(c.errors.invalid_login); return; }
    setBusy('login');
    post('identity', { authResult: result }).then(refresh, cause => setError(message(c, cause))).finally(() => setBusy(null));
  // The fragment is read once per page load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signIn() {
    if (busy) return;
    setBusy('login'); setError('');
    try {
      const { authorizationUrl } = await studioRequest<{ authorizationUrl: string }>('/telegram/identity?lang=' + lang);
      window.location.assign(authorizationUrl);
    } catch (cause) { setError(message(c, cause)); setBusy(null); }
  }
  async function signOut() {
    if (busy) return;
    setBusy('remove'); setError('');
    try { await post('identity', null, 'DELETE'); refresh(); }
    catch (cause) { setError(message(c, cause)); }
    finally { setBusy(null); }
  }
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const channel = String(new FormData(form).get('channel') ?? '').trim();
    if (!channel) return;
    setBusy('channel'); setError(''); setNotice('');
    try { await post('channels', { channel }); form.reset(); refresh(); }
    catch (cause) { setError(message(c, cause)); }
    finally { setBusy(null); }
  }
  async function disconnect(accountId: string) {
    if (busy || !window.confirm(c.confirmRemove)) return;
    setBusy('remove'); setError(''); setNotice('');
    try { await post('disconnect', { accountId, confirm: true }); setNotice(c.removed); refresh(); }
    catch (cause) { setError(message(c, cause)); }
    finally { setBusy(null); }
  }

  const addBot = data.bot ? 'https://t.me/' + data.bot + '?startchannel&admin=post_messages' : null;
  return <section aria-labelledby="studio-telegram" className="rounded-2xl bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="studio-telegram" className="!text-xl font-semibold">Telegram</h2>
      {data.canConnect && !data.identity && <button type="button" disabled={!!busy} onClick={() => void signIn()}
        className={'min-h-11 font-semibold text-[#214bbb] disabled:opacity-50 ' + focus}>{busy === 'login' ? c.opening : c.signIn}</button>}
    </div>
    <p className="text-sm text-[#526078]">{c.access}</p>
    {data.identity && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{c.signedIn} {data.identity.name}{data.identity.username ? ' · @' + data.identity.username : ''}</span>
      <button type="button" disabled={!!busy} onClick={() => void signOut()} className={'min-h-11 font-semibold text-[#214bbb] ' + focus}>{c.signOut}</button>
    </div>}
    {data.canConnect && data.identity && <form onSubmit={connect} className="mt-3 grid gap-2 rounded-xl bg-[#f6f8fe] p-3 text-sm">
      <p className="text-[#526078]">{c.step}</p>
      {addBot && <a href={addBot} target="_blank" rel="noopener noreferrer" className={'font-semibold text-[#214bbb] underline ' + focus}>{c.addBot} · @{data.bot}</a>}
      <label className="grid gap-1">{c.channel}
        <input name="channel" required maxLength={200} autoComplete="off" spellCheck={false} placeholder={c.placeholder}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base" />
      </label>
      <button type="submit" disabled={!!busy} className="min-h-11 rounded-lg bg-blue-700 px-4 font-semibold text-white disabled:opacity-50">{busy === 'channel' ? c.checking : c.connect}</button>
    </form>}
    <ul className="divide-y divide-[#e5eaf1]">{data.channels.map(channel => <li key={channel.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <span className="break-words">{channel.title}{channel.username ? ' · @' + channel.username : ''}</span>
      <button type="button" disabled={!!busy} onClick={() => void disconnect(channel.id)} aria-label={c.disconnect + ' ' + channel.title}
        className={'min-h-11 font-semibold text-[#214bbb] ' + focus}>{c.disconnect}</button>
      {data.canConnect && data.identity && <MemberVideoComposer platform="telegram" accountId={channel.id} lang={lang} />}
    </li>)}</ul>
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    {notice && <p role="status" className="text-sm text-[#526078]">{notice}</p>}
  </section>;
}
