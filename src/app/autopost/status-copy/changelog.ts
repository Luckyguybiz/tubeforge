import type { StudioLanguage } from '../market-locales';

export interface ChangelogEntry {
  /** Release day, YYYY-MM-DD. */
  date: string;
  items: Record<StudioLanguage, string[]>;
}

/**
 * Public release notes, newest first. Only what every visitor can use today goes here: a network still closed by its flag
 * or waiting for the network's own review is not announced until it opens.
 */
export const changelog: ChangelogEntry[] = [
  {
    date: '2026-12-09',
    items: {
      en: [
        'Help center with a step-by-step guide for connecting each network in the studio.',
        'Bluesky and LinkedIn in the web studio.',
        'Disconnecting a channel asks for confirmation on the page. A channel whose access ended shows Reconnect required.',
      ],
      ru: [
        'Справка с пошаговой инструкцией подключения каждой соцсети в студии.',
        'Bluesky и LinkedIn в веб-студии.',
        'Отключение канала подтверждается на самой странице. Канал, у которого закончился доступ, показывает, что его нужно переподключить.',
      ],
      es: [
        'Centro de ayuda con una guía paso a paso para conectar cada red en el estudio.',
        'Bluesky y LinkedIn en el estudio web.',
        'Desconectar un canal pide confirmación en la propia página. Un canal cuyo acceso terminó muestra que hay que volver a conectarlo.',
      ],
      'pt-br': [
        'Central de ajuda com um guia passo a passo para conectar cada rede no estúdio.',
        'Bluesky e LinkedIn no estúdio web.',
        'Desconectar um canal pede confirmação na própria página. Um canal cujo acesso terminou mostra que é preciso reconectar.',
      ],
      de: [
        'Hilfe-Center mit einer Schritt-für-Schritt-Anleitung zum Verbinden jedes Netzwerks im Studio.',
        'Bluesky und LinkedIn im Web-Studio.',
        'Das Trennen eines Kanals wird direkt auf der Seite bestätigt. Ein Kanal mit abgelaufenem Zugang zeigt, dass er neu verbunden werden muss.',
      ],
      fr: [
        "Centre d'aide avec un guide pas à pas pour connecter chaque réseau dans le studio.",
        'Bluesky et LinkedIn dans le studio web.',
        "La déconnexion d'une chaîne se confirme sur la page même. Une chaîne dont l'accès a expiré indique qu'il faut la reconnecter.",
      ],
    },
  },
  {
    date: '2026-12-08',
    items: {
      en: ['The Android app is on Google Play.', 'Disconnect channels right in the web studio.'],
      ru: ['Приложение для Android в Google Play.', 'Отключение каналов прямо в веб-студии.'],
      es: ['La app de Android está en Google Play.', 'Desconecta canales directamente en el estudio web.'],
      'pt-br': ['O app para Android está no Google Play.', 'Desconecte canais direto no estúdio web.'],
      de: ['Die Android-App ist bei Google Play.', 'Kanäle direkt im Web-Studio trennen.'],
      fr: ["L'appli Android est sur Google Play.", 'Déconnectez vos chaînes directement dans le studio web.'],
    },
  },
  {
    date: '2026-12-03',
    items: {
      en: ['New website with the live list of networks, plans and prices.', 'Sign in with Apple joins an existing account with the same verified email.'],
      ru: ['Новый сайт с актуальным списком соцсетей, тарифами и ценами.', 'Вход через Apple присоединяется к существующему аккаунту с той же подтверждённой почтой.'],
      es: ['Nuevo sitio web con la lista actual de redes, planes y precios.', 'Iniciar sesión con Apple se une a una cuenta existente con el mismo correo verificado.'],
      'pt-br': ['Novo site com a lista atual de redes, planos e preços.', 'Entrar com a Apple se junta a uma conta existente com o mesmo e-mail verificado.'],
      de: ['Neue Website mit der aktuellen Liste der Netzwerke, Tarife und Preise.', 'Die Anmeldung mit Apple führt zu einem bestehenden Konto mit derselben bestätigten E-Mail.'],
      fr: ['Nouveau site avec la liste actuelle des réseaux, des forfaits et des prix.', "Se connecter avec Apple rejoint un compte existant qui a la même adresse e-mail vérifiée."],
    },
  },
  {
    date: '2026-12-02',
    items: {
      en: [
        'One upload goes to several channels at once, with a separate caption for each network when you need it.',
        'Push notifications in the phone app about your posts.',
        'New in the iPhone app: Mastodon on any server, Misskey, Pixelfed, WordPress, Blogger, Ghost, Viber and LINE.',
      ],
      ru: [
        'Одна загрузка уходит сразу в несколько каналов, при необходимости со своей подписью для каждой соцсети.',
        'Push-уведомления о публикациях в приложении.',
        'Новое в приложении для iPhone: Mastodon на любом сервере, Misskey, Pixelfed, WordPress, Blogger, Ghost, Viber и LINE.',
      ],
      es: [
        'Una sola subida va a varios canales a la vez, con un texto distinto para cada red cuando lo necesites.',
        'Notificaciones push sobre tus publicaciones en la app móvil.',
        'Novedades en la app de iPhone: Mastodon en cualquier servidor, Misskey, Pixelfed, WordPress, Blogger, Ghost, Viber y LINE.',
      ],
      'pt-br': [
        'Um único envio vai para vários canais de uma vez, com uma legenda própria para cada rede quando você precisar.',
        'Notificações push sobre suas publicações no app do celular.',
        'Novidades no app para iPhone: Mastodon em qualquer servidor, Misskey, Pixelfed, WordPress, Blogger, Ghost, Viber e LINE.',
      ],
      de: [
        'Ein Upload geht gleichzeitig an mehrere Kanäle, bei Bedarf mit eigenem Text für jedes Netzwerk.',
        'Push-Benachrichtigungen zu deinen Beiträgen in der Handy-App.',
        'Neu in der iPhone-App: Mastodon auf jedem Server, Misskey, Pixelfed, WordPress, Blogger, Ghost, Viber und LINE.',
      ],
      fr: [
        "Un seul envoi part vers plusieurs chaînes à la fois, avec un texte propre à chaque réseau si besoin.",
        "Notifications push sur vos publications dans l'appli mobile.",
        "Nouveau dans l'appli iPhone : Mastodon sur n'importe quel serveur, Misskey, Pixelfed, WordPress, Blogger, Ghost, Viber et LINE.",
      ],
    },
  },
  {
    date: '2026-12-01',
    items: {
      en: [
        'Plans: Free, Solo and Studio. Pay by card on the web or through the App Store and Google Play.',
        'Telegram channels: posts go out on schedule through our bot.',
        'New in the iPhone app: X on paid plans, Bluesky, Tumblr and Discord.',
      ],
      ru: [
        'Тарифы Free, Solo и Studio. Оплата картой на сайте или через App Store и Google Play.',
        'Каналы Telegram: публикации выходят по расписанию через нашего бота.',
        'Новое в приложении для iPhone: X на платных тарифах, Bluesky, Tumblr и Discord.',
      ],
      es: [
        'Planes Free, Solo y Studio. Paga con tarjeta en la web o a través de App Store y Google Play.',
        'Canales de Telegram: las publicaciones salen a su hora a través de nuestro bot.',
        'Novedades en la app de iPhone: X en los planes de pago, Bluesky, Tumblr y Discord.',
      ],
      'pt-br': [
        'Planos Free, Solo e Studio. Pague com cartão no site ou pela App Store e pelo Google Play.',
        'Canais do Telegram: as publicações saem no horário pelo nosso bot.',
        'Novidades no app para iPhone: X nos planos pagos, Bluesky, Tumblr e Discord.',
      ],
      de: [
        'Tarife Free, Solo und Studio. Bezahlung per Karte im Web oder über App Store und Google Play.',
        'Telegram-Kanäle: Beiträge erscheinen pünktlich über unseren Bot.',
        'Neu in der iPhone-App: X in den bezahlten Tarifen, Bluesky, Tumblr und Discord.',
      ],
      fr: [
        "Forfaits Free, Solo et Studio. Paiement par carte sur le web ou via l'App Store et Google Play.",
        "Chaînes Telegram : les publications partent à l'heure grâce à notre bot.",
        "Nouveau dans l'appli iPhone : X avec les forfaits payants, Bluesky, Tumblr et Discord.",
      ],
    },
  },
  {
    date: '2026-11-19',
    items: {
      en: ['Connect channels and add videos right in the browser. The web studio installs as an app.', 'Demo week: see how publishing works without signing up.', 'Support form on the website.'],
      ru: ['Подключение каналов и добавление видео прямо в браузере. Веб-студия устанавливается как приложение.', 'Демо-неделя: посмотрите, как работают публикации, без регистрации.', 'Форма поддержки на сайте.'],
      es: ['Conecta canales y añade vídeos directamente en el navegador. El estudio web se instala como una app.', 'Semana de demostración: mira cómo funciona la publicación sin registrarte.', 'Formulario de soporte en el sitio web.'],
      'pt-br': ['Conecte canais e adicione vídeos direto no navegador. O estúdio web se instala como um app.', 'Semana de demonstração: veja como a publicação funciona sem se cadastrar.', 'Formulário de suporte no site.'],
      de: ['Kanäle verbinden und Videos direkt im Browser hinzufügen. Das Web-Studio lässt sich als App installieren.', 'Demo-Woche: sieh dir ohne Registrierung an, wie das Veröffentlichen funktioniert.', 'Support-Formular auf der Website.'],
      fr: ['Connectez des chaînes et ajoutez des vidéos directement dans le navigateur. Le studio web s’installe comme une appli.', "Semaine de démonstration : découvrez la publication sans créer de compte.", 'Formulaire d’assistance sur le site.'],
    },
  },
  {
    date: '2026-11-18',
    items: {
      en: ['The iPhone app is in the App Store.', 'Web studio with a calendar of scheduled posts.'],
      ru: ['Приложение для iPhone в App Store.', 'Веб-студия с календарём запланированных публикаций.'],
      es: ['La app de iPhone está en App Store.', 'Estudio web con un calendario de publicaciones programadas.'],
      'pt-br': ['O app para iPhone está na App Store.', 'Estúdio web com um calendário de publicações agendadas.'],
      de: ['Die iPhone-App ist im App Store.', 'Web-Studio mit einem Kalender der geplanten Beiträge.'],
      fr: ["L'appli iPhone est sur l'App Store.", 'Studio web avec un calendrier des publications programmées.'],
    },
  },
  {
    date: '2026-11-15',
    items: {
      en: ['Videos over the YouTube daily upload limit move to the next day instead of failing.'],
      ru: ['Видео сверх дневного лимита загрузок YouTube переносятся на следующий день, а не падают с ошибкой.'],
      es: ['Los vídeos que superan el límite diario de subidas de YouTube pasan al día siguiente en lugar de fallar.'],
      'pt-br': ['Vídeos acima do limite diário de envios do YouTube passam para o dia seguinte em vez de falhar.'],
      de: ['Videos über dem täglichen Upload-Limit von YouTube wandern auf den nächsten Tag, statt fehlzuschlagen.'],
      fr: ['Les vidéos au-delà de la limite quotidienne de YouTube passent au lendemain au lieu d’échouer.'],
    },
  },
];
