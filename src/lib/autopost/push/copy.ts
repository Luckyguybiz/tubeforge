/**
 * Texts of the phone notifications in the six languages of the app. Short, in the voice of the app
 * (mobile/docs/design/DESIGN.md of autopost-app): sentences, no dashes, « · » between parts of a line.
 * Failure reasons come from the error code only, never from the provider text.
 */
import { classifyError } from '../service';

export const PUSH_LOCALES = ['ru', 'en', 'es', 'de', 'fr', 'pt-BR'] as const;
export type PushLocale = (typeof PUSH_LOCALES)[number];

export function pushLocale(value: unknown): PushLocale {
  if (typeof value !== 'string') return 'en';
  const lower = value.trim().toLowerCase();
  if (lower.startsWith('pt')) return 'pt-BR';
  const base = lower.split(/[-_]/)[0];
  return (PUSH_LOCALES as readonly string[]).includes(base) ? (base as PushLocale) : 'en';
}

export type PushReason =
  | 'quota' | 'auth' | 'file_missing' | 'duplicate' | 'network' | 'rejected' | 'unknown' | 'unknown_delivery'
  | 'social_quota' | 'social_network' | 'x_plan_required' | 'x_quota_exhausted';

/** The reason code of a failed post, from the log-safe error note the worker stores. */
export function pushReason(errorMessage: string | null | undefined): PushReason {
  const x = /\bx_(plan_required|quota_exhausted)\b/.exec(errorMessage ?? '');
  if (x) return `x_${x[1]}` as PushReason;
  return classifyError(errorMessage);
}

function ruPlural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

interface Copy {
  q: (s: string) => string;
  more: (n: number) => string;
  publishedOne: string;
  publishedMany: (n: number) => string;
  failedOne: string;
  failedMany: (n: number) => string;
  failedManyBody: string;
  stockTitle: string;
  stockLowOne: (channel: string) => string;
  stockEmptyTitle: (channel: string) => string;
  stockEmptyBody: string;
  stockMany: (n: number, names: string) => string;
  accessEndingTitle: (network: string) => string;
  accessEndingWeek: string;
  accessEndingDay: string;
  accessEndingManyTitle: string;
  accessEndingManyBody: string;
  networkOpenOne: (network: string) => string;
  networkOpenBody: string;
  networkOpenMany: string;
  networkOpenManyBody: (names: string) => string;
  reasons: Record<PushReason, string>;
}

const COPY: Record<PushLocale, Copy> = {
  ru: {
    q: (s) => `«${s}»`,
    more: (n) => `и ещё ${n}`,
    publishedOne: 'Ролик вышел',
    publishedMany: (n) => `${ruPlural(n, 'Вышел', 'Вышло', 'Вышло')} ${n} ${ruPlural(n, 'ролик', 'ролика', 'роликов')}`,
    failedOne: 'Ролик не вышел',
    failedMany: (n) => `Не ${ruPlural(n, 'вышел', 'вышло', 'вышло')} ${n} ${ruPlural(n, 'ролик', 'ролика', 'роликов')}`,
    failedManyBody: 'Откройте приложение: там причины и что сделать.',
    stockTitle: 'Запас заканчивается',
    stockLowOne: (c) => `У «${c}» роликов меньше чем на два дня. Добавьте новые, чтобы канал не замолчал.`,
    stockEmptyTitle: (c) => `У «${c}» закончились ролики`,
    stockEmptyBody: 'Канал замолчит, пока вы не добавите новые.',
    stockMany: (n, names) => `У ${n} ${ruPlural(n, 'канала', 'каналов', 'каналов')} роликов меньше чем на два дня: ${names}.`,
    accessEndingTitle: (n) => `Доступ ${n} скоро закончится`,
    accessEndingWeek: 'Через неделю канал отключится: сеть выдаёт доступ на ограниченный срок. Подключите его заново, чтобы ролики выходили без пропусков.',
    accessEndingDay: 'Завтра канал отключится. Подключите его заново сегодня, чтобы ролики вышли по расписанию.',
    accessEndingManyTitle: 'Доступ к каналам скоро закончится',
    accessEndingManyBody: 'Подключите их заново, чтобы ролики выходили без пропусков.',
    networkOpenOne: (n) => `Можно подключать ${n}`,
    networkOpenBody: 'Сеть открылась. Подключите канал и ставьте ролики в расписание.',
    networkOpenMany: 'Открылись новые сети',
    networkOpenManyBody: (names) => `${names}. Подключите каналы и ставьте ролики в расписание.`,
    reasons: {
      quota: 'Дневной лимит площадки исчерпан. Повторите завтра.',
      auth: 'Канал отключился. Подключите его заново.',
      file_missing: 'Файл ролика недоступен. Загрузите его заново.',
      duplicate: 'Площадка считает ролик повтором.',
      network: 'Загрузка оборвалась. Повторите в приложении.',
      rejected: 'Площадка отклонила ролик.',
      unknown: 'Откройте приложение, чтобы повторить.',
      unknown_delivery: 'Он мог уже выйти. Проверьте площадку, прежде чем повторять.',
      social_quota: 'Площадка временно ограничила публикации.',
      social_network: 'Не удалось проверить результат. Посмотрите в приложении.',
      x_plan_required: 'X доступен на тарифах Solo и Studio.',
      x_quota_exhausted: 'Посты в X на этот месяц закончились.',
    },
  },
  en: {
    q: (s) => `“${s}”`,
    more: (n) => `and ${n} more`,
    publishedOne: 'Video published',
    publishedMany: (n) => `${n} videos published`,
    failedOne: 'A video did not go out',
    failedMany: (n) => `${n} videos did not go out`,
    failedManyBody: 'Open the app to see why and what to do.',
    stockTitle: 'Stock is running low',
    stockLowOne: (c) => `${c} has under two days of videos. Add more to keep it going.`,
    stockEmptyTitle: (c) => `${c} has run out of videos`,
    stockEmptyBody: 'The channel will go quiet until you add more.',
    stockMany: (n, names) => `${n} channels have under two days of videos: ${names}.`,
    accessEndingTitle: (n) => `${n} access ends soon`,
    accessEndingWeek: 'The channel disconnects in a week: the network grants access for a limited time. Reconnect it so your videos keep going out.',
    accessEndingDay: 'The channel disconnects tomorrow. Reconnect it today so your videos go out on schedule.',
    accessEndingManyTitle: 'Channel access ends soon',
    accessEndingManyBody: 'Reconnect them so your videos keep going out.',
    networkOpenOne: (n) => `${n} is now open`,
    networkOpenBody: 'Connect your account and start scheduling videos.',
    networkOpenMany: 'New networks are open',
    networkOpenManyBody: (names) => `${names}. Connect your accounts and start scheduling videos.`,
    reasons: {
      quota: 'The platform daily limit is used up. Try again tomorrow.',
      auth: 'The channel was disconnected. Reconnect it.',
      file_missing: 'The video file is unavailable. Upload it again.',
      duplicate: 'The platform sees it as a duplicate.',
      network: 'The upload was interrupted. Retry it in the app.',
      rejected: 'The platform rejected the video.',
      unknown: 'Open the app to try again.',
      unknown_delivery: 'It may already be live. Check the platform before retrying.',
      social_quota: 'The platform limited posting for now.',
      social_network: 'Could not confirm the result. Check it in the app.',
      x_plan_required: 'X is available on Solo and Studio.',
      x_quota_exhausted: 'Your X posts for this month are used up.',
    },
  },
  es: {
    q: (s) => `«${s}»`,
    more: (n) => `y ${n} más`,
    publishedOne: 'Vídeo publicado',
    publishedMany: (n) => `${n} vídeos publicados`,
    failedOne: 'Un vídeo no se publicó',
    failedMany: (n) => `${n} vídeos no se publicaron`,
    failedManyBody: 'Abre la app para ver el motivo y qué hacer.',
    stockTitle: 'Quedan pocos vídeos',
    stockLowOne: (c) => `A ${c} le quedan vídeos para menos de dos días. Añade más para que siga publicando.`,
    stockEmptyTitle: (c) => `${c} se ha quedado sin vídeos`,
    stockEmptyBody: 'El canal dejará de publicar hasta que añadas más.',
    stockMany: (n, names) => `A ${n} canales les quedan vídeos para menos de dos días: ${names}.`,
    accessEndingTitle: (n) => `El acceso a ${n} termina pronto`,
    accessEndingWeek: 'El canal se desconectará en una semana: la red da acceso por tiempo limitado. Vuelve a conectarlo para que tus vídeos sigan publicándose.',
    accessEndingDay: 'El canal se desconectará mañana. Vuelve a conectarlo hoy para que tus vídeos salgan a su hora.',
    accessEndingManyTitle: 'El acceso a tus canales termina pronto',
    accessEndingManyBody: 'Vuelve a conectarlos para que tus vídeos sigan publicándose.',
    networkOpenOne: (n) => `${n} ya está disponible`,
    networkOpenBody: 'Conecta tu cuenta y empieza a programar vídeos.',
    networkOpenMany: 'Hay nuevas redes disponibles',
    networkOpenManyBody: (names) => `${names}. Conecta tus cuentas y empieza a programar vídeos.`,
    reasons: {
      quota: 'Se agotó el límite diario de la plataforma. Inténtalo mañana.',
      auth: 'El canal se desconectó. Vuelve a conectarlo.',
      file_missing: 'El archivo del vídeo no está disponible. Súbelo de nuevo.',
      duplicate: 'La plataforma lo considera un duplicado.',
      network: 'La subida se interrumpió. Reinténtala en la app.',
      rejected: 'La plataforma rechazó el vídeo.',
      unknown: 'Abre la app para volver a intentarlo.',
      unknown_delivery: 'Puede que ya esté publicado. Revisa la plataforma antes de reintentar.',
      social_quota: 'La plataforma limitó las publicaciones por ahora.',
      social_network: 'No se pudo confirmar el resultado. Revísalo en la app.',
      x_plan_required: 'X está disponible en Solo y Studio.',
      x_quota_exhausted: 'Se agotaron tus posts de X de este mes.',
    },
  },
  de: {
    q: (s) => `„${s}“`,
    more: (n) => `und ${n} weitere`,
    publishedOne: 'Video veröffentlicht',
    publishedMany: (n) => `${n} Videos veröffentlicht`,
    failedOne: 'Ein Video wurde nicht veröffentlicht',
    failedMany: (n) => `${n} Videos wurden nicht veröffentlicht`,
    failedManyBody: 'Öffne die App, um Gründe und Lösungen zu sehen.',
    stockTitle: 'Vorrat wird knapp',
    stockLowOne: (c) => `${c} hat Videos für weniger als zwei Tage. Lege nach, damit der Kanal weiterläuft.`,
    stockEmptyTitle: (c) => `${c} hat keine Videos mehr`,
    stockEmptyBody: 'Der Kanal pausiert, bis du neue hinzufügst.',
    stockMany: (n, names) => `${n} Kanäle haben Videos für weniger als zwei Tage: ${names}.`,
    accessEndingTitle: (n) => `Der Zugriff auf ${n} endet bald`,
    accessEndingWeek: 'Der Kanal wird in einer Woche getrennt: Das Netzwerk gewährt den Zugriff nur für begrenzte Zeit. Verbinde ihn neu, damit deine Videos weiter erscheinen.',
    accessEndingDay: 'Der Kanal wird morgen getrennt. Verbinde ihn heute neu, damit deine Videos pünktlich erscheinen.',
    accessEndingManyTitle: 'Der Zugriff auf deine Kanäle endet bald',
    accessEndingManyBody: 'Verbinde sie neu, damit deine Videos weiter erscheinen.',
    networkOpenOne: (n) => `${n} ist jetzt verfügbar`,
    networkOpenBody: 'Verbinde dein Konto und plane deine Videos.',
    networkOpenMany: 'Neue Netzwerke sind verfügbar',
    networkOpenManyBody: (names) => `${names}. Verbinde deine Konten und plane deine Videos.`,
    reasons: {
      quota: 'Das Tageslimit der Plattform ist erreicht. Versuche es morgen erneut.',
      auth: 'Der Kanal wurde getrennt. Verbinde ihn neu.',
      file_missing: 'Die Videodatei ist nicht verfügbar. Lade sie erneut hoch.',
      duplicate: 'Die Plattform hält es für ein Duplikat.',
      network: 'Der Upload wurde unterbrochen. Starte ihn in der App neu.',
      rejected: 'Die Plattform hat das Video abgelehnt.',
      unknown: 'Öffne die App, um es erneut zu versuchen.',
      unknown_delivery: 'Es ist vielleicht schon online. Prüfe die Plattform, bevor du es erneut versuchst.',
      social_quota: 'Die Plattform hat Beiträge vorübergehend begrenzt.',
      social_network: 'Das Ergebnis ließ sich nicht prüfen. Sieh in der App nach.',
      x_plan_required: 'X ist in Solo und Studio verfügbar.',
      x_quota_exhausted: 'Deine X-Beiträge für diesen Monat sind aufgebraucht.',
    },
  },
  fr: {
    q: (s) => `« ${s} »`,
    more: (n) => `et ${n} autres`,
    publishedOne: 'Vidéo publiée',
    publishedMany: (n) => `${n} vidéos publiées`,
    failedOne: 'Une vidéo n’a pas été publiée',
    failedMany: (n) => `${n} vidéos n’ont pas été publiées`,
    failedManyBody: 'Ouvrez l’application pour voir pourquoi et quoi faire.',
    stockTitle: 'La réserve diminue',
    stockLowOne: (c) => `${c} a des vidéos pour moins de deux jours. Ajoutez-en pour continuer à publier.`,
    stockEmptyTitle: (c) => `${c} n’a plus de vidéos`,
    stockEmptyBody: 'La chaîne ne publiera plus tant que vous n’en ajoutez pas.',
    stockMany: (n, names) => `${n} chaînes ont des vidéos pour moins de deux jours : ${names}.`,
    accessEndingTitle: (n) => `L’accès à ${n} expire bientôt`,
    accessEndingWeek: 'La chaîne sera déconnectée dans une semaine : le réseau accorde l’accès pour une durée limitée. Reconnectez-la pour que vos vidéos continuent de sortir.',
    accessEndingDay: 'La chaîne sera déconnectée demain. Reconnectez-la aujourd’hui pour que vos vidéos sortent à l’heure.',
    accessEndingManyTitle: 'L’accès à vos chaînes expire bientôt',
    accessEndingManyBody: 'Reconnectez-les pour que vos vidéos continuent de sortir.',
    networkOpenOne: (n) => `${n} est maintenant disponible`,
    networkOpenBody: 'Connectez votre compte et programmez vos vidéos.',
    networkOpenMany: 'De nouveaux réseaux sont disponibles',
    networkOpenManyBody: (names) => `${names}. Connectez vos comptes et programmez vos vidéos.`,
    reasons: {
      quota: 'La limite quotidienne de la plateforme est atteinte. Réessayez demain.',
      auth: 'La chaîne a été déconnectée. Reconnectez-la.',
      file_missing: 'Le fichier vidéo est indisponible. Importez-le à nouveau.',
      duplicate: 'La plateforme la considère comme un doublon.',
      network: 'L’envoi a été interrompu. Relancez-le dans l’application.',
      rejected: 'La plateforme a refusé la vidéo.',
      unknown: 'Ouvrez l’application pour réessayer.',
      unknown_delivery: 'Elle est peut-être déjà en ligne. Vérifiez la plateforme avant de réessayer.',
      social_quota: 'La plateforme a limité les publications pour le moment.',
      social_network: 'Impossible de confirmer le résultat. Vérifiez dans l’application.',
      x_plan_required: 'X est disponible avec Solo et Studio.',
      x_quota_exhausted: 'Vos posts X de ce mois sont épuisés.',
    },
  },
  'pt-BR': {
    q: (s) => `“${s}”`,
    more: (n) => `e mais ${n}`,
    publishedOne: 'Vídeo publicado',
    publishedMany: (n) => `${n} vídeos publicados`,
    failedOne: 'Um vídeo não foi publicado',
    failedMany: (n) => `${n} vídeos não foram publicados`,
    failedManyBody: 'Abra o app para ver o motivo e o que fazer.',
    stockTitle: 'Poucos vídeos na reserva',
    stockLowOne: (c) => `${c} tem vídeos para menos de dois dias. Adicione mais para continuar publicando.`,
    stockEmptyTitle: (c) => `${c} ficou sem vídeos`,
    stockEmptyBody: 'O canal vai parar de publicar até você adicionar mais.',
    stockMany: (n, names) => `${n} canais têm vídeos para menos de dois dias: ${names}.`,
    accessEndingTitle: (n) => `O acesso ao ${n} termina em breve`,
    accessEndingWeek: 'O canal será desconectado em uma semana: a rede concede acesso por tempo limitado. Conecte de novo para seus vídeos continuarem saindo.',
    accessEndingDay: 'O canal será desconectado amanhã. Conecte de novo hoje para seus vídeos saírem no horário.',
    accessEndingManyTitle: 'O acesso aos seus canais termina em breve',
    accessEndingManyBody: 'Conecte de novo para seus vídeos continuarem saindo.',
    networkOpenOne: (n) => `${n} já está disponível`,
    networkOpenBody: 'Conecte sua conta e comece a agendar vídeos.',
    networkOpenMany: 'Novas redes disponíveis',
    networkOpenManyBody: (names) => `${names}. Conecte suas contas e comece a agendar vídeos.`,
    reasons: {
      quota: 'O limite diário da plataforma acabou. Tente amanhã.',
      auth: 'O canal foi desconectado. Conecte de novo.',
      file_missing: 'O arquivo do vídeo não está disponível. Envie de novo.',
      duplicate: 'A plataforma considera o vídeo duplicado.',
      network: 'O envio foi interrompido. Tente de novo no app.',
      rejected: 'A plataforma recusou o vídeo.',
      unknown: 'Abra o app para tentar de novo.',
      unknown_delivery: 'Ele pode já estar no ar. Confira a plataforma antes de tentar de novo.',
      social_quota: 'A plataforma limitou as publicações por enquanto.',
      social_network: 'Não foi possível confirmar o resultado. Confira no app.',
      x_plan_required: 'O X está disponível no Solo e no Studio.',
      x_quota_exhausted: 'Seus posts no X deste mês acabaram.',
    },
  },
};

/** Names of the networks in a notification; the ids are the ones of platformList. */
export const NETWORK_TITLES: Record<string, string> = {
  youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads', pinterest: 'Pinterest',
  linkedin: 'LinkedIn', bluesky: 'Bluesky', tumblr: 'Tumblr', vk: 'VK', ok: 'OK', discord: 'Discord', x: 'X', mastodon: 'Mastodon',
  misskey: 'Misskey', pixelfed: 'Pixelfed', wordpress: 'WordPress', viber: 'Viber', ghost: 'Ghost', line: 'LINE', blogger: 'Blogger',
  smugmug: 'SmugMug', nostr: 'Nostr', peertube: 'PeerTube', lemmy: 'Lemmy', telegram: 'Telegram',
};

export function pushCopy(locale: PushLocale): Copy {
  return COPY[locale];
}

/** Up to two names, then «and N more». */
export function nameList(locale: PushLocale, names: string[], quote = true): string {
  const c = COPY[locale];
  const shown = names.slice(0, 2).map((n) => (quote ? c.q(n) : n));
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} ${c.more(rest)}` : shown.join(', ');
}
