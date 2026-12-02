import { instagramDataController } from '@/app/autopost/market-locales';

export const AUTOPOST_SUPPORT_EMAIL = 'support@tubeforge.co';
export const AUTOPOST_PRIVACY_EMAIL = 'privacy@tubeforge.co';

type LegalLink = { label: string; href: string };
type LegalSection = { heading: string; paragraphs: string[]; links?: LegalLink[] };
type LegalText = { title: string; revision: string; sections: LegalSection[] };

const youtubeTerms = 'https://www.youtube.com/t/terms';
const tiktokPrivacy = 'https://www.tiktok.com/legal/privacy-policy';
const tiktokTerms = 'https://www.tiktok.com/legal/terms-of-service';
const googlePrivacy = 'https://policies.google.com/privacy';
const googleUserDataPolicy = 'https://developers.google.com/terms/api-services-user-data-policy#limited-use';
const googlePermissions = 'https://security.google.com/settings/security/permissions';
const contacts = [
  { label: AUTOPOST_PRIVACY_EMAIL, href: `mailto:${AUTOPOST_PRIVACY_EMAIL}` },
  { label: AUTOPOST_SUPPORT_EMAIL, href: `mailto:${AUTOPOST_SUPPORT_EMAIL}` },
];

export const autopostPrivacy = {
  en: {
    title: 'Auto Post Scheduler privacy policy',
    revision: 'Revised 2 December 2026',
    sections: [
      {
        heading: 'Data we use',
        paragraphs: [
          'TubeForge runs Auto Post Scheduler. The app uses your email address to send a sign-in code and manage your account. Your phone keeps a sign-in key in secure storage and saves settings such as language and appearance. The app does not ask for your contacts or location. Demo data stays on the device.',
          "When you sign in with Apple, we receive an identifier specific to our service and an email address if Apple supplies one. If you hide your email, we see a relay address. Our server stores the link to your account and Apple tokens for sign-in and to revoke access when you delete your account.",
          'We use the videos you select, their titles, descriptions, thumbnails and duration, your channel rules and schedule, and upload status and history. Service logs may record request times and results, IP addresses and errors. We use this information to provide the app, troubleshoot it and protect the service.',
        ],
      },
      {
        heading: 'Instagram and TikTok connections',
        paragraphs: [
          instagramDataController.en,
          'When you connect a supported Instagram or TikTok account, we receive its identifier, name, picture, permissions and access tokens. TikTok also supplies available privacy, interaction and duration settings. We send only the file, caption and settings you confirm and check the publication result. Instagram and TikTok access tokens are encrypted on our server. This publishing feature does not request private messages or advertising account access.',
          'Availability depends on the account type and platform review. Disconnecting removes our saved tokens and connection. We also request TikTok revocation. A Meta grant may cover several channels, so remove the app in Facebook application settings to revoke the full grant at Meta.',
        ],
        links: [{ label: 'TikTok Privacy Policy', href: tiktokPrivacy }],
      },
      {
        heading: 'YouTube API Services and Google user data',
        paragraphs: [
          'The app uses YouTube API Services. By connecting your channel, you agree to the YouTube Terms of Service. Google handles data according to the Google Privacy Policy.',
          'When you connect a channel, TubeForge uses Google OAuth to get its ID, name and avatar. The connection also reads the subscriber count when available. TubeForge keeps channel data and authorization tokens on its server and uses the authorization to identify the channel and submit the videos and details you select for upload. Google receives those videos and publication settings. The app shows the upload result.',
          'TubeForge uses Google data for the features described here. We do not sell this data or use it to build advertising profiles. Service providers process data as needed for hosting and email delivery. We may also disclose data when required by law.',
          'Auto Post Scheduler uses and transfers information received from Google APIs in accordance with the Google API Services User Data Policy, including the Limited Use requirements.',
        ],
        links: [
          { label: 'YouTube Terms of Service', href: youtubeTerms },
          { label: 'Google Privacy Policy', href: googlePrivacy },
          { label: 'Google API Services User Data Policy (Limited Use)', href: googleUserDataPolicy },
        ],
      },
      {
        heading: 'Revoking access, retention and deletion',
        paragraphs: [
          'Open your channel in the app and choose Disconnect channel to remove the connection. You can also revoke TubeForge access in your Google Account. TubeForge sends a revocation request to Google when you disconnect.',
          'Use Profile > Delete account to request deletion of your account, or use the web request below. Account deletion removes channel connections, saved videos, rules, the schedule and history from the app. We keep a security audit record of the deletion. Videos already uploaded remain on YouTube, where you can manage them yourself.',
        ],
        links: [
          { label: 'Manage access in your Google Account', href: googlePermissions },
          { label: 'Request account and data deletion', href: '/delete-account' },
        ],
      },
      {
        heading: 'Age, changes and contact',
        paragraphs: [
          'The demo is open at any age without an account. We do not ask your age in the service. Under the terms, online publishing is for people who are at least 13 and not below the minimum age in their country and on the chosen platform. Where a child cannot manage a channel under local or platform rules, an adult publishes using the adult’s own account. Contact us with questions about a child’s account. We update the revision date when this policy changes. You can contact us to ask about your data or request a copy, correction or deletion.',
        ],
        links: contacts,
      },
    ],
  },
  ru: {
    title: 'Политика конфиденциальности «Автопостинга видео»',
    revision: 'Редакция от 2 декабря 2026',
    sections: [
      {
        heading: 'Какие данные мы используем',
        paragraphs: [
          'TubeForge управляет приложением «Автопостинг видео». Почта нужна, чтобы отправить код для входа и вести аккаунт. Телефон хранит ключ входа в защищённом хранилище, а также настройки языка и оформления. Приложение не запрашивает контакты и геопозицию. Данные демо остаются на устройстве.',
          "При входе через Apple мы получаем идентификатор, который Apple выдаёт нашему сервису, и адрес электронной почты, если Apple его передаёт. Если вы скрываете почту, мы видим адрес для переадресации. Сервер хранит связь с вашим аккаунтом и токены Apple для входа и отзыва доступа при удалении аккаунта.",
          'Мы обрабатываем выбранные вами ролики, их названия, описания, обложки и длительность, правила и расписание канала, состояние и историю загрузок. В технических журналах могут храниться время и результат запросов, IP-адреса и ошибки. Эти сведения нужны для работы приложения, исправления сбоев и защиты сервиса.',
        ],
      },
      {
        heading: 'Подключение Instagram и TikTok',
        paragraphs: [
          instagramDataController.ru,
          'При подключении поддерживаемого аккаунта Instagram или TikTok мы получаем его идентификатор, название, изображение, разрешения и токены доступа. TikTok также сообщает доступные настройки видимости, взаимодействий и длительности видео. Мы передаём выбранный файл, подпись и подтверждённые настройки, затем проверяем результат публикации. Токены Instagram и TikTok зашифрованы на сервере. Для публикации мы не запрашиваем доступ к личным сообщениям и рекламным кабинетам.',
          'Доступность зависит от типа аккаунта и проверки платформы. При отключении мы удаляем сохранённые токены и подключение, а также запрашиваем отзыв доступа у TikTok. Разрешение Meta может относиться к нескольким каналам. Для полного отзыва разрешения на стороне Meta удалите приложение в настройках приложений Facebook.',
        ],
        links: [{ label: 'Политика конфиденциальности TikTok', href: tiktokPrivacy }],
      },
      {
        heading: 'YouTube API Services и данные Google',
        paragraphs: [
          'Приложение использует YouTube API Services. Подключая канал, вы принимаете Условия использования YouTube. Google обрабатывает данные по своей Политике конфиденциальности.',
          'При подключении через Google OAuth TubeForge получает идентификатор, название и аватар канала. При подключении также считывается число подписчиков, если оно доступно. TubeForge хранит данные канала и токены на сервере и использует разрешение для определения канала и отправки выбранных вами роликов на загрузку. Google получает ролики и заданные вами параметры публикации. Приложение показывает результат загрузки.',
          'TubeForge использует данные Google для описанных здесь функций. Мы не продаём эти данные и не строим по ним рекламные профили. Поставщики услуг обрабатывают данные для размещения сервиса и доставки писем. Мы также можем передать данные, если этого требует закон.',
          'Автопостинг видео использует и передаёт данные, полученные через API Google, в соответствии с Политикой в отношении пользовательских данных сервисов Google API, включая требования об ограниченном использовании (Limited Use).',
        ],
        links: [
          { label: 'Условия использования YouTube', href: youtubeTerms },
          { label: 'Политика конфиденциальности Google', href: googlePrivacy },
          { label: 'Политика в отношении пользовательских данных сервисов Google API (Limited Use)', href: googleUserDataPolicy },
        ],
      },
      {
        heading: 'Отзыв доступа, хранение и удаление',
        paragraphs: [
          'Откройте канал в приложении и нажмите «Отключить канал», чтобы убрать подключение. Отозвать доступ TubeForge можно и через аккаунт Google. При отключении TubeForge отправляет в Google запрос на отзыв доступа.',
          'Чтобы удалить аккаунт, откройте «Профиль», затем «Удалить аккаунт», или отправьте запрос по ссылке ниже. При удалении аккаунта из приложения удаляются подключения, сохранённые ролики, правила, расписание и история. Запись об удалении сохраняется в журнале безопасности. Уже загруженные ролики остаются на YouTube, где вы можете управлять ими сами.',
        ],
        links: [
          { label: 'Управление доступом в аккаунте Google', href: googlePermissions },
          { label: 'Запросить удаление аккаунта и данных', href: '/delete-account' },
        ],
      },
      {
        heading: 'Возраст, изменения и связь с нами',
        paragraphs: [
          'Демо доступно без регистрации в любом возрасте. Возраст в сервисе мы не спрашиваем. По условиям использования онлайн-публикации доступны с 13 лет и не раньше минимального возраста, установленного в вашей стране и на площадке. Если ребёнок не может управлять каналом по местным правилам и правилам площадки, взрослый публикует из своего аккаунта. По вопросам об аккаунте ребёнка напишите нам. При изменении политики мы обновляем дату редакции. Вы можете обратиться с вопросом о данных или запросить их копию, исправление или удаление.',
        ],
        links: contacts,
      },
    ],
  },
} satisfies Record<'en' | 'ru', LegalText>;

export const autopostTerms = {
  en: {
    title: 'Auto Post Scheduler terms of use',
    revision: 'Revised 24 November 2026',
    sections: [
      {
        heading: 'Using the app',
        paragraphs: [
          'By using Auto Post Scheduler, you agree to these terms with TubeForge. The demo is open at any age. For independent online publishing you must be at least 13 and meet any higher age and account requirements in your region and on the chosen platform. An adult manages publishing for a child from the adult’s own eligible account. You are responsible for keeping access to your account secure.',
          'The app schedules and uploads the videos you add, tracks the result and shows failures. It uses the access you grant for the connected channel. You can pause or disconnect the channel in the app.',
        ],
      },
      {
        heading: 'Your videos and platform rules',
        paragraphs: [
          'Your videos, titles and descriptions remain yours. You let TubeForge store them and send them to the connected platform as needed for publication. You are responsible for the content and for having the necessary rights to the video, music and images.',
          'By connecting a YouTube channel, you accept the YouTube Terms of Service. You agree to follow the platform rules, including its Community Guidelines and copyright rules. YouTube may reject or remove a video or limit a channel.',
          'When you confirm a TikTok post, you authorize us to send the video, caption and selected settings to your connected TikTok account. TikTok’s terms and community rules apply to the post.',
        ],
        links: [
          { label: 'YouTube Terms of Service', href: youtubeTerms },
          { label: 'TikTok Terms of Service', href: tiktokTerms },
        ],
      },
      {
        heading: 'Availability, changes and account closure',
        paragraphs: [
          'TubeForge does not promise views, subscribers or income. An upload may fail or be delayed because of platform limits, service outages, revoked access or file problems. The app shows available information about the failure.',
          'The service is provided as is. To the extent allowed by law, TubeForge is not liable for lost profit, loss of views, platform decisions or interruptions outside its control. Your statutory consumer rights apply.',
          'You can request account deletion at any time. TubeForge may suspend access for unlawful use, violations of these terms or platform rules, or threats to the service or other users. We update the revision date when these terms change.',
        ],
        links: [
          { label: 'Privacy policy', href: '/privacy#autopost' },
          { label: 'Delete your account', href: '/delete-account' },
          { label: 'Contact support', href: '/support' },
        ],
      },
    ],
  },
  ru: {
    title: 'Условия использования «Автопостинга видео»',
    revision: 'Редакция от 24 ноября 2026',
    sections: [
      {
        heading: 'Использование приложения',
        paragraphs: [
          'Пользуясь приложением «Автопостинг видео», вы принимаете эти условия соглашения с TubeForge. Демо доступно в любом возрасте. Для самостоятельных онлайн-публикаций требуется возраст от 13 лет с учётом более высокого минимума в регионе и правил площадки. Если ребёнку такой доступ недоступен, взрослый публикует из своего разрешённого аккаунта. Вы отвечаете за сохранность доступа к аккаунту.',
          'Приложение ставит добавленные вами ролики в расписание, загружает их и показывает результат и сбои. Оно использует разрешение, которое вы выдали при подключении канала. Канал можно поставить на паузу или отключить.',
        ],
      },
      {
        heading: 'Ваши ролики и правила площадок',
        paragraphs: [
          'Ваши ролики, названия и описания остаются вашими. Вы разрешаете TubeForge хранить их и передавать на подключённую площадку для публикации. Вы отвечаете за содержимое и наличие прав на видео, музыку и изображения.',
          'Подключая канал YouTube, вы принимаете Условия использования YouTube. Вы обязуетесь соблюдать правила площадки, в том числе правила сообщества и требования к авторским правам. YouTube может отклонить или удалить ролик или ограничить канал.',
          'Подтверждая публикацию в TikTok, вы разрешаете нам передать видео, подпись и выбранные настройки в подключённый аккаунт TikTok. К публикации применяются условия использования и правила сообщества TikTok.',
        ],
        links: [
          { label: 'Условия использования YouTube', href: youtubeTerms },
          { label: 'Условия использования TikTok', href: tiktokTerms },
        ],
      },
      {
        heading: 'Доступность, изменения и закрытие аккаунта',
        paragraphs: [
          'TubeForge не обещает просмотров, подписчиков или дохода. Загрузка может сорваться или задержаться из-за лимитов площадки, сбоев, отзыва доступа или проблем с файлом. Приложение показывает доступные сведения о сбое.',
          'Сервис предоставляется «как есть». В пределах, допустимых законом, TubeForge не отвечает за упущенную выгоду, потерю просмотров, решения площадки и сбои вне нашего контроля. Ваши права потребителя сохраняются.',
          'Удаление аккаунта можно запросить в любое время. TubeForge может приостановить доступ при нарушении закона, этих условий или правил площадки, а также при угрозе сервису или другим пользователям. При изменении условий мы обновляем дату редакции.',
        ],
        links: [
          { label: 'Политика конфиденциальности', href: '/privacy#autopost' },
          { label: 'Удалить аккаунт', href: '/delete-account' },
          { label: 'Написать в поддержку', href: '/support' },
        ],
      },
    ],
  },
} satisfies Record<'en' | 'ru', LegalText>;

export type AutopostLegalCopy = Record<'en' | 'ru', LegalText>;
