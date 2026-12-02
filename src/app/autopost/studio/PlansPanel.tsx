'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { marketLang, type StudioLanguage } from '../market-locales';
import { StudioError, studioRequest, type StudioBilling } from './studio-api';

type Period = 'month' | 'year';
type PlanCard = StudioBilling['plans'][number];
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2854ec]';
const planName = { FREE: 'Free', SOLO: 'Solo', STUDIO: 'Studio' } as const;

const copy = {
  ru: {
    current: 'Текущий тариф', free: 'Бесплатно, без срока и без карты.',
    trial: 'Пробный период до {date}. После него начнётся оплата.', trialOff: 'Пробный период до {date}. Продление отключено.',
    renews: 'Следующее списание {date}.', ends: 'Продление отключено. Тариф действует до {date}.',
    grace: 'Оплата не прошла. Проверьте способ оплаты: тариф действует до {date}.', active: 'Тариф активен.',
    monthly: 'оплата раз в месяц', yearly: 'оплата раз в год',
    appStore: 'Подписка оформлена в App Store. Изменить или отменить её можно в настройках Apple ID на iPhone.',
    playStore: 'Подписка оформлена в Google Play. Изменить или отменить её можно в разделе подписок Google Play.',
    promo: 'Доступ открыт нашей командой, оплата не нужна.',
    manage: 'Управлять подпиской', opening: 'Открываем',
    usage: 'Использование', channels: 'Каналы', queue: 'Ролики в очереди', of: '{used} из {limit}', unlimited: 'Без ограничений',
    over: 'Ограничения пока не включены. Все подключённые каналы и запланированные ролики продолжают работать.',
    full: 'Место на тарифе закончилось. Подключённые каналы и запланированные ролики продолжают работать.',
    all: 'Все тарифы', period: 'Период оплаты', month: 'Месяц', year: 'Год', perMonth: 'в месяц', perYear: 'в год',
    save: 'Экономия {percent}', freeDays: '{days} бесплатно', tryFree: 'Попробовать {days} бесплатно', pick: 'Выбрать {plan}',
    then: 'Затем {price} в год. Отменить можно в любой момент.', yours: 'Ваш тариф',
    batch: 'Роликов за одну загрузку', stats: 'Статистика', members: 'Участники',
    xPosts: 'Постов в X за месяц', notIncluded: 'Не входит', xNote: 'В X пост со ссылкой считается за 5 постов.',
    soon: 'Оплата на сайте скоро откроется.', stripe: 'Оплата проходит на защищённой странице Stripe.',
    success: 'Готово. Тариф обновится в течение минуты.', successDone: 'Готово. Тариф {plan} подключён.', cancelled: 'Оплата отменена. Деньги не списаны.',
    busy: 'Слишком много попыток. Попробуйте через несколько минут.', failed: 'Не получилось открыть оплату. Попробуйте ещё раз чуть позже.',
    inStore: 'У вас уже есть подписка из магазина приложений. Изменить её можно в настройках магазина.',
    already: 'У вас уже есть тариф. Изменить его можно в управлении подпиской.',
    loadError: 'Не получилось загрузить тарифы. Проверьте интернет и попробуйте ещё раз.', retry: 'Обновить',
  },
  en: {
    current: 'Current plan', free: 'Free, with no end date and no card.',
    trial: 'Free trial until {date}. Billing starts after that.', trialOff: 'Free trial until {date}. Renewal is turned off.',
    renews: 'Next payment on {date}.', ends: 'Renewal is turned off. The plan stays active until {date}.',
    grace: 'The payment did not go through. Check your payment method: the plan stays active until {date}.', active: 'The plan is active.',
    monthly: 'billed monthly', yearly: 'billed yearly',
    appStore: 'This subscription is managed in the App Store. Change or cancel it in your Apple ID settings on iPhone.',
    playStore: 'This subscription is managed in Google Play. Change or cancel it in Google Play subscriptions.',
    promo: 'Our team opened this access for you. No payment is needed.',
    manage: 'Manage subscription', opening: 'Opening',
    usage: 'Usage', channels: 'Channels', queue: 'Videos in the queue', of: '{used} of {limit}', unlimited: 'No limit',
    over: 'Limits are not switched on yet. All connected channels and scheduled videos keep working.',
    full: 'This plan has no room left. Connected channels and scheduled videos keep working.',
    all: 'All plans', period: 'Billing period', month: 'Monthly', year: 'Yearly', perMonth: 'per month', perYear: 'per year',
    save: 'Save {percent}', freeDays: '{days} free', tryFree: 'Try {days} free', pick: 'Choose {plan}',
    then: 'Then {price} per year. Cancel any time.', yours: 'Your plan',
    batch: 'Videos per upload', stats: 'Statistics', members: 'People',
    xPosts: 'X posts per month', notIncluded: 'Not included', xNote: 'On X, a post with a link counts as 5 posts.',
    soon: 'Payment on the website opens soon.', stripe: 'Payment is handled on a secure Stripe page.',
    success: 'All set. Your plan will update within a minute.', successDone: 'All set. The {plan} plan is active.', cancelled: 'Payment cancelled. You were not charged.',
    busy: 'Too many attempts. Try again in a few minutes.', failed: 'Could not open the payment page. Try again a little later.',
    inStore: 'You already have a subscription from an app store. Change it in the store settings.',
    already: 'You already have a plan. Change it in subscription management.',
    loadError: 'Could not load the plans. Check your connection and try again.', retry: 'Refresh',
  },
  es: {
    current: 'Plan actual', free: 'Gratis, sin fecha de fin y sin tarjeta.',
    trial: 'Prueba gratuita hasta el {date}. Después empezará el cobro.', trialOff: 'Prueba gratuita hasta el {date}. La renovación está desactivada.',
    renews: 'Próximo pago el {date}.', ends: 'La renovación está desactivada. El plan sigue activo hasta el {date}.',
    grace: 'El pago no se ha completado. Revisa tu método de pago: el plan sigue activo hasta el {date}.', active: 'El plan está activo.',
    monthly: 'pago mensual', yearly: 'pago anual',
    appStore: 'Esta suscripción se gestiona en el App Store. Cámbiala o cancélala en los ajustes de tu Apple ID en el iPhone.',
    playStore: 'Esta suscripción se gestiona en Google Play. Cámbiala o cancélala en las suscripciones de Google Play.',
    promo: 'Nuestro equipo te ha dado este acceso. No hace falta pagar.',
    manage: 'Gestionar la suscripción', opening: 'Abriendo',
    usage: 'Uso', channels: 'Canales', queue: 'Vídeos en cola', of: '{used} de {limit}', unlimited: 'Sin límite',
    over: 'Los límites todavía no están activos. Todos los canales conectados y los vídeos programados siguen funcionando.',
    full: 'No queda espacio en este plan. Los canales conectados y los vídeos programados siguen funcionando.',
    all: 'Todos los planes', period: 'Periodo de pago', month: 'Mensual', year: 'Anual', perMonth: 'al mes', perYear: 'al año',
    save: 'Ahorra un {percent}', freeDays: '{days} gratis', tryFree: 'Probar {days} gratis', pick: 'Elegir {plan}',
    then: 'Después, {price} al año. Cancela cuando quieras.', yours: 'Tu plan',
    batch: 'Vídeos por subida', stats: 'Estadísticas', members: 'Personas',
    xPosts: 'Publicaciones en X al mes', notIncluded: 'No incluido', xNote: 'En X, una publicación con un enlace cuenta como 5.',
    soon: 'El pago en la web estará disponible pronto.', stripe: 'El pago se realiza en una página segura de Stripe.',
    success: 'Listo. Tu plan se actualizará en un minuto.', successDone: 'Listo. El plan {plan} está activo.', cancelled: 'Pago cancelado. No se te ha cobrado nada.',
    busy: 'Demasiados intentos. Vuelve a intentarlo en unos minutos.', failed: 'No se pudo abrir la página de pago. Inténtalo de nuevo un poco más tarde.',
    inStore: 'Ya tienes una suscripción de una tienda de aplicaciones. Cámbiala en los ajustes de la tienda.',
    already: 'Ya tienes un plan. Cámbialo en la gestión de la suscripción.',
    loadError: 'No se pudieron cargar los planes. Comprueba tu conexión e inténtalo de nuevo.', retry: 'Actualizar',
  },
  'pt-br': {
    current: 'Plano atual', free: 'Grátis, sem prazo e sem cartão.',
    trial: 'Teste grátis até {date}. Depois disso a cobrança começa.', trialOff: 'Teste grátis até {date}. A renovação está desativada.',
    renews: 'Próxima cobrança em {date}.', ends: 'A renovação está desativada. O plano continua ativo até {date}.',
    grace: 'O pagamento não foi concluído. Confira a forma de pagamento: o plano continua ativo até {date}.', active: 'O plano está ativo.',
    monthly: 'cobrança mensal', yearly: 'cobrança anual',
    appStore: 'Esta assinatura é gerenciada na App Store. Altere ou cancele nos ajustes do seu Apple ID no iPhone.',
    playStore: 'Esta assinatura é gerenciada no Google Play. Altere ou cancele nas assinaturas do Google Play.',
    promo: 'Nossa equipe liberou este acesso para você. Não é preciso pagar.',
    manage: 'Gerenciar assinatura', opening: 'Abrindo',
    usage: 'Uso', channels: 'Canais', queue: 'Vídeos na fila', of: '{used} de {limit}', unlimited: 'Sem limite',
    over: 'Os limites ainda não estão ativos. Todos os canais conectados e os vídeos agendados continuam funcionando.',
    full: 'Não há mais espaço neste plano. Os canais conectados e os vídeos agendados continuam funcionando.',
    all: 'Todos os planos', period: 'Período de cobrança', month: 'Mensal', year: 'Anual', perMonth: 'por mês', perYear: 'por ano',
    save: 'Economize {percent}', freeDays: '{days} grátis', tryFree: 'Testar {days} grátis', pick: 'Escolher {plan}',
    then: 'Depois, {price} por ano. Cancele quando quiser.', yours: 'Seu plano',
    batch: 'Vídeos por envio', stats: 'Estatísticas', members: 'Pessoas',
    xPosts: 'Posts no X por mês', notIncluded: 'Não incluído', xNote: 'No X, um post com link conta como 5 posts.',
    soon: 'O pagamento pelo site será liberado em breve.', stripe: 'O pagamento é feito em uma página segura da Stripe.',
    success: 'Tudo certo. Seu plano será atualizado em um minuto.', successDone: 'Tudo certo. O plano {plan} está ativo.', cancelled: 'Pagamento cancelado. Nada foi cobrado.',
    busy: 'Muitas tentativas. Tente novamente em alguns minutos.', failed: 'Não foi possível abrir a página de pagamento. Tente de novo daqui a pouco.',
    inStore: 'Você já tem uma assinatura de uma loja de aplicativos. Altere nos ajustes da loja.',
    already: 'Você já tem um plano. Altere no gerenciamento da assinatura.',
    loadError: 'Não foi possível carregar os planos. Confira a conexão e tente novamente.', retry: 'Atualizar',
  },
  de: {
    current: 'Aktueller Tarif', free: 'Kostenlos, ohne Laufzeit und ohne Karte.',
    trial: 'Kostenlose Testphase bis {date}. Danach beginnt die Abrechnung.', trialOff: 'Kostenlose Testphase bis {date}. Die Verlängerung ist ausgeschaltet.',
    renews: 'Nächste Zahlung am {date}.', ends: 'Die Verlängerung ist ausgeschaltet. Der Tarif läuft bis {date}.',
    grace: 'Die Zahlung ist fehlgeschlagen. Prüfe deine Zahlungsmethode: Der Tarif läuft bis {date}.', active: 'Der Tarif ist aktiv.',
    monthly: 'monatliche Zahlung', yearly: 'jährliche Zahlung',
    appStore: 'Dieses Abo wird im App Store verwaltet. Ändere oder kündige es in den Apple-ID-Einstellungen auf dem iPhone.',
    playStore: 'Dieses Abo wird bei Google Play verwaltet. Ändere oder kündige es in den Google Play Abos.',
    promo: 'Unser Team hat diesen Zugang für dich freigeschaltet. Eine Zahlung ist nicht nötig.',
    manage: 'Abo verwalten', opening: 'Wird geöffnet',
    usage: 'Nutzung', channels: 'Kanäle', queue: 'Videos in der Warteschlange', of: '{used} von {limit}', unlimited: 'Ohne Limit',
    over: 'Die Limits sind noch nicht aktiv. Alle verbundenen Kanäle und geplanten Videos laufen weiter.',
    full: 'In diesem Tarif ist kein Platz mehr frei. Verbundene Kanäle und geplante Videos laufen weiter.',
    all: 'Alle Tarife', period: 'Zahlungszeitraum', month: 'Monatlich', year: 'Jährlich', perMonth: 'pro Monat', perYear: 'pro Jahr',
    save: '{percent} sparen', freeDays: '{days} kostenlos', tryFree: '{days} kostenlos testen', pick: '{plan} wählen',
    then: 'Danach {price} pro Jahr. Jederzeit kündbar.', yours: 'Dein Tarif',
    batch: 'Videos pro Upload', stats: 'Statistiken', members: 'Personen',
    xPosts: 'X-Beiträge pro Monat', notIncluded: 'Nicht enthalten', xNote: 'Auf X zählt ein Beitrag mit Link als 5 Beiträge.',
    soon: 'Die Zahlung auf der Website ist bald verfügbar.', stripe: 'Die Zahlung läuft über eine sichere Seite von Stripe.',
    success: 'Fertig. Dein Tarif wird innerhalb einer Minute aktualisiert.', successDone: 'Fertig. Der Tarif {plan} ist aktiv.', cancelled: 'Zahlung abgebrochen. Es wurde nichts abgebucht.',
    busy: 'Zu viele Versuche. Versuche es in ein paar Minuten erneut.', failed: 'Die Zahlungsseite konnte nicht geöffnet werden. Versuche es etwas später erneut.',
    inStore: 'Du hast bereits ein Abo aus einem App-Store. Ändere es in den Einstellungen des Stores.',
    already: 'Du hast bereits einen Tarif. Ändere ihn in der Abo-Verwaltung.',
    loadError: 'Die Tarife konnten nicht geladen werden. Prüfe die Verbindung und versuche es erneut.', retry: 'Aktualisieren',
  },
  fr: {
    current: 'Forfait actuel', free: 'Gratuit, sans date de fin et sans carte.',
    trial: 'Essai gratuit jusqu’au {date}. La facturation commencera ensuite.', trialOff: 'Essai gratuit jusqu’au {date}. Le renouvellement est désactivé.',
    renews: 'Prochain paiement le {date}.', ends: 'Le renouvellement est désactivé. Le forfait reste actif jusqu’au {date}.',
    grace: 'Le paiement n’a pas abouti. Vérifiez votre moyen de paiement : le forfait reste actif jusqu’au {date}.', active: 'Le forfait est actif.',
    monthly: 'paiement mensuel', yearly: 'paiement annuel',
    appStore: 'Cet abonnement est géré dans l’App Store. Modifiez-le ou résiliez-le dans les réglages de votre identifiant Apple sur iPhone.',
    playStore: 'Cet abonnement est géré dans Google Play. Modifiez-le ou résiliez-le dans les abonnements Google Play.',
    promo: 'Notre équipe vous a ouvert cet accès. Aucun paiement n’est nécessaire.',
    manage: 'Gérer l’abonnement', opening: 'Ouverture',
    usage: 'Utilisation', channels: 'Chaînes', queue: 'Vidéos en file d’attente', of: '{used} sur {limit}', unlimited: 'Sans limite',
    over: 'Les limites ne sont pas encore activées. Toutes les chaînes associées et les vidéos planifiées continuent de fonctionner.',
    full: 'Ce forfait n’a plus de place disponible. Les chaînes associées et les vidéos planifiées continuent de fonctionner.',
    all: 'Tous les forfaits', period: 'Période de paiement', month: 'Mensuel', year: 'Annuel', perMonth: 'par mois', perYear: 'par an',
    save: 'Économisez {percent}', freeDays: '{days} gratuits', tryFree: 'Essayer {days} gratuitement', pick: 'Choisir {plan}',
    then: 'Ensuite, {price} par an. Résiliable à tout moment.', yours: 'Votre forfait',
    batch: 'Vidéos par envoi', stats: 'Statistiques', members: 'Personnes',
    xPosts: 'Publications sur X par mois', notIncluded: 'Non inclus', xNote: 'Sur X, une publication avec un lien compte pour 5.',
    soon: 'Le paiement sur le site sera bientôt disponible.', stripe: 'Le paiement s’effectue sur une page sécurisée de Stripe.',
    success: 'C’est fait. Votre forfait sera mis à jour d’ici une minute.', successDone: 'C’est fait. Le forfait {plan} est actif.', cancelled: 'Paiement annulé. Rien n’a été débité.',
    busy: 'Trop de tentatives. Réessayez dans quelques minutes.', failed: 'Impossible d’ouvrir la page de paiement. Réessayez un peu plus tard.',
    inStore: 'Vous avez déjà un abonnement pris dans une boutique d’applications. Modifiez-le dans les réglages de la boutique.',
    already: 'Vous avez déjà un forfait. Modifiez-le dans la gestion de l’abonnement.',
    loadError: 'Impossible de charger les forfaits. Vérifiez votre connexion et réessayez.', retry: 'Actualiser',
  },
} satisfies Record<StudioLanguage, Record<string, string>>;

const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');

function Meter({ label, used, limit, text }: { label: string; used: number; limit: number | null; text: string }) {
  const share = limit ? Math.min(100, Math.round(used / limit * 100)) : 0;
  return <div className="min-w-0">
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="font-semibold">{label}</span>
      <span className="tabular-nums text-[#40506b]">{text}</span>
    </div>
    {limit !== null && <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} aria-valuetext={text} className="mt-2 h-2 overflow-hidden rounded-full bg-[#e8edf6]">
      <div className="h-full rounded-full bg-[#2854ec]" style={{ width: share + '%' }} />
    </div>}
  </div>;
}

export function PlansPanel({ lang, status }: { lang: StudioLanguage; status?: string | null }) {
  const c = copy[lang];
  const locale = marketLang(lang);
  const [billing, setBilling] = useState<StudioBilling | null>(null);
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState<Period>('year');
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  // The address loses ?status right away, the message stays until the person leaves the view.
  const [returned] = useState(status === 'success' || status === 'cancelled' ? status : null);
  const busyRef = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await studioRequest<StudioBilling>('/billing', { signal });
      if (signal?.aborted) return null;
      setBilling(result); setFailed(false);
      return result;
    } catch {
      if (!signal?.aborted) setFailed(true);
      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    let tries = 0;
    const run = async () => {
      const result = await load(controller.signal);
      // Stripe confirms a purchase through a webhook, which can land a few seconds after the redirect.
      if (returned === 'success' && result?.plan === 'FREE' && ++tries < 8 && !controller.signal.aborted) timer = window.setTimeout(run, 3000);
    };
    void run();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [load, returned]);

  useEffect(() => {
    if (!returned) return;
    const next = new URL(window.location.href);
    next.searchParams.delete('status');
    window.history.replaceState(window.history.state, '', next.pathname + next.search);
  }, [returned]);

  useEffect(() => {
    // A tab restored from the back-forward cache after Stripe must not stay locked.
    const reset = () => { busyRef.current = false; setBusy(null); };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  async function open(key: string, path: '/billing/checkout' | '/billing/portal', body: Record<string, string> = {}) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(key);
    setActionError('');
    try {
      const { url } = await studioRequest<{ url: string }>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!url.startsWith('https://')) throw new StudioError('unavailable', 'Unexpected payment address');
      window.location.assign(url);
    } catch (reason) {
      busyRef.current = false;
      setBusy(null);
      const code = reason instanceof StudioError ? reason.code : '';
      setActionError(code === 'rate_limited' ? c.busy : code === 'subscribed_in_store' ? c.inStore : code === 'already_subscribed' ? c.already : c.failed);
    }
  }

  const banner = returned === 'cancelled'
    ? <p role="status" className="rounded-xl bg-white p-4 text-sm font-semibold text-[#40506b]">{c.cancelled}</p>
    : returned === 'success'
      ? <p role="status" className="rounded-xl bg-[#e5f4ed] p-4 text-sm font-semibold text-emerald-900">{billing && billing.plan !== 'FREE' ? fill(c.successDone, { plan: planName[billing.plan] }) : c.success}</p>
      : null;

  if (!billing) return <div className="mt-6 space-y-5">
    {banner}
    {failed
      ? <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 text-sm text-rose-800">{c.loadError}<button type="button" onClick={() => void load()} className={cn('min-h-10 font-semibold underline', focus)}>{c.retry}</button></div>
      : <div aria-busy="true" className="space-y-3"><div className="h-40 rounded-xl bg-white" /><div className="h-72 rounded-xl bg-white" /></div>}
  </div>;

  const money = (cents: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: billing.currency ?? 'USD', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
  const amount = (value: number, unit: 'day' | 'year') => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value);
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const date = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(value));
  const sub = billing.subscription;
  const onStripe = sub?.source === 'STRIPE';
  const until = sub?.periodEnd ? { date: date(sub.periodEnd) } : null;
  const statusLine = !sub ? c.free
    : !until ? c.active
    : sub.status === 'grace' ? fill(c.grace, until)
    : sub.status === 'trialing' ? fill(sub.willRenew ? c.trial : c.trialOff, sub.trialEnd ? { date: date(sub.trialEnd) } : until)
    : fill(sub.willRenew ? c.renews : c.ends, until);
  const sourceNote = sub?.source === 'APP_STORE' ? c.appStore : sub?.source === 'PLAY_STORE' ? c.playStore : sub?.source === 'PROMO' ? c.promo : '';
  const usageText = (used: number, limit: number | null) => limit === null ? count(used) + ' · ' + c.unlimited : fill(c.of, { used: count(used), limit: count(limit) });
  const reached = (['channels', 'queue'] as const).some(kind => billing.limits[kind] !== null && billing.usage[kind] >= (billing.limits[kind] ?? 0));
  const above = (['channels', 'queue'] as const).some(kind => billing.limits[kind] !== null && billing.usage[kind] > (billing.limits[kind] ?? 0));
  const usageNote = billing.enforced ? (reached ? c.full : '') : (above ? c.over : '');
  const trialDays = amount(billing.trialDays, 'day');
  const canBuy = !sub && billing.webCheckout;
  const manageButton = (key: string, className: string) => <button type="button" disabled={busy !== null} onClick={() => void open(key, '/billing/portal')} className={cn('inline-flex min-h-11 items-center justify-center rounded-lg border border-[#cfd8ea] bg-white px-4 text-sm font-semibold text-[#214bbb] hover:bg-[#edf2ff] disabled:opacity-60', className, focus)}>{busy === key ? c.opening + '…' : c.manage}</button>;

  const features = (plan: PlanCard): { label: string; value: string; included?: boolean }[] => {
    // X is paid per post, so Free has none and the paid plans have a monthly number of posts.
    const xPosts = plan.limits.xUnitsPerMonth ?? 0;
    return [
      { label: c.channels, value: count(plan.limits.channels) },
      { label: c.queue, value: plan.limits.queue === null ? c.unlimited : count(plan.limits.queue) },
      { label: c.batch, value: count(plan.limits.batch) },
      { label: c.stats, value: plan.limits.statsDays >= 365 ? amount(Math.round(plan.limits.statsDays / 365), 'year') : amount(plan.limits.statsDays, 'day') },
      { label: c.members, value: count(plan.limits.members) },
      { label: c.xPosts, value: xPosts > 0 ? count(xPosts) : c.notIncluded, included: xPosts > 0 },
    ];
  };

  return <div className="mt-6 space-y-5">
    {banner}
    {actionError && <p role="alert" className="rounded-xl bg-[#fff2e7] p-4 text-sm text-[#743e17]">{actionError}</p>}

    <section aria-labelledby="studio-plan-current" className="rounded-xl bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="studio-plan-current" className="text-sm font-semibold text-[#526078]">{c.current}</h2>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{planName[billing.plan]}{sub?.interval && <span className="ml-2 text-sm font-medium tracking-normal text-[#526078]">{sub.interval === 'year' ? c.yearly : c.monthly}</span>}</p>
          <p className="mt-2 max-w-prose text-sm text-[#40506b]">{statusLine}</p>
          {sourceNote && <p className="mt-2 max-w-prose text-sm text-[#40506b]">{sourceNote}</p>}
        </div>
        {onStripe && manageButton('portal', 'w-full sm:w-auto')}
      </div>
      <h3 className="mt-5 border-t border-[#e7ebf3] pt-5 text-sm font-semibold text-[#526078]">{c.usage}</h3>
      <div className="mt-3 grid gap-5 sm:grid-cols-2">
        <Meter label={c.channels} used={billing.usage.channels} limit={billing.limits.channels} text={usageText(billing.usage.channels, billing.limits.channels)} />
        <Meter label={c.queue} used={billing.usage.queue} limit={billing.limits.queue} text={usageText(billing.usage.queue, billing.limits.queue)} />
      </div>
      {usageNote && <p className="mt-4 text-sm text-[#526078]">{usageNote}</p>}
    </section>

    <section aria-labelledby="studio-plan-all">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="studio-plan-all" className="text-xl font-semibold tracking-tight">{c.all}</h2>
        <div role="group" aria-label={c.period} className="inline-flex rounded-lg bg-white p-1">
          {(['month', 'year'] as const).map(item => <button key={item} type="button" aria-pressed={period === item} onClick={() => setPeriod(item)} className={cn('min-h-9 rounded-md px-4 text-sm font-semibold', period === item ? 'bg-[#e8eeff] text-[#2048c6]' : 'text-slate-600 hover:bg-[#edf2ff]', focus)}>{c[item]}</button>)}
        </div>
      </div>
      <ul className="mt-4 grid gap-4 lg:grid-cols-3">
        {billing.plans.map(plan => {
          const name = planName[plan.plan];
          const isCurrent = plan.plan === billing.plan;
          const cents = plan.prices ? plan.prices[period].cents : 0;
          const saving = plan.prices ? 1 - plan.prices.year.cents / (plan.prices.month.cents * 12) : 0;
          const trial = Boolean(plan.prices) && period === 'year' && canBuy && billing.trialAvailable;
          const key = plan.plan + ':' + period;
          return <li key={plan.plan} className={cn('flex flex-col rounded-xl bg-white p-5', isCurrent && 'ring-2 ring-[#2854ec]')}>
            <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold">{name}</h3>
              {isCurrent ? <span className="rounded-md bg-[#e5ecff] px-2 py-1 text-xs font-semibold text-[#214bbb]">{c.yours}</span>
                : trial && <span className="rounded-md bg-[#e5f4ed] px-2 py-1 text-xs font-semibold text-emerald-900">{fill(c.freeDays, { days: trialDays })}</span>}
            </div>
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-semibold tracking-tight tabular-nums">{money(cents)}</span>
              {plan.prices && <span className="text-sm text-[#526078]">{period === 'year' ? c.perYear : c.perMonth}</span>}
            </p>
            <p className="mt-1 min-h-5 text-sm text-[#40506b]">
              {plan.prices && period === 'year' && <>{money(Math.round(plan.prices.year.cents / 12))} {c.perMonth}{saving >= 0.01 && <> · <span className="font-semibold text-emerald-800">{fill(c.save, { percent: new Intl.NumberFormat(locale, { style: 'percent' }).format(saving) })}</span></>}</>}
            </p>
            <dl className="mt-4 space-y-2 border-t border-[#e7ebf3] pt-4 text-sm">
              {features(plan).map(({ label, value, included = true }) => <div key={label} className="flex items-baseline gap-2">
                {included ? <Check size={15} aria-hidden className="shrink-0 translate-y-0.5 text-[#2854ec]" />
                  : <Minus size={15} aria-hidden className="shrink-0 translate-y-0.5 text-[#8a96ab]" />}
                <dt className="min-w-0 flex-1 text-[#40506b]">{label}</dt>
                <dd className={cn('tabular-nums', included ? 'font-semibold' : 'font-medium text-[#526078]')}>{value}</dd>
              </div>)}
            </dl>
            {plan.prices && <div className="mt-auto pt-5">
              {canBuy && <>
                <button type="button" disabled={busy !== null} onClick={() => void open(key, '/billing/checkout', { plan: plan.plan.toLowerCase(), period })} className={cn('inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#2854ec] px-4 text-center text-sm font-semibold text-white transition-colors hover:bg-[#2048cf] disabled:opacity-60', focus)}>
                  {busy === key ? c.opening + '…' : trial ? fill(c.tryFree, { days: trialDays }) : fill(c.pick, { plan: name })}
                </button>
                {trial && <p className="mt-2 text-xs text-[#526078]">{fill(c.then, { price: money(cents) })}</p>}
              </>}
              {onStripe && !isCurrent && manageButton('portal:' + plan.plan, 'w-full')}
            </div>}
          </li>;
        })}
      </ul>
      <p className="mt-4 text-sm text-[#526078]">{c.xNote}</p>
      {!sub && <p className="mt-2 text-sm text-[#526078]">{billing.webCheckout ? c.stripe : c.soon}</p>}
    </section>
  </div>;
}
