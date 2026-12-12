'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Asks people who gave Google data under the older privacy policy to accept the policy of
 * 10 December 2026 (YouTube API Services Developer Policies III.E.3.c). The server decides who
 * sees it (src/lib/autopost/policy-update.ts); the answer goes to the audit log.
 */
export type PolicyUpdateLanguage = 'en' | 'ru' | 'es' | 'pt-br' | 'de' | 'fr' | 'kk';

const ENDPOINT = '/api/v1/autopost-web/policy-update';
const LATER_KEY = 'tf-policy-update-later';

type Copy = { title: string; intro: string; points: [string, string, string]; read: string; accept: string; manage: string; later: string; error: string };

export const policyUpdateCopy: Record<PolicyUpdateLanguage, Copy> = {
  en: {
    title: 'We updated our Privacy Policy',
    intro: 'On 10 December 2026 we described more fully what Google and YouTube data we keep. Please read it and accept it to keep using your connected Google and YouTube accounts.',
    points: [
      'When you connect a YouTube channel, we keep the Google sign-in token with the email address, name and picture of your Google account.',
      'YouTube tokens are kept only on our server, in a database that only the service can reach. Unlike the tokens of other networks, they are not encrypted.',
      'Full backups with Google and YouTube data are kept for at most 7 days, also on a second server in Virginia, United States. Longer-term backups contain no Google or YouTube data.',
    ],
    read: 'Read the Privacy Policy',
    accept: 'Accept',
    manage: 'Connected accounts',
    later: 'Not now',
    error: 'We could not save your answer. Try again.',
  },
  ru: {
    title: 'Мы обновили политику конфиденциальности',
    intro: '10 декабря 2026 года мы подробнее описали, какие данные Google и YouTube храним. Прочитайте её и примите, чтобы и дальше пользоваться подключёнными аккаунтами Google и YouTube.',
    points: [
      'Когда вы подключаете канал YouTube, мы храним токен входа Google с адресом почты, именем и фото вашего аккаунта Google.',
      'Токены YouTube хранятся только на нашем сервере, в базе, к которой есть доступ только у сервиса. В отличие от токенов других сетей, они не зашифрованы.',
      'Полные резервные копии с данными Google и YouTube хранятся не дольше 7 дней, в том числе на втором сервере в Вирджинии (США). В долгих копиях данных Google и YouTube нет.',
    ],
    read: 'Открыть политику',
    accept: 'Принимаю',
    manage: 'Подключённые аккаунты',
    later: 'Не сейчас',
    error: 'Не удалось сохранить ответ. Попробуйте ещё раз.',
  },
  es: {
    title: 'Actualizamos nuestra Política de privacidad',
    intro: 'El 10 de diciembre de 2026 describimos con más detalle qué datos de Google y YouTube guardamos. Léela y acéptala para seguir usando tus cuentas de Google y YouTube conectadas.',
    points: [
      'Cuando conectas un canal de YouTube, guardamos el token de inicio de sesión de Google con el correo, el nombre y la foto de tu cuenta de Google.',
      'Los tokens de YouTube se guardan solo en nuestro servidor, en una base de datos a la que solo accede el servicio. A diferencia de los tokens de otras redes, no están cifrados.',
      'Las copias de seguridad completas con datos de Google y YouTube se guardan como máximo 7 días, también en un segundo servidor en Virginia (Estados Unidos). Las copias a más largo plazo no contienen datos de Google ni de YouTube.',
    ],
    read: 'Leer la Política de privacidad',
    accept: 'Aceptar',
    manage: 'Cuentas conectadas',
    later: 'Ahora no',
    error: 'No pudimos guardar tu respuesta. Inténtalo de nuevo.',
  },
  'pt-br': {
    title: 'Atualizamos nossa Política de Privacidade',
    intro: 'Em 10 de dezembro de 2026 descrevemos com mais detalhes quais dados do Google e do YouTube guardamos. Leia e aceite para continuar usando suas contas do Google e do YouTube conectadas.',
    points: [
      'Quando você conecta um canal do YouTube, guardamos o token de login do Google com o e-mail, o nome e a foto da sua conta do Google.',
      'Os tokens do YouTube ficam apenas no nosso servidor, em um banco de dados que só o serviço acessa. Diferente dos tokens de outras redes, eles não são criptografados.',
      'Backups completos com dados do Google e do YouTube são mantidos por no máximo 7 dias, inclusive em um segundo servidor na Virgínia (Estados Unidos). Backups de longo prazo não contêm dados do Google nem do YouTube.',
    ],
    read: 'Ler a Política de Privacidade',
    accept: 'Aceitar',
    manage: 'Contas conectadas',
    later: 'Agora não',
    error: 'Não foi possível salvar sua resposta. Tente novamente.',
  },
  de: {
    title: 'Wir haben unsere Datenschutzerklärung aktualisiert',
    intro: 'Am 10. Dezember 2026 haben wir genauer beschrieben, welche Google- und YouTube-Daten wir speichern. Lies sie und stimme zu, um deine verbundenen Google- und YouTube-Konten weiter zu nutzen.',
    points: [
      'Wenn du einen YouTube-Kanal verbindest, speichern wir das Google-Anmeldetoken mit E-Mail-Adresse, Name und Bild deines Google-Kontos.',
      'YouTube-Tokens liegen nur auf unserem Server, in einer Datenbank, auf die nur der Dienst zugreifen kann. Anders als die Tokens anderer Netzwerke sind sie nicht verschlüsselt.',
      'Vollständige Sicherungen mit Google- und YouTube-Daten bewahren wir höchstens 7 Tage auf, auch auf einem zweiten Server in Virginia (USA). Längerfristige Sicherungen enthalten keine Google- oder YouTube-Daten.',
    ],
    read: 'Datenschutzerklärung lesen',
    accept: 'Zustimmen',
    manage: 'Verbundene Konten',
    later: 'Später',
    error: 'Deine Antwort konnte nicht gespeichert werden. Versuche es erneut.',
  },
  fr: {
    title: 'Nous avons mis à jour notre Politique de confidentialité',
    intro: 'Le 10 décembre 2026, nous avons décrit plus précisément les données Google et YouTube que nous conservons. Lisez-la et acceptez-la pour continuer à utiliser vos comptes Google et YouTube connectés.',
    points: [
      'Lorsque vous connectez une chaîne YouTube, nous conservons le jeton de connexion Google avec l’adresse e-mail, le nom et la photo de votre compte Google.',
      'Les jetons YouTube sont conservés uniquement sur notre serveur, dans une base de données accessible au seul service. Contrairement aux jetons des autres réseaux, ils ne sont pas chiffrés.',
      'Les sauvegardes complètes contenant des données Google et YouTube sont conservées 7 jours au maximum, y compris sur un second serveur en Virginie (États-Unis). Les sauvegardes à plus long terme ne contiennent aucune donnée Google ni YouTube.',
    ],
    read: 'Lire la Politique de confidentialité',
    accept: 'Accepter',
    manage: 'Comptes connectés',
    later: 'Plus tard',
    error: 'Impossible d’enregistrer votre réponse. Réessayez.',
  },
  kk: {
    title: 'Құпиялылық саясатын жаңарттық',
    intro: '2026 жылғы 10 желтоқсанда Google мен YouTube деректерінің қайсысын сақтайтынымызды толығырақ сипаттадық. Қосылған Google және YouTube аккаунттарын пайдалана беру үшін саясатты оқып, қабылдаңыз.',
    points: [
      'YouTube арнасын қосқанда Google-ға кіру токенін Google аккаунтыңыздың поштасымен, атымен және суретімен бірге сақтаймыз.',
      'YouTube токендері тек біздің серверде, тек сервис қол жеткізе алатын дерекқорда сақталады. Басқа желілердің токендерінен айырмашылығы, олар шифрланбаған.',
      'Google мен YouTube деректері бар толық сақтық көшірмелер 7 күннен аспай сақталады, оның ішінде АҚШ-тағы (Вирджиния) екінші серверде. Ұзақ мерзімді көшірмелерде Google мен YouTube деректері жоқ.',
    ],
    read: 'Саясатты ашу',
    accept: 'Қабылдаймын',
    manage: 'Қосылған аккаунттар',
    later: 'Кейінірек',
    error: 'Жауапты сақтау мүмкін болмады. Қайталап көріңіз.',
  },
};

const primary = 'min-h-11 rounded-lg bg-[#2854ec] px-4 text-sm font-semibold text-white hover:bg-[#2048cf] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec]';
const secondary = 'inline-flex min-h-11 items-center rounded-lg border border-[#dbe2ef] bg-white px-4 text-sm font-semibold text-[#15203a] hover:bg-[#f0f4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec]';
const quiet = 'min-h-11 rounded-lg px-3 text-sm font-semibold text-[#526078] hover:text-[#15203a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2854ec]';

export function PolicyUpdateDialog({ lang, privacyHref, paused = false, manageHref, onManage }: {
  lang: string;
  privacyHref: string;
  /** True while the person is on the page where accounts are disconnected. */
  paused?: boolean;
  manageHref?: string;
  onManage?: () => void;
}) {
  const [version, setVersion] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  const dialog = useRef<HTMLDialogElement>(null);
  const language = (Object.hasOwn(policyUpdateCopy, lang) ? lang : 'en') as PolicyUpdateLanguage;
  const c = policyUpdateCopy[language];

  useEffect(() => {
    if (paused) return;
    try {
      if (sessionStorage.getItem(LATER_KEY)) return;
    } catch { /* Storage is optional in private browsing. */ }
    const controller = new AbortController();
    fetch(ENDPOINT, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { needed?: boolean; version?: string } | null) => setVersion(data?.needed && data.version ? data.version : null))
      .catch(() => { /* Best effort: the check runs again on the next page. */ });
    return () => controller.abort();
  }, [paused]);

  const open = Boolean(version) && !paused;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function later() {
    try { sessionStorage.setItem(LATER_KEY, '1'); } catch { /* Storage is optional. */ }
    setVersion(null);
  }

  async function accept() {
    if (!version) return;
    setState('saving');
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      });
      if (!res.ok) throw new Error('policy_update_' + res.status);
      setState('idle');
      setVersion(null);
    } catch {
      setState('error');
    }
  }

  if (!version) return null;
  return <dialog ref={dialog} lang={language === 'pt-br' ? 'pt-BR' : language} aria-labelledby="policy-update-title" aria-describedby="policy-update-intro"
    onCancel={(event) => { event.preventDefault(); later(); }}
    className="fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,520px)] max-w-none overflow-y-auto rounded-2xl border-0 bg-white p-6 text-[#15203a] shadow-xl backdrop:bg-[#0b1220]/50">
    <h2 id="policy-update-title" className="text-lg font-semibold tracking-tight">{c.title}</h2>
    <p id="policy-update-intro" className="mt-2 text-sm leading-relaxed text-[#526078]">{c.intro}</p>
    <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#15203a]">
      {c.points.map((point) => <li key={point}>{point}</li>)}
    </ul>
    <p className="mt-4 text-sm">
      <a href={privacyHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#214bbb] underline underline-offset-4">{c.read}</a>
    </p>
    {state === 'error' && <p role="alert" className="mt-3 text-sm text-[#b42335]">{c.error}</p>}
    <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
      <button type="button" onClick={later} className={quiet}>{c.later}</button>
      {onManage
        ? <button type="button" onClick={onManage} className={secondary}>{c.manage}</button>
        : manageHref && <a href={manageHref} className={secondary}>{c.manage}</a>}
      <button type="button" autoFocus disabled={state === 'saving'} onClick={() => void accept()} className={primary}>{c.accept}</button>
    </div>
  </dialog>;
}
