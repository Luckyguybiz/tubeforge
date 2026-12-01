'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';

const copy = {
  ru: {
    title: 'Подключение канала Telegram', loading: 'Проверяем ссылку', signIn: 'Войти через Telegram',
    signInHint: 'Telegram подтвердит, что это вы. Пароль от Telegram мы не видим.',
    step1: 'Добавьте бота в канал администратором с правом публиковать сообщения.', addBot: 'Открыть бота в Telegram',
    step2: 'Укажите канал', placeholder: '@channel или t.me/channel', connect: 'Подключить канал', checking: 'Проверяем канал',
    done: 'Канал подключён. Возвращаемся в приложение.', back: 'Вернуться в приложение', cancel: 'Отмена', signedIn: 'Вы вошли как',
    errors: {
      expired: 'Ссылка устарела. Начните подключение заново в приложении.', invalid_login: 'Вход через Telegram не подтвердился. Войдите ещё раз.',
      channel_not_found: 'Канал не найден. Проверьте имя и что бот уже добавлен в канал.', not_channel_admin: 'Подключить канал может только его администратор с правом публикации.',
      bot_not_admin: 'Сделайте бота администратором канала с правом публиковать сообщения.', not_a_channel: 'Подключаются только каналы Telegram, не группы.',
      rate_limited: 'Слишком много попыток. Повторите через несколько минут.', invalid_input: 'Укажите канал как @имя или ссылку t.me.',
      fallback: 'Не удалось проверить канал. Повторите попытку.',
    },
  },
  en: {
    title: 'Connect a Telegram channel', loading: 'Checking the link', signIn: 'Sign in with Telegram',
    signInHint: 'Telegram confirms it is you. We never see your Telegram password.',
    step1: 'Add the bot to your channel as an administrator that can post messages.', addBot: 'Open the bot in Telegram',
    step2: 'Enter the channel', placeholder: '@channel or t.me/channel', connect: 'Connect channel', checking: 'Checking the channel',
    done: 'Channel connected. Returning to the app.', back: 'Return to the app', cancel: 'Cancel', signedIn: 'Signed in as',
    errors: {
      expired: 'This link has expired. Start connecting again in the app.', invalid_login: 'Telegram did not confirm the sign-in. Sign in again.',
      channel_not_found: 'Channel not found. Check the name and that the bot is already in the channel.', not_channel_admin: 'Only a channel administrator who can post can connect it.',
      bot_not_admin: 'Make the bot a channel administrator that can post messages.', not_a_channel: 'Only Telegram channels can be connected, not groups.',
      rate_limited: 'Too many attempts. Try again in a few minutes.', invalid_input: 'Enter the channel as @name or a t.me link.',
      fallback: 'Could not check the channel. Try again.',
    },
  },
  es: {
    title: 'Conectar un canal de Telegram', loading: 'Comprobando el enlace', signIn: 'Iniciar sesión con Telegram',
    signInHint: 'Telegram confirma que eres tú. Nunca vemos tu contraseña de Telegram.',
    step1: 'Añade el bot a tu canal como administrador con permiso para publicar mensajes.', addBot: 'Abrir el bot en Telegram',
    step2: 'Indica el canal', placeholder: '@canal o t.me/canal', connect: 'Conectar canal', checking: 'Comprobando el canal',
    done: 'Canal conectado. Volviendo a la app.', back: 'Volver a la app', cancel: 'Cancelar', signedIn: 'Sesión iniciada como',
    errors: {
      expired: 'El enlace ha caducado. Vuelve a empezar en la app.', invalid_login: 'Telegram no confirmó el inicio de sesión. Vuelve a intentarlo.',
      channel_not_found: 'No se encontró el canal. Revisa el nombre y que el bot ya esté en el canal.', not_channel_admin: 'Solo un administrador con permiso para publicar puede conectar el canal.',
      bot_not_admin: 'Haz que el bot sea administrador con permiso para publicar mensajes.', not_a_channel: 'Solo se pueden conectar canales de Telegram, no grupos.',
      rate_limited: 'Demasiados intentos. Inténtalo dentro de unos minutos.', invalid_input: 'Indica el canal como @nombre o un enlace t.me.',
      fallback: 'No se pudo comprobar el canal. Inténtalo de nuevo.',
    },
  },
  pt: {
    title: 'Conectar um canal do Telegram', loading: 'Verificando o link', signIn: 'Entrar com o Telegram',
    signInHint: 'O Telegram confirma que é você. Nunca vemos sua senha do Telegram.',
    step1: 'Adicione o bot ao seu canal como administrador com permissão para publicar mensagens.', addBot: 'Abrir o bot no Telegram',
    step2: 'Informe o canal', placeholder: '@canal ou t.me/canal', connect: 'Conectar canal', checking: 'Verificando o canal',
    done: 'Canal conectado. Voltando ao app.', back: 'Voltar ao app', cancel: 'Cancelar', signedIn: 'Conectado como',
    errors: {
      expired: 'O link expirou. Recomece a conexão no app.', invalid_login: 'O Telegram não confirmou a entrada. Entre novamente.',
      channel_not_found: 'Canal não encontrado. Confira o nome e se o bot já está no canal.', not_channel_admin: 'Só um administrador com permissão para publicar pode conectar o canal.',
      bot_not_admin: 'Torne o bot administrador com permissão para publicar mensagens.', not_a_channel: 'Só é possível conectar canais do Telegram, não grupos.',
      rate_limited: 'Muitas tentativas. Tente de novo em alguns minutos.', invalid_input: 'Informe o canal como @nome ou um link t.me.',
      fallback: 'Não foi possível verificar o canal. Tente novamente.',
    },
  },
  de: {
    title: 'Telegram-Kanal verbinden', loading: 'Link wird geprüft', signIn: 'Mit Telegram anmelden',
    signInHint: 'Telegram bestätigt, dass du es bist. Dein Telegram-Passwort sehen wir nie.',
    step1: 'Füge den Bot deinem Kanal als Administrator mit dem Recht hinzu, Nachrichten zu posten.', addBot: 'Bot in Telegram öffnen',
    step2: 'Kanal angeben', placeholder: '@kanal oder t.me/kanal', connect: 'Kanal verbinden', checking: 'Kanal wird geprüft',
    done: 'Kanal verbunden. Zurück zur App.', back: 'Zurück zur App', cancel: 'Abbrechen', signedIn: 'Angemeldet als',
    errors: {
      expired: 'Der Link ist abgelaufen. Starte die Verbindung in der App neu.', invalid_login: 'Telegram hat die Anmeldung nicht bestätigt. Melde dich erneut an.',
      channel_not_found: 'Kanal nicht gefunden. Prüfe den Namen und ob der Bot schon im Kanal ist.', not_channel_admin: 'Nur ein Administrator mit Posting-Recht kann den Kanal verbinden.',
      bot_not_admin: 'Mache den Bot zum Administrator mit dem Recht, Nachrichten zu posten.', not_a_channel: 'Es lassen sich nur Telegram-Kanäle verbinden, keine Gruppen.',
      rate_limited: 'Zu viele Versuche. Versuche es in ein paar Minuten erneut.', invalid_input: 'Gib den Kanal als @name oder t.me-Link an.',
      fallback: 'Der Kanal konnte nicht geprüft werden. Versuche es erneut.',
    },
  },
  fr: {
    title: 'Associer un canal Telegram', loading: 'Vérification du lien', signIn: 'Se connecter avec Telegram',
    signInHint: 'Telegram confirme que c’est bien vous. Nous ne voyons jamais votre mot de passe Telegram.',
    step1: 'Ajoutez le bot à votre canal comme administrateur autorisé à publier des messages.', addBot: 'Ouvrir le bot dans Telegram',
    step2: 'Indiquez le canal', placeholder: '@canal ou t.me/canal', connect: 'Associer le canal', checking: 'Vérification du canal',
    done: 'Canal associé. Retour à l’app.', back: 'Revenir à l’app', cancel: 'Annuler', signedIn: 'Connecté en tant que',
    errors: {
      expired: 'Ce lien a expiré. Recommencez l’association dans l’app.', invalid_login: 'Telegram n’a pas confirmé la connexion. Reconnectez-vous.',
      channel_not_found: 'Canal introuvable. Vérifiez le nom et que le bot est déjà dans le canal.', not_channel_admin: 'Seul un administrateur autorisé à publier peut associer le canal.',
      bot_not_admin: 'Nommez le bot administrateur avec le droit de publier des messages.', not_a_channel: 'Seuls les canaux Telegram peuvent être associés, pas les groupes.',
      rate_limited: 'Trop de tentatives. Réessayez dans quelques minutes.', invalid_input: 'Indiquez le canal sous la forme @nom ou un lien t.me.',
      fallback: 'Impossible de vérifier le canal. Réessayez.',
    },
  },
};
type Lang = keyof typeof copy;

function pickLang(): Lang {
  const code = (typeof navigator === 'undefined' ? 'en' : navigator.language).slice(0, 2).toLowerCase();
  return code in copy ? code as Lang : 'en';
}

type Info = { loginUrl: string; bot: string | null; cancelUrl: string };
type Login = { raw: string; name: string };

/** Reads the signed result Telegram appends after sign-in and removes it from the address bar. */
function readLogin(): Login | null | 'invalid' {
  const hash = window.location.hash;
  if (!hash.startsWith('#tgAuthResult=')) return null;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  try {
    const raw = decodeURIComponent(hash.slice('#tgAuthResult='.length));
    const data = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/'))) as { first_name?: unknown; last_name?: unknown };
    const name = [data.first_name, data.last_name].filter(part => typeof part === 'string' && part).join(' ');
    return raw.length >= 20 ? { raw, name } : 'invalid';
  } catch { return 'invalid'; }
}

export function TelegramConnect() {
  const params = useSearchParams();
  const state = params.get('state') ?? '';
  const [lang, setLang] = useState<Lang>('en');
  const [info, setInfo] = useState<Info | null>(null);
  const [login, setLogin] = useState<Login | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const started = useRef(false);
  const c = copy[lang];

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const chosen = pickLang();
    setLang(chosen);
    const returned = readLogin();
    if (returned === 'invalid') setError(copy[chosen].errors.invalid_login);
    else if (returned) setLogin(returned);
    fetch('/api/v1/auth/telegram/complete?state=' + encodeURIComponent(state), { cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.loginUrl) throw new Error('expired');
        setInfo(body as Info);
      })
      .catch(() => setError(copy[chosen].errors.expired));
  }, [state]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !login) return;
    const channel = String(new FormData(event.currentTarget).get('channel') ?? '').trim();
    if (!channel) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/auth/telegram/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state, authResult: login.raw, channel }),
      });
      const body = await response.json().catch(() => null) as { returnTo?: string; error?: { code?: string } } | null;
      if (body?.returnTo) {
        if (response.ok) setDone(body.returnTo);
        window.location.assign(body.returnTo);
        return;
      }
      const code = body?.error?.code ?? '';
      if (code === 'invalid_login') setLogin(null);
      setError((c.errors as Record<string, string>)[code] ?? c.errors.fallback);
    } catch {
      setError(c.errors.fallback);
    } finally {
      setBusy(false);
    }
  }

  const button = 'inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold';
  return <main lang={lang === 'pt' ? 'pt-BR' : lang} className="mx-auto grid min-h-dvh max-w-md content-center gap-5 bg-[#f2f4f8] px-5 py-10 text-[#15203a]">
    <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
    {!info && !error && <p role="status" className="text-[#526078]">{c.loading}</p>}
    {done && <section className="grid gap-3 rounded-2xl bg-white p-5">
      <p role="status">{c.done}</p>
      <a href={done} className={button + ' bg-[#2854ec] text-white'}>{c.back}</a>
    </section>}
    {info && !done && !login && <section className="grid gap-3 rounded-2xl bg-white p-5">
      <p className="text-sm text-[#526078]">{c.signInHint}</p>
      <a href={info.loginUrl} className={button + ' bg-[#2854ec] text-white'}>{c.signIn}</a>
    </section>}
    {info && !done && login && <form onSubmit={submit} className="grid gap-4 rounded-2xl bg-white p-5">
      {login.name && <p className="text-sm text-[#526078]">{c.signedIn} {login.name}</p>}
      <div className="grid gap-2">
        <p>1. {c.step1}</p>
        {info.bot && <a href={'https://t.me/' + info.bot + '?startchannel&admin=post_messages'} className="font-semibold text-[#214bbb] underline">{c.addBot} · @{info.bot}</a>}
      </div>
      <label className="grid gap-2">2. {c.step2}
        <input name="channel" required maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={c.placeholder}
          className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-base" />
      </label>
      <button type="submit" disabled={busy} className={button + ' bg-[#2854ec] text-white disabled:opacity-60'}>{busy ? c.checking : c.connect}</button>
    </form>}
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    {info && !done && <a href={info.cancelUrl} className="text-center text-sm font-semibold text-[#214bbb]">{c.cancel}</a>}
  </main>;
}
