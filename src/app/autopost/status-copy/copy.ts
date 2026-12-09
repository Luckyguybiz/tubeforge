import type { StudioLanguage } from '../market-locales';

export interface StatusCopy {
  statusTitle: string;
  statusMeta: string;
  statusLead: string;
  allOk: string;
  someIssues: string;
  /** "{time}" is replaced with the check time in UTC. */
  checked: string;
  networks: string;
  components: { site: string; queue: string };
  states: { operational: string; delayed: string; down: string };
  /** "{name}" is replaced with the network name. */
  details: { queueDelayed: string; networkDelayed: string; networkDown: string };
  where: { web: string; app: string };
  notices: string;
  tiktokWeb: string;
  /** TikTok is closed in the phone app too: the audit is still running. */
  tiktokPending: string;
  /** "{name}" is replaced with the network name; shown on a guide while the network is closed to the public. */
  closedGuide: string;
  /** "{names}" is replaced with the list of networks that wait for approval. */
  reviewWaiting: string;
  changelogTitle: string;
  changelogMeta: string;
  changelogLead: string;
  links: { status: string; changelog: string };
}

export const statusCopy: Record<StudioLanguage, StatusCopy> = {
  en: {
    statusTitle: 'Service status',
    statusMeta: 'Live status of Auto Post Scheduler: the web studio, the publishing queue and every network we publish to.',
    statusLead: 'This page checks the studio, the publishing queue and the API of each network. The result is at most a minute old.',
    allOk: 'All systems operational',
    someIssues: 'Some systems have problems',
    checked: 'Checked at {time} UTC',
    networks: 'Networks',
    components: { site: 'Website and web studio', queue: 'Publishing queue' },
    states: { operational: 'Operational', delayed: 'Delayed', down: 'Not responding' },
    details: {
      queueDelayed: 'Some scheduled posts are running late. They go out as soon as the queue catches up.',
      networkDelayed: 'Posts to {name} are running late.',
      networkDown: 'The {name} API does not respond to us right now. Posts to {name} may be late.',
    },
    where: { web: 'Web studio', app: 'Phone app' },
    notices: 'Notices',
    tiktokWeb: 'TikTok sign-in on the website opens once TikTok approves our web access. You can connect TikTok in the phone app now.',
    tiktokPending: 'TikTok is still reviewing our app. It opens in the phone app and on the website as soon as the approval arrives.',
    closedGuide: '{name} is not open to everyone yet: we are waiting for the platform to approve our access. This guide applies once it opens.',
    reviewWaiting: 'Waiting for approval from the network itself: {names}.',
    changelogTitle: "What's new",
    changelogMeta: 'New features and fixes in Auto Post Scheduler, newest first.',
    changelogLead: 'New features and fixes, newest first.',
    links: { status: 'Status', changelog: "What's new" },
  },
  ru: {
    statusTitle: 'Статус сервиса',
    statusMeta: 'Текущее состояние Автопостинга видео: веб-студия, очередь публикаций и каждая соцсеть, куда мы публикуем.',
    statusLead: 'Страница проверяет студию, очередь публикаций и API каждой соцсети. Данные не старше минуты.',
    allOk: 'Всё работает',
    someIssues: 'Есть проблемы',
    checked: 'Проверено в {time} UTC',
    networks: 'Соцсети',
    components: { site: 'Сайт и веб-студия', queue: 'Очередь публикаций' },
    states: { operational: 'Работает', delayed: 'Задержки', down: 'Не отвечает' },
    details: {
      queueDelayed: 'Часть запланированных публикаций опаздывает. Они выйдут, как только очередь догонит расписание.',
      networkDelayed: 'Публикации в {name} опаздывают.',
      networkDown: 'API {name} сейчас не отвечает. Публикации в {name} могут выйти с опозданием.',
    },
    where: { web: 'Веб-студия', app: 'Приложение' },
    notices: 'Объявления',
    tiktokWeb: 'Вход в TikTok на сайте откроется, когда TikTok одобрит веб-доступ. В приложении TikTok подключается уже сейчас.',
    tiktokPending: 'TikTok ещё проверяет наше приложение. Откроем TikTok в приложении и на сайте, как только придёт одобрение.',
    closedGuide: 'Сеть {name} пока открыта не всем: ждём, когда площадка одобрит наш доступ. Инструкция пригодится, когда сеть откроется.',
    reviewWaiting: 'Ждут одобрения самой соцсети: {names}.',
    changelogTitle: 'Что нового',
    changelogMeta: 'Новые функции и исправления Автопостинга видео, сначала свежие.',
    changelogLead: 'Новые функции и исправления, сначала свежие.',
    links: { status: 'Статус', changelog: 'Что нового' },
  },
  es: {
    statusTitle: 'Estado del servicio',
    statusMeta: 'Estado en vivo de Auto Post Scheduler: el estudio web, la cola de publicación y cada red en la que publicamos.',
    statusLead: 'Esta página revisa el estudio, la cola de publicación y la API de cada red. Los datos tienen como máximo un minuto.',
    allOk: 'Todos los sistemas funcionan',
    someIssues: 'Algunos sistemas tienen problemas',
    checked: 'Revisado a las {time} UTC',
    networks: 'Redes',
    components: { site: 'Sitio web y estudio web', queue: 'Cola de publicación' },
    states: { operational: 'Funciona', delayed: 'Con retrasos', down: 'No responde' },
    details: {
      queueDelayed: 'Algunas publicaciones programadas van con retraso. Saldrán en cuanto la cola se ponga al día.',
      networkDelayed: 'Las publicaciones en {name} van con retraso.',
      networkDown: 'La API de {name} no nos responde ahora. Las publicaciones en {name} pueden retrasarse.',
    },
    where: { web: 'Estudio web', app: 'App móvil' },
    notices: 'Avisos',
    tiktokWeb: 'El inicio de sesión de TikTok en el sitio se abrirá cuando TikTok apruebe nuestro acceso web. Ya puedes conectar TikTok en la app móvil.',
    tiktokPending: 'TikTok todavía está revisando nuestra app. Se abrirá en la app móvil y en el sitio en cuanto llegue la aprobación.',
    closedGuide: '{name} todavía no está abierto para todos: esperamos a que la plataforma apruebe nuestro acceso. Esta guía servirá cuando se abra.',
    reviewWaiting: 'Esperan la aprobación de la propia red: {names}.',
    changelogTitle: 'Novedades',
    changelogMeta: 'Nuevas funciones y correcciones de Auto Post Scheduler, primero las más recientes.',
    changelogLead: 'Nuevas funciones y correcciones, primero las más recientes.',
    links: { status: 'Estado', changelog: 'Novedades' },
  },
  'pt-br': {
    statusTitle: 'Status do serviço',
    statusMeta: 'Status ao vivo do Auto Post Scheduler: o estúdio web, a fila de publicação e cada rede em que publicamos.',
    statusLead: 'Esta página verifica o estúdio, a fila de publicação e a API de cada rede. Os dados têm no máximo um minuto.',
    allOk: 'Todos os sistemas funcionando',
    someIssues: 'Alguns sistemas estão com problemas',
    checked: 'Verificado às {time} UTC',
    networks: 'Redes',
    components: { site: 'Site e estúdio web', queue: 'Fila de publicação' },
    states: { operational: 'Funcionando', delayed: 'Com atraso', down: 'Sem resposta' },
    details: {
      queueDelayed: 'Algumas publicações agendadas estão atrasadas. Elas saem assim que a fila se atualizar.',
      networkDelayed: 'As publicações no {name} estão atrasadas.',
      networkDown: 'A API do {name} não está respondendo agora. As publicações no {name} podem atrasar.',
    },
    where: { web: 'Estúdio web', app: 'App no celular' },
    notices: 'Avisos',
    tiktokWeb: 'O login do TikTok no site abre quando o TikTok aprovar nosso acesso web. Você já pode conectar o TikTok no app do celular.',
    tiktokPending: 'O TikTok ainda está analisando nosso app. Ele abre no app do celular e no site assim que a aprovação chegar.',
    closedGuide: '{name} ainda não está aberto para todos: aguardamos a plataforma aprovar nosso acesso. Este guia vale assim que abrir.',
    reviewWaiting: 'Aguardando a aprovação da própria rede: {names}.',
    changelogTitle: 'Novidades',
    changelogMeta: 'Novos recursos e correções do Auto Post Scheduler, os mais recentes primeiro.',
    changelogLead: 'Novos recursos e correções, os mais recentes primeiro.',
    links: { status: 'Status', changelog: 'Novidades' },
  },
  de: {
    statusTitle: 'Dienststatus',
    statusMeta: 'Live-Status von Auto Post Scheduler: Web-Studio, Warteschlange für Beiträge und jedes Netzwerk, in dem wir veröffentlichen.',
    statusLead: 'Diese Seite prüft das Studio, die Warteschlange und die API jedes Netzwerks. Die Daten sind höchstens eine Minute alt.',
    allOk: 'Alle Systeme laufen',
    someIssues: 'Einige Systeme haben Probleme',
    checked: 'Geprüft um {time} UTC',
    networks: 'Netzwerke',
    components: { site: 'Website und Web-Studio', queue: 'Warteschlange für Beiträge' },
    states: { operational: 'In Betrieb', delayed: 'Verzögert', down: 'Antwortet nicht' },
    details: {
      queueDelayed: 'Einige geplante Beiträge sind verspätet. Sie erscheinen, sobald die Warteschlange aufgeholt hat.',
      networkDelayed: 'Beiträge auf {name} sind verspätet.',
      networkDown: 'Die API von {name} antwortet uns gerade nicht. Beiträge auf {name} können sich verspäten.',
    },
    where: { web: 'Web-Studio', app: 'Handy-App' },
    notices: 'Hinweise',
    tiktokWeb: 'Die TikTok-Anmeldung auf der Website öffnet, sobald TikTok unseren Webzugang freigibt. In der Handy-App kannst du TikTok schon jetzt verbinden.',
    tiktokPending: 'TikTok prüft unsere App noch. Sobald die Freigabe da ist, öffnen wir TikTok in der Handy-App und auf der Website.',
    closedGuide: '{name} ist noch nicht für alle offen: Wir warten auf die Freigabe der Plattform. Diese Anleitung gilt, sobald es so weit ist.',
    reviewWaiting: 'Warten auf die Freigabe durch das Netzwerk selbst: {names}.',
    changelogTitle: 'Neuigkeiten',
    changelogMeta: 'Neue Funktionen und Korrekturen in Auto Post Scheduler, die neuesten zuerst.',
    changelogLead: 'Neue Funktionen und Korrekturen, die neuesten zuerst.',
    links: { status: 'Status', changelog: 'Neuigkeiten' },
  },
  fr: {
    statusTitle: 'État du service',
    statusMeta: "État en direct d'Auto Post Scheduler : le studio web, la file de publication et chaque réseau où nous publions.",
    statusLead: "Cette page vérifie le studio, la file de publication et l'API de chaque réseau. Les données datent d'une minute au plus.",
    allOk: 'Tous les systèmes fonctionnent',
    someIssues: 'Certains systèmes rencontrent des problèmes',
    checked: 'Vérifié à {time} UTC',
    networks: 'Réseaux',
    components: { site: 'Site et studio web', queue: 'File de publication' },
    states: { operational: 'Opérationnel', delayed: 'Retards', down: 'Ne répond pas' },
    details: {
      queueDelayed: 'Certaines publications programmées sont en retard. Elles partiront dès que la file aura rattrapé son retard.',
      networkDelayed: 'Les publications sur {name} sont en retard.',
      networkDown: "L'API de {name} ne nous répond pas pour le moment. Les publications sur {name} peuvent être en retard.",
    },
    where: { web: 'Studio web', app: 'Appli mobile' },
    notices: 'Annonces',
    tiktokWeb: "La connexion TikTok sur le site ouvrira quand TikTok aura approuvé notre accès web. Vous pouvez déjà connecter TikTok dans l'appli mobile.",
    tiktokPending: "TikTok examine encore notre appli. La connexion ouvrira dans l'appli mobile et sur le site dès que l'approbation arrivera.",
    closedGuide: "{name} n'est pas encore ouvert à tous : nous attendons que la plateforme approuve notre accès. Ce guide servira dès l'ouverture.",
    reviewWaiting: "En attente de l'approbation du réseau lui-même : {names}.",
    changelogTitle: 'Nouveautés',
    changelogMeta: "Nouvelles fonctions et corrections d'Auto Post Scheduler, les plus récentes d'abord.",
    changelogLead: 'Nouvelles fonctions et corrections, les plus récentes d’abord.',
    links: { status: 'État', changelog: 'Nouveautés' },
  },
};
