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
const metaPrivacy = 'https://www.facebook.com/privacy/policy';
const threadsPrivacy = 'https://help.instagram.com/515230437301944';
const pinterestPrivacy = 'https://policy.pinterest.com/privacy-policy';
const linkedinPrivacy = 'https://www.linkedin.com/legal/privacy-policy';
const xPrivacy = 'https://x.com/privacy';
const vimeoPrivacy = 'https://vimeo.com/legal/privacy/policy';
const vkPrivacy = 'https://id.vk.ru/privacy';
const okPrivacy = 'https://ok.ru/privacy';
const snapPrivacy = 'https://values.snap.com/privacy/privacy-policy';
/** Terms of the networks the app publishes to, in the order the terms list them. */
const networkTerms = [
  ['tiktok', tiktokTerms], ['meta', 'https://www.facebook.com/legal/terms'], ['instagram', 'https://help.instagram.com/581066165581870'],
  ['threads', 'https://help.instagram.com/769983657850450'], ['pages', 'https://www.facebook.com/policies_center/pages_groups_events'],
  ['x', 'https://x.com/en/tos'], ['xRules', 'https://help.x.com/en/rules-and-policies/x-rules'],
  ['xAutomation', 'https://help.x.com/en/rules-and-policies/x-automation'], ['linkedin', 'https://www.linkedin.com/legal/user-agreement'],
  ['pinterest', 'https://policy.pinterest.com/en/terms-of-service'], ['vimeo', 'https://vimeo.com/legal'], ['vk', 'https://id.vk.ru/terms'],
  ['ok', 'https://ok.ru/regulations'], ['telegram', 'https://telegram.org/tos'], ['bluesky', 'https://bsky.social/about/support/tos'],
  ['tumblr', 'https://www.tumblr.com/policy/en/terms-of-service'], ['discord', 'https://discord.com/terms'],
  ['discordGuidelines', 'https://discord.com/guidelines'], ['wordpress', 'https://automattic.com/tos/'],
  ['snap', 'https://www.snap.com/terms'], ['snapGuidelines', 'https://values.snap.com/policy/policy-community-guidelines'],
  ['spotlight', 'https://www.snap.com/terms/spotlight-terms'],
] as const;
const termsLinks = (labels: readonly string[]): LegalLink[] => networkTerms.map(([, href], i) => ({ label: labels[i], href }));
const contacts = [
  { label: AUTOPOST_PRIVACY_EMAIL, href: `mailto:${AUTOPOST_PRIVACY_EMAIL}` },
  { label: AUTOPOST_SUPPORT_EMAIL, href: `mailto:${AUTOPOST_SUPPORT_EMAIL}` },
];

export const autopostPrivacy = {
  en: {
    title: 'Auto Post Scheduler privacy policy',
    revision: 'Revised 12 December 2026',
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
        heading: 'Usage statistics',
        paragraphs: [
          'To see where the app is hard to use and what breaks, we may collect anonymous usage statistics through PostHog (PostHog Inc., USA), which processes them on our behalf.',
          'This covers which screens are opened and which actions are taken (signing in, connecting a network, adding a video), technical details (app version, device model and system, language and a random installation ID) and app errors (the error type and where it happened in the code, without the message text).',
          'Usage statistics never include your email, name, video titles or descriptions, links or tokens. We do not build personal profiles from them, do not determine location from the IP address and do not use them for advertising.',
        ],
      },
      {
        heading: 'Cookies in the web studio',
        paragraphs: [
          'The web studio and the sign-in and channel connection pages on tubeforge.co set only the cookies they need to work.',
          '__Secure-authjs.session-token keeps you signed in. It lasts up to 30 days after your last visit. __Host-authjs.csrf-token and __Secure-authjs.callback-url protect sign-in from forged requests and remember the page to return to. They are deleted when you close the browser. __Secure-authjs.state, __Secure-authjs.pkce.code_verifier and __Secure-authjs.nonce protect sign-in through another service, such as Apple. They last up to 15 minutes.',
          '__Host-autopost-connect remembers for 10 minutes that you are confirming a channel connection started in the app. autopost-language remembers the language of the service pages for one year. tf-publishing-access and tf-autopost-apple-enrollment are set only if you answer the age question. They last 12 hours and 10 minutes.',
          'The studio does not set advertising or analytics cookies. If you block these cookies, you will not be able to sign in.',
        ],
      },
      {
        heading: 'Instagram and TikTok connections',
        paragraphs: [
          instagramDataController.en,
          'When you connect a supported Instagram or TikTok account, we receive its identifier, name, picture, permissions and access tokens. TikTok also supplies available privacy, interaction and duration settings. Instagram is connected through Instagram Login: we request instagram_business_basic to show which account is connected and instagram_business_content_publish to publish the videos you schedule. We send only the file, caption and settings you confirm and check the publication result. Instagram and TikTok access tokens are encrypted on our server. This publishing feature does not request private messages or advertising account access.',
          'Availability depends on the account type and platform review. Disconnecting deletes our saved tokens and connection right away. For TikTok we also send a revocation request. Disconnecting Instagram removes our access; to remove the app in Instagram as well, open Settings, Website permissions, Apps and websites.',
        ],
        links: [{ label: 'TikTok Privacy Policy', href: tiktokPrivacy }],
      },
      {
        heading: 'Threads, Facebook and other networks',
        paragraphs: [
          'You can also connect Threads, Facebook Pages, LinkedIn, Pinterest, X, Bluesky, Tumblr, VK, OK, Vimeo, Mastodon, Misskey, Pixelfed, PeerTube, Lemmy, Telegram, Discord, Viber, LINE, WordPress, Blogger, Ghost, SmugMug and Nostr. Each network asks for your consent on its own page and lists the permissions we request.',
          'From each network we receive the account or channel identifier, name, picture, the permissions you granted and access tokens. We use them only to show which account is connected, list destinations you pick (such as a Pinterest board or a Facebook Page), publish the videos and captions you confirm and check the result. For Threads we request threads_basic to show your profile name and threads_content_publish to publish the posts you schedule. For Facebook Pages we request pages_show_list to list the Pages you choose, pages_read_engagement to show each Page name and picture and check the status of the Reels we publish, and pages_manage_posts to publish the Reels you schedule. We do not read private messages, follower lists or other people\'s content, and we do not request advertising access.',
          'Access tokens are encrypted on our server. Disconnecting a channel deletes its saved tokens right away. You can also remove Auto Post Scheduler in the network\'s own settings; for Threads, open Settings, Account, Website permissions. When you remove the app in Threads, the connection stops working and we record the event. When you ask Meta to delete your data from Threads or Instagram, we delete the access we store for that account, along with the account name and picture, and give Meta a confirmation code you can check on the deletion page. The channel stays in your list as disconnected, with your own schedule, until you remove it.',
          'For Facebook Pages, open Facebook Settings, Apps and websites (on some accounts the app is listed under Business integrations). Removing the app there ends our access, but the saved Page data stays with us until you disconnect the Pages in the app or studio or write to privacy@tubeforge.co.',
          'What we keep for some of the networks:',
          'LinkedIn: your member ID, name and photo, the permission to post on your behalf and an access token that is valid for 60 days.',
          'Pinterest: your account ID, username and profile picture, and access tokens. We read your boards so you can choose one for each post.',
          'X: your account ID, @username and profile picture, and access tokens. Protected accounts cannot be connected.',
          'Vimeo: your account ID, name and an access token.',
          'VK: your user ID, first and last name, photo, the device identifier VK ID issues at sign-in, and access tokens.',
          'OK: your user ID, name, photo and access tokens.',
          'Bluesky: your DID, display name or handle, avatar, and the sign-in session with your server address and its key.',
          'Mastodon: your account ID, @username@server, avatar, your server address and its media limits, and an access token.',
          'Telegram: your Telegram user ID, name and username, and the ID and title of each channel you add. We keep no Telegram token: our bot posts to the channels you add it to.',
          'Tumblr: the ID, name and picture of your main blog, where we publish, and an access token that we renew with a refresh token while the channel is connected.',
          'Discord: the webhook URL you paste, stored encrypted, the IDs of the channel and server it posts to, and the name and picture of the webhook. We do not sign in to your Discord account. The webhook stays in Discord until you delete it in the channel settings, under Integrations, Webhooks.',
          'WordPress.com: the ID, name and icon of the site you choose, the file types and upload size the site allows, and an access token that works only for that site.',
          'Blogger: the list of your blogs (ID and name), so you can choose the blog for each post, and access tokens for publishing posts there.',
          'Snapchat: if you connect a Snapchat public profile, we receive its ID, display name and picture, and access tokens with the snapchat-profile-api permission. We use them to show the connected profile, upload the video and caption you confirm, publish them as a Story or a Spotlight post and check the result. We do not read your messages or friends, do not use Snapchat data for advertising, profiling or training AI models, do not combine it with other data and do not share it with ad networks. We delete it right away when you disconnect the profile, delete your account or ask us to; backups follow the general schedule below. You can also remove the app in your Snapchat settings.',
          'We keep this data while the channel is connected and use it only to show the account and publish what you schedule. We do not use data from any network to train AI models or for advertising, and we do not sell it or pass it to ad networks.',
        ],
        links: [
          { label: 'Meta Privacy Policy', href: metaPrivacy },
          { label: 'Threads Supplemental Privacy Policy', href: threadsPrivacy },
          { label: 'Pinterest Privacy Policy', href: pinterestPrivacy },
          { label: 'LinkedIn Privacy Policy', href: linkedinPrivacy },
          { label: 'X Privacy Policy', href: xPrivacy },
          { label: 'Vimeo Privacy Policy', href: vimeoPrivacy },
          { label: 'VK ID Privacy Policy', href: vkPrivacy },
          { label: 'OK Privacy Policy', href: okPrivacy },
          { label: 'Snap Privacy Policy', href: snapPrivacy },
        ],
      },
      {
        heading: 'YouTube API Services and Google user data',
        paragraphs: [
          'The app uses YouTube API Services. By using Auto Post Scheduler with YouTube, you agree to be bound by the YouTube Terms of Service. Google handles data according to the Google Privacy Policy.',
          'When you connect a channel, TubeForge uses Google OAuth to get its ID, name, avatar and subscriber count, and a Google sign-in token (id_token) with the email address, name and picture of your Google account, kept with the channel\'s authorization tokens. Tokens are kept only on our server. TubeForge uses the authorization to identify the channel and upload the videos and details you select; Google receives those videos and publication settings. For each published video we keep its YouTube video ID and check its processing and privacy status with videos.list, and we read public view, like and comment counts. The app shows the result.',
          'TubeForge uses Google data for the features described here. We do not sell this data or use it to build advertising profiles. Our hosting provider, Resend (email) and Expo (app notifications) process data on our behalf as needed. Auto Post Scheduler sends no YouTube data to AI providers; the AI features of TubeForge web, described in section 2a, receive only what you send them. We may also disclose data when required by law.',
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
          'In the app or the web studio, open the channel and choose Disconnect. We delete the saved connection and tokens from our working database right away. For YouTube, TikTok and Blogger we also send Google or TikTok a request to revoke access; for Blogger, it goes out when you disconnect the last blog of that Google account. X, VK, Bluesky and Mastodon access is revoked at the network itself. For LinkedIn, Pinterest, Vimeo, Telegram and the other networks, disconnecting removes our access because the tokens are deleted on our side; the app may stay listed in the network settings until you remove it there. For Telegram, also remove our bot from the channel. For Discord, also delete the webhook in the channel settings, under Integrations, Webhooks. For OK, you can also withdraw access at ok.ru/settings/oauth.',
          'In your Google Account, open the page of apps with access to your account, find TubeForge in the list (that is the name Google shows for our app; Blogger access is listed as Auto Post Scheduler) and remove access. A daily check finds the removed access, and we delete the YouTube data of that channel within 7 days. Data received from YouTube is refreshed or deleted within 30 days.',
          'Use Profile > Delete account to delete your account, or use the web request below. Channel connections, saved videos, rules, the schedule and history are deleted from our working database right away. At the same time, we ask Google, TikTok, X, VK, Bluesky, Mastodon, PeerTube, Lemmy and Blogger to revoke our access, and the tokens of Instagram and the other networks are deleted on our side. We keep a security audit record of the deletion. Videos already uploaded remain on the platforms, where you can manage them yourself.',
          'Tokens are kept only on our server; tokens of all networks except YouTube are also encrypted. Database backups exist only to recover from failures. Full backups, which include Google tokens and YouTube data, are kept for at most 7 days. Longer-term backups are made without Google and YouTube data (Google and Blogger tokens, YouTube channel names, pictures, subscriber counts and video IDs are removed): they are kept up to 30 days, and the copy from the first day of each month up to 6 months. Backups are kept on our own servers and copied between them over encrypted SSH connections. We do not use them for anything else, and deleted data leaves them as the copies expire.',
        ],
        links: [
          { label: 'Apps with access to your Google Account', href: googlePermissions },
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
    revision: 'Редакция от 12 декабря 2026',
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
        heading: 'Статистика использования',
        paragraphs: [
          'Чтобы понимать, где приложение неудобно и что ломается, мы можем собирать обезличенную статистику через сервис PostHog (PostHog Inc., США), который обрабатывает её по нашему поручению.',
          'Это открытые экраны и выполненные действия (вход, подключение сети, добавление ролика), технические сведения (версия приложения, модель и система устройства, язык, случайный идентификатор установки) и ошибки приложения (тип ошибки и место в коде, без текста сообщения).',
          'В статистику не попадают почта, имя, названия и описания роликов, ссылки и токены. Мы не строим по ней профили людей, не определяем местоположение по IP-адресу и не используем её для рекламы.',
        ],
      },
      {
        heading: 'Файлы cookie в веб-студии',
        paragraphs: [
          'Веб-студия и страницы входа и подключения каналов на tubeforge.co ставят только те файлы cookie, без которых не работают.',
          '__Secure-authjs.session-token сохраняет вход. Хранится до 30 дней после последнего визита. __Host-authjs.csrf-token и __Secure-authjs.callback-url защищают вход от поддельных запросов и запоминают, на какую страницу вернуться. Удаляются, когда вы закрываете браузер. __Secure-authjs.state, __Secure-authjs.pkce.code_verifier и __Secure-authjs.nonce защищают вход через другой сервис, например Apple. Хранятся до 15 минут.',
          '__Host-autopost-connect 10 минут помнит, что вы подтверждаете подключение канала, начатое в приложении. autopost-language год помнит язык страниц сервиса. tf-publishing-access и tf-autopost-apple-enrollment появляются, только если вы отвечаете на вопрос о возрасте. Хранятся 12 часов и 10 минут.',
          'Рекламные и аналитические файлы cookie студия не ставит. Если заблокировать эти файлы cookie, войти не получится.',
        ],
      },
      {
        heading: 'Подключение Instagram и TikTok',
        paragraphs: [
          instagramDataController.ru,
          'При подключении поддерживаемого аккаунта Instagram или TikTok мы получаем его идентификатор, название, изображение, разрешения и токены доступа. TikTok также сообщает доступные настройки видимости, взаимодействий и длительности видео. Instagram подключается через вход Instagram (Instagram Login): мы запрашиваем instagram_business_basic, чтобы показать, какой аккаунт подключён, и instagram_business_content_publish, чтобы публиковать запланированные вами ролики. Мы передаём выбранный файл, подпись и подтверждённые настройки, затем проверяем результат публикации. Токены Instagram и TikTok зашифрованы на сервере. Для публикации мы не запрашиваем доступ к личным сообщениям и рекламным кабинетам.',
          'Доступность зависит от типа аккаунта и проверки платформы. При отключении мы сразу удаляем сохранённые токены и подключение, а у TikTok также запрашиваем отзыв доступа. Отключение Instagram убирает наш доступ; чтобы удалить приложение и в Instagram, откройте «Настройки», «Разрешения для сайтов», «Приложения и сайты».',
        ],
        links: [{ label: 'Политика конфиденциальности TikTok', href: tiktokPrivacy }],
      },
      {
        heading: 'Threads, Facebook и другие сети',
        paragraphs: [
          'Также можно подключить Threads, страницы Facebook, LinkedIn, Pinterest, X, Bluesky, Tumblr, VK, OK, Vimeo, Mastodon, Misskey, Pixelfed, PeerTube, Lemmy, Telegram, Discord, Viber, LINE, WordPress, Blogger, Ghost, SmugMug и Nostr. Каждая сеть спрашивает ваше согласие на своей странице и показывает, какие разрешения мы запрашиваем.',
          'От каждой сети мы получаем идентификатор аккаунта или канала, название, изображение, выданные разрешения и токены доступа. Мы используем их только чтобы показать, какой аккаунт подключён, вывести выбранные вами места публикации (например, доску Pinterest или страницу Facebook), опубликовать подтверждённые вами ролики и подписи и проверить результат. В Threads мы запрашиваем threads_basic, чтобы показать имя профиля, и threads_content_publish, чтобы публиковать запланированные вами посты. Для страниц Facebook мы запрашиваем pages_show_list, чтобы показать выбранные вами страницы, pages_read_engagement, чтобы показать название и изображение страницы и проверить статус опубликованных Reels, и pages_manage_posts, чтобы публиковать запланированные вами Reels. Мы не читаем личные сообщения, списки подписчиков и чужие публикации и не запрашиваем доступ к рекламе.',
          'Токены доступа зашифрованы на сервере. При отключении канала сохранённые токены сразу удаляются. Приложение можно убрать и в настройках самой сети; в Threads откройте «Настройки», «Аккаунт», «Разрешения веб-сайтов». Если вы удалите приложение в Threads, подключение перестанет работать, а мы сохраним запись об этом. Если вы попросите Meta удалить ваши данные из Threads или Instagram, мы удалим сохранённый доступ к этому аккаунту вместе с его названием и изображением и передадим Meta код подтверждения, который можно проверить на странице удаления. Канал останется в списке как отключённый, с вашим расписанием, пока вы его не удалите.',
          'Для страниц Facebook откройте настройки Facebook, раздел «Приложения и сайты» (в некоторых аккаунтах приложение находится в разделе «Бизнес-интеграции»). Удаление приложения там закрывает нам доступ, но сохранённые данные страниц остаются у нас, пока вы не отключите страницы в приложении или студии или не напишете на privacy@tubeforge.co.',
          'Что мы храним по отдельным сетям:',
          'LinkedIn: идентификатор участника, имя и фото, разрешение публиковать от вашего имени и токен доступа, который действует 60 дней.',
          'Pinterest: идентификатор аккаунта, имя пользователя, фото профиля и токены доступа. Мы читаем список ваших досок, чтобы вы выбрали доску для каждой публикации.',
          'X: идентификатор аккаунта, @имя пользователя, фото профиля и токены доступа. Закрытые аккаунты подключить нельзя.',
          'Vimeo: идентификатор аккаунта, имя и токен доступа.',
          'VK: идентификатор пользователя, имя и фамилия, фото, идентификатор устройства, который VK ID выдаёт при входе, и токены доступа.',
          'OK: идентификатор пользователя, имя, фото и токены доступа.',
          'Bluesky: DID, отображаемое имя или хендл, аватар и сессия входа с адресом вашего сервера и её ключом.',
          'Mastodon: идентификатор аккаунта, @имя@сервер, аватар, адрес сервера и его ограничения на медиафайлы, токен доступа.',
          'Telegram: ваш идентификатор в Telegram, имя и имя пользователя, а также идентификатор и название каждого добавленного канала. Токена Telegram мы не храним: публикует наш бот в каналах, куда вы его добавили.',
          'Tumblr: идентификатор, название и изображение вашего основного блога, куда мы публикуем, и токен доступа, который мы обновляем токеном обновления, пока канал подключён.',
          'Discord: адрес вебхука, который вы вставили (хранится в зашифрованном виде), идентификаторы канала и сервера, куда он публикует, а также название и изображение вебхука. В ваш аккаунт Discord мы не входим. Вебхук остаётся в Discord, пока вы не удалите его в настройках канала (интеграции, вебхуки).',
          'WordPress.com: идентификатор, название и значок выбранного сайта, допустимые на нём типы файлов и размер загрузки, а также токен доступа, который работает только для этого сайта.',
          'Blogger: список ваших блогов (идентификатор и название), чтобы вы выбирали блог для каждой публикации, и токены доступа для публикации записей.',
          'Snapchat: если вы подключите публичный профиль Snapchat, мы получим его идентификатор, отображаемое имя и изображение, а также токены доступа с разрешением snapchat-profile-api. Они нужны, чтобы показать подключённый профиль, загрузить подтверждённые вами ролик и подпись, опубликовать их как Story или в Spotlight и проверить результат. Мы не читаем ваши сообщения и список друзей, не используем данные Snapchat для рекламы, профилирования и обучения моделей ИИ, не объединяем их с другими данными и не передаём рекламным сетям. Мы сразу удаляем их, когда вы отключаете профиль, удаляете аккаунт или просите нас об этом; для резервных копий действует общий срок, указанный ниже. Приложение можно убрать и в настройках Snapchat.',
          'Эти данные хранятся, пока канал подключён, и нужны только чтобы показать аккаунт и опубликовать запланированное. Данные ни одной сети мы не используем для обучения моделей ИИ и для рекламы, не продаём и не передаём рекламным сетям.',
        ],
        links: [
          { label: 'Политика конфиденциальности Meta', href: metaPrivacy },
          { label: 'Дополнительная политика конфиденциальности Threads', href: threadsPrivacy },
          { label: 'Политика конфиденциальности Pinterest', href: pinterestPrivacy },
          { label: 'Политика конфиденциальности LinkedIn', href: linkedinPrivacy },
          { label: 'Политика конфиденциальности X', href: xPrivacy },
          { label: 'Политика конфиденциальности Vimeo', href: vimeoPrivacy },
          { label: 'Политика конфиденциальности VK ID', href: vkPrivacy },
          { label: 'Политика конфиденциальности Одноклассников', href: okPrivacy },
          { label: 'Политика конфиденциальности Snap', href: snapPrivacy },
        ],
      },
      {
        heading: 'YouTube API Services и данные Google',
        paragraphs: [
          'Приложение использует YouTube API Services. Пользуясь приложением «Автопостинг видео» (Auto Post Scheduler) с YouTube, вы соглашаетесь соблюдать Условия использования YouTube. Google обрабатывает данные по своей Политике конфиденциальности.',
          'При подключении через Google OAuth TubeForge получает идентификатор, название, аватар и число подписчиков канала, а также токен входа Google (id_token) с почтой, именем и фото вашего аккаунта Google, который хранится вместе с токенами канала. Токены хранятся только на нашем сервере. TubeForge использует разрешение, чтобы определить канал и загрузить выбранные вами ролики и сведения о них; Google получает ролики и заданные вами параметры публикации. Для каждого опубликованного ролика мы храним его идентификатор на YouTube, проверяем статус обработки и видимости через videos.list и читаем открытые счётчики просмотров, лайков и комментариев. Приложение показывает результат.',
          'TubeForge использует данные Google для описанных здесь функций. Мы не продаём эти данные и не строим по ним рекламные профили. По нашему поручению данные обрабатывают хостинг, Resend (почта) и Expo (уведомления приложения). Auto Post Scheduler не передаёт данные YouTube поставщикам ИИ; ИИ-функции TubeForge, описанные в разделе 2a, получают только то, что вы им отправляете. Мы также можем передать данные, если этого требует закон.',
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
          'В приложении или веб-студии откройте канал и выберите «Отключить». Мы сразу удаляем сохранённое подключение и токены из рабочей базы данных. Для YouTube, TikTok и Blogger мы также отправляем в Google или TikTok запрос на отзыв доступа; для Blogger он уходит, когда вы отключаете последний блог этого аккаунта Google. Доступ X, VK, Bluesky и Mastodon отзывается на стороне самой сети. Для LinkedIn, Pinterest, Vimeo, Telegram и остальных сетей отключение убирает наш доступ, потому что токены удаляются у нас; приложение может оставаться в настройках сети, пока вы не удалите его там. Для Telegram также удалите нашего бота из канала. Для Discord также удалите вебхук в настройках канала (интеграции, вебхуки). Для Одноклассников доступ также можно отозвать на странице ok.ru/settings/oauth.',
          'В аккаунте Google откройте страницу приложений, у которых есть доступ к аккаунту, найдите в списке TubeForge (под этим именем Google показывает наше приложение; доступ Blogger называется Auto Post Scheduler) и закройте доступ. Ежедневная проверка находит закрытый доступ, и мы удаляем данные YouTube этого канала в течение 7 дней. Данные, полученные от YouTube, обновляются или удаляются в течение 30 дней.',
          'Чтобы удалить аккаунт, откройте «Профиль», затем «Удалить аккаунт», или отправьте запрос по ссылке ниже. Подключения, сохранённые ролики, правила, расписание и история сразу удаляются из рабочей базы данных. В тот же момент мы просим Google, TikTok, X, VK, Bluesky, Mastodon, PeerTube, Lemmy и Blogger отозвать наш доступ, а токены Instagram и остальных сетей удаляем у себя. Запись об удалении сохраняется в журнале безопасности. Уже загруженные ролики остаются на площадках, где вы можете управлять ими сами.',
          'Токены хранятся только на нашем сервере; токены всех сетей, кроме YouTube, дополнительно зашифрованы. Резервные копии базы данных нужны только для восстановления после сбоев. Полные копии, в которых есть токены Google и данные YouTube, хранятся не дольше 7 дней. Более долгие копии делаются без данных Google и YouTube (из них убраны токены Google и Blogger, названия, изображения и число подписчиков каналов YouTube и идентификаторы роликов): они хранятся до 30 дней, а копия за первое число каждого месяца до 6 месяцев. Копии лежат на наших собственных серверах и передаются между ними по зашифрованным SSH-соединениям. Ни для чего другого мы их не используем, а удалённые данные исчезают из них, когда истекает срок копий.',
        ],
        links: [
          { label: 'Приложения с доступом к аккаунту Google', href: googlePermissions },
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
    revision: 'Revised 12 December 2026',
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
          'By using Auto Post Scheduler with YouTube, you agree to be bound by the YouTube Terms of Service. You agree to follow the platform rules, including its Community Guidelines and copyright rules. YouTube may reject or remove a video or limit a channel.',
          'When you connect another network, you agree to its terms and must follow them, together with its community rules, for everything you publish there through the app. The terms of each network are linked below.',
          'When you confirm a TikTok post, you authorize us to send the video, caption and selected settings to your connected TikTok account. TikTok’s terms and community rules apply to the post.',
          'If you connect a Snapchat public profile, confirming a post authorizes us to send the video and caption to that profile as a Story or a Spotlight post. Snap\'s Terms of Service, the Snapchat Community Guidelines and the Spotlight terms apply to the post, including the rights to it that you grant Snap, and you are responsible for having the rights to everything in it, including music.',
          'On Mastodon, Misskey, Pixelfed, PeerTube and Lemmy, the rules of the server you post to apply as well. On Viber, LINE, Blogger, Ghost, SmugMug and Nostr, the terms of that service, or of the relays you publish to, apply in the same way.',
          'Some of these rules are checked before a post is scheduled: the app does not schedule the same text for more than one of your X accounts, and every Pin goes to the board you choose.',
        ],
        links: [
          { label: 'YouTube Terms of Service', href: youtubeTerms },
          ...termsLinks(['TikTok Terms of Service', 'Meta Terms of Service', 'Instagram Terms of Use', 'Threads Terms of Use', 'Facebook Pages, Groups and Events Policies', 'X Terms of Service', 'X Rules', 'X Automation Rules', 'LinkedIn User Agreement', 'Pinterest Terms of Service', 'Vimeo Terms of Service', 'VK ID Terms of Use', 'OK License Agreement', 'Telegram Terms of Service', 'Bluesky Terms of Service', 'Tumblr Terms of Service', 'Discord Terms of Service', 'Discord Community Guidelines', 'WordPress.com Terms of Service', 'Snap Terms of Service', 'Snapchat Community Guidelines', 'Spotlight Terms']),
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
    revision: 'Редакция от 12 декабря 2026',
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
          'Пользуясь приложением «Автопостинг видео» (Auto Post Scheduler) с YouTube, вы соглашаетесь соблюдать Условия использования YouTube. Вы обязуетесь соблюдать правила площадки, в том числе правила сообщества и требования к авторским правам. YouTube может отклонить или удалить ролик или ограничить канал.',
          'Подключая другую сеть, вы принимаете её условия и обязуетесь соблюдать их вместе с правилами сообщества во всём, что публикуете там через приложение. Условия каждой сети приведены по ссылкам ниже.',
          'Подтверждая публикацию в TikTok, вы разрешаете нам передать видео, подпись и выбранные настройки в подключённый аккаунт TikTok. К публикации применяются условия использования и правила сообщества TikTok.',
          'Если вы подключите публичный профиль Snapchat, то, подтверждая публикацию, разрешаете нам передать ролик и подпись в этот профиль как Story или в Spotlight. К публикации применяются Условия использования Snap, Правила сообщества Snapchat и условия Spotlight, включая права на публикацию, которые вы предоставляете Snap. Вы отвечаете за права на всё, что в ней есть, в том числе на музыку.',
          'В Mastodon, Misskey, Pixelfed, PeerTube и Lemmy действуют также правила сервера, на который вы публикуете. В Viber, LINE, Blogger, Ghost, SmugMug и Nostr так же действуют условия этого сервиса или ретрансляторов, через которые идёт публикация.',
          'Часть этих правил проверяется ещё до постановки в расписание: приложение не ставит один и тот же текст в несколько ваших аккаунтов X, а каждый пин публикуется на выбранную вами доску.',
        ],
        links: [
          { label: 'Условия использования YouTube', href: youtubeTerms },
          ...termsLinks(['Условия использования TikTok', 'Условия использования Meta', 'Условия использования Instagram', 'Условия использования Threads', 'Правила Facebook для страниц, групп и мероприятий', 'Условия использования X', 'Правила X', 'Правила автоматизации X', 'Пользовательское соглашение LinkedIn', 'Условия использования Pinterest', 'Условия использования Vimeo', 'Пользовательское соглашение VK ID', 'Лицензионное соглашение Одноклассников', 'Условия использования Telegram', 'Условия использования Bluesky', 'Условия использования Tumblr', 'Условия использования Discord', 'Правила сообщества Discord', 'Условия использования WordPress.com', 'Условия использования Snap', 'Правила сообщества Snapchat', 'Условия Spotlight']),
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
