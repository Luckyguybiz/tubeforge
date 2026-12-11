import { enAppGuides } from './app-networks/en';
import { ruAppGuides } from './app-networks/ru';

/** Networks the web studio connects. Mastodon is a block of its own there, for accounts on mastodon.social. */
export type StudioHelpNetwork = 'youtube' | 'instagram' | 'tiktok' | 'facebook' | 'bluesky' | 'threads' | 'linkedin' | 'pinterest' | 'mastodon' | 'vimeo';
/** Networks that connect in the phone app. Telegram is the only one of them the web studio connects too. */
export type AppHelpNetwork = 'telegram' | 'x' | 'tumblr' | 'discord' | 'wordpress' | 'blogger' | 'ghost' | 'misskey' | 'pixelfed' | 'viber' | 'line' | 'vk' | 'ok';
export type HelpNetwork = StudioHelpNetwork | AppHelpNetwork;
export type HelpGuide = {
  name: string; summary: string;
  need: string[]; steps: string[]; check: string[];
  errors: { problem: string; fix: string }[];
  disconnect: string[];
};
export type HelpCopy = {
  title: string; lead: string; metaDescription: string;
  labels: { need: string; steps: string; check: string; errors: string; disconnect: string; openStudio: string; getApp: string; appClosed: string; appTesters: string; allGuides: string; general: string; support: string; supportLead: string };
  general: string[];
  networks: Record<HelpNetwork, HelpGuide>;
};

export const en: HelpCopy = {
  title: 'Help center',
  lead: 'How to connect each network to Auto Post Scheduler, what you need before you start, and what to do if something goes wrong.',
  metaDescription: 'Step by step guides for connecting YouTube, Instagram, TikTok, Facebook Pages, Telegram, X, LinkedIn and other networks to Auto Post Scheduler.',
  labels: {
    need: 'What you need', steps: 'How to connect', check: 'Check that it worked', errors: 'If something goes wrong',
    disconnect: 'Disconnect', openStudio: 'Open the studio', allGuides: 'All guides', general: 'Before you start',
    getApp: 'Get the phone app', appClosed: '{name} is closed for new connections right now. This guide applies when it opens again.',
    appTesters: 'In the phone app {name} is open to testers only for now.',
    support: 'Still stuck?', supportLead: 'Write to support@tubeforge.co or use the support form. Tell us the network and the exact message you saw.',
  },
  general: [
    'You connect accounts in the studio: Channels, then the network you want. The network opens its own sign-in window, and the account you are signed in to there is the one that gets connected. If you manage several accounts, check which one is active before you continue.',
    'Some networks connect in the phone app. Telegram connects both in the studio and in the app. X, Tumblr, Discord, WordPress, Blogger, Ghost, Misskey, Pixelfed, Viber, LINE, VK and OK connect only in the app: open the Channels tab there and choose the network. Their guides say so at the top.',
    'The Free plan includes 3 connected channels. When it is full the studio says: Your plan has no room for another channel. Disconnect a channel you no longer use or choose a larger plan in Plans.',
    'Videos can be MP4, MOV or WebM, up to 2 GB. Each network then applies its own limits, listed in its guide.',
    'A scheduled time must be at least 15 minutes away. Next available slot uses the channel schedule you set with Edit schedule.',
    'We only publish what you schedule yourself. Disconnecting a channel removes our access and its scheduled videos from the studio. What is already published stays on the network.',
  ],
  networks: {
    youtube: {
      name: 'YouTube',
      summary: 'Upload videos and Shorts to a YouTube channel you own or manage.',
      need: [
        'A Google account with a YouTube channel. A Google account without a channel cannot be connected.',
        'Owner or Manager access to the channel if it belongs to a Brand Account.',
      ],
      steps: [
        'In the studio open Channels and choose YouTube (or Add another if you already have one).',
        'Sign in with Google and pick the channel you want to use. On the Google screens the app appears as TubeForge, the service behind Auto Post Scheduler.',
        'Allow both requested permissions: managing your YouTube videos and viewing your YouTube account. Without them we cannot upload or show the channel.',
        'You return to the studio and the channel appears in My channels with the status Connected.',
      ],
      check: [
        'The channel name and picture in My channels match your YouTube channel.',
        'Add video opens the composer with this channel selected.',
      ],
      errors: [
        { problem: 'Connect YouTube again and allow video uploads.', fix: 'On the Google screen the upload permission was not ticked. Connect again and leave both boxes ticked.' },
        { problem: 'Connect YouTube again and allow access to view your channel.', fix: 'The view permission was not granted. Connect again and allow it.' },
        { problem: 'No eligible channel was found in the selected account.', fix: 'The Google account has no YouTube channel. Create one on youtube.com, or sign in with the Google account that owns the channel.' },
        { problem: 'This channel is already linked to a different TubeForge profile.', fix: 'One channel can be linked to one profile. Sign in to that profile and disconnect the channel there first.' },
        { problem: 'A video moved to the next slot because of the daily limit.', fix: 'YouTube limits how many uploads apps can make per day. The studio keeps the video and publishes it in the next free slot.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the channel. You can also remove access in your Google Account under Third-party apps with account access (security.google.com/settings/security/permissions), where the app is listed as TubeForge.',
      ],
    },
    instagram: {
      name: 'Instagram',
      summary: 'Publish Reels to an Instagram professional account.',
      need: [
        'An Instagram professional account: Business or Creator. Personal accounts cannot publish through apps. You can switch for free in the Instagram app: Settings, Account type and tools, Switch to professional account.',
      ],
      steps: [
        'In the studio open Channels and choose Instagram.',
        'Sign in to Instagram in the window that opens and allow the requested access.',
        'You return to the studio and the account appears in My channels.',
      ],
      check: [
        'The account name in My channels matches your Instagram username.',
        'Add video opens the composer with this account selected.',
      ],
      errors: [
        { problem: 'Connect a professional Instagram account to publish Reels.', fix: 'The account is personal. Switch it to Business or Creator in the Instagram app and connect again.' },
        { problem: 'Reconnect the platform, select the account you want to use, and grant the requested permissions.', fix: 'Some permissions were turned off on the Instagram screen. Connect again and keep them on.' },
        { problem: 'The wrong account was connected.', fix: 'Instagram connects the account you are signed in to in this browser. Disconnect it, switch accounts on instagram.com, then connect again.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the account. You can also remove the app in Instagram: Settings, Website permissions, Apps and websites.',
      ],
    },
    tiktok: {
      name: 'TikTok',
      summary: 'Post videos to your TikTok profile with the options TikTok requires.',
      need: [
        'A TikTok account you can sign in to in this browser.',
      ],
      steps: [
        'In the studio open Channels and choose TikTok.',
        'Sign in to TikTok and allow the requested access.',
        'You return to the studio and the profile appears in My channels.',
      ],
      check: [
        'When you add a video, the composer shows your TikTok nickname and the longest video TikTok allows for your account.',
      ],
      errors: [
        { problem: 'The video is longer than TikTok allows.', fix: 'The composer shows the limit TikTok gives for your account. Trim the video or choose another one.' },
        { problem: 'The post does not appear right away.', fix: 'TikTok processes each video for a few minutes before it shows on your profile.' },
        { problem: 'Who can see the post, comments, duets and the branded content declaration.', fix: 'TikTok requires you to choose these for every post. The composer asks for them before publishing.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the profile. You can also remove access in TikTok: Settings and privacy, Security and permissions, Manage app permissions.',
      ],
    },
    facebook: {
      name: 'Facebook Pages',
      summary: 'Publish Reels to Facebook Pages you manage.',
      need: [
        'A Facebook Page where you have full control (Facebook access with the right to create content). Personal profiles cannot be connected, only Pages.',
      ],
      steps: [
        'In the studio open Channels and click Continue with Facebook.',
        'Facebook asks which Pages to share. Choose Opt in to current Pages only and tick the Pages you want, or allow all Pages.',
        'Review the access request: create and manage content on your Page, read content posted on the Page, show a list of the Pages you manage. Click Save.',
        'You return to the studio and each chosen Page appears in My channels.',
      ],
      check: [
        'Every Page you chose is in My channels with its name and picture.',
        'Before scheduling, the composer asks you to confirm that the Reel will be public on the selected Page.',
      ],
      errors: [
        { problem: 'No Facebook Page was found. Reconnect and select at least one Page you manage.', fix: 'Pages were not selected on the Facebook screen, or you do not manage a Page yet. Create a Page or connect again and tick it.' },
        { problem: 'A Page is missing after connecting.', fix: 'Connect again, choose Edit settings on the Facebook screen and tick that Page.' },
        { problem: 'Publishing stopped working.', fix: 'Your role on the Page changed or access was removed in Facebook. Reconnect the Page from Channels.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the Page. You can also remove Auto Post Scheduler in Facebook: Settings and privacy, Settings, Business integrations.',
      ],
    },
    bluesky: {
      name: 'Bluesky',
      summary: 'Post videos to your Bluesky account.',
      need: [
        'A Bluesky account. Accounts on other servers work too: you need your full handle, for example name.example.com.',
        'Bluesky rules ask you to say clearly when a post is paid, sponsored or promotional, for example in the text.',
      ],
      steps: [
        'In the studio open Channels and choose Bluesky. For an account on another server, open Bluesky account on another server and enter your handle.',
        'Sign in on your Bluesky server and allow access.',
        'You return to the studio and the account appears in My channels.',
      ],
      check: [
        'The handle in My channels is yours.',
      ],
      errors: [
        { problem: 'No Bluesky account was found for this handle. Check it, for example name.bsky.social.', fix: 'Type the full handle without @. For an account on another server use its own address, for example name.example.com.' },
        { problem: 'You signed in to a different Bluesky account than the one you entered. Reconnect and sign in to that account.', fix: 'Your Bluesky server opened the account you were already signed in to. Sign out there first, or enter the handle of the account you signed in to.' },
        { problem: 'Bluesky accepts videos up to 300 MB and 10 minutes long.', fix: 'Shorten or compress the video and choose it again.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the account. This also ends our session on your Bluesky server.',
      ],
    },
    threads: {
      name: 'Threads',
      summary: 'Post videos with text to your Threads profile.',
      need: [
        'A Threads profile. You create it in the Threads app with your Instagram account.',
      ],
      steps: [
        'In the studio open Channels and choose Threads.',
        'Sign in to Threads in the window that opens and allow access to your profile and to publishing.',
        'You return to the studio and the profile appears in My channels as @username with its picture.',
      ],
      check: [
        'The @username in My channels is yours.',
        'When you add a video, the composer counts the text up to 500 characters and asks you to confirm that the post will be public.',
        'After publishing, History has a link to the post on Threads.',
      ],
      errors: [
        { problem: 'Reconnect required', fix: 'Threads no longer accepts our access: it expired, or the app was removed in Threads settings. Press Reconnect next to the profile and sign in again.' },
        { problem: 'Threads accepts MP4 and MOV videos up to 1 GB and 5 minutes long.', fix: 'Trim or compress the video, or export it as MP4, and choose it again.' },
        { problem: 'The text is longer than 500 characters.', fix: 'Threads allows 500 characters per post, and the counter under the text shows how many are left. Shorten the title and description.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the profile. You can also remove the app in Threads: Settings, Account, Website permissions.',
      ],
    },
    linkedin: {
      name: 'LinkedIn',
      summary: 'Post videos with text to your personal LinkedIn profile.',
      need: [
        'A personal LinkedIn profile. Company Pages cannot be connected yet.',
      ],
      steps: [
        'In the studio open Channels and choose LinkedIn.',
        'Sign in to LinkedIn in the window that opens and allow Auto Post Scheduler to use your name, photo and to post on your behalf.',
        'You return to the studio and the profile appears in My channels with your name and photo.',
      ],
      check: [
        'The name in My channels is yours.',
        'When you add a video, the composer counts the text up to 3000 characters and asks you to confirm that the post will be public on your profile.',
        'After publishing, History has a link to the post on LinkedIn.',
      ],
      errors: [
        { problem: 'Reconnect required', fix: 'LinkedIn access lasts 60 days and then expires. It also stops if you remove the app in LinkedIn settings. Press Reconnect next to the profile and sign in again.' },
        { problem: 'LinkedIn accepts MP4 videos from 75 KB to 500 MB and from 3 seconds to 30 minutes long.', fix: 'Export the video as MP4, trim or compress it to fit these limits and choose it again.' },
        { problem: 'The text is longer than 3000 characters.', fix: 'LinkedIn allows 3000 characters per post, and the counter under the text shows how many are left. Shorten the title and description.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the profile. You can also remove the app in LinkedIn on the Permitted services page: linkedin.com/psettings/permitted-services.',
      ],
    },
    pinterest: {
      name: 'Pinterest',
      summary: 'Publish videos as Pins on a public board of your Pinterest business account.',
      need: [
        'A Pinterest business account. Pinterest does not open the boards of personal accounts to apps like ours, so connect a business account. It is free, and you can switch to one in your Pinterest settings.',
        'At least one public board. The Pin with your video goes to the board you choose for each video, and the list shows public boards only.',
        'Pinterest connects in the web studio and in the phone app. This guide follows the studio, where you choose the board for each video.',
      ],
      steps: [
        'In the studio open Channels and choose Pinterest.',
        'Sign in to Pinterest in the window that opens and allow access. We receive your account ID, username and profile picture, and we read your boards so you can choose one for each video.',
        'You come back to the studio and the profile appears in My channels.',
      ],
      check: [
        'The profile in My channels is the one you signed in to on Pinterest.',
        'When you add a video, the form lists your public boards. Choose one and confirm that a Pin with this video will be published on it.',
        'After publishing, History shows a link to the Pin.',
      ],
      errors: [
        { problem: 'Your Pinterest profile has no public board. Create one on Pinterest, then connect again.', fix: 'Pins go only to public boards, and secret boards do not count. Create a public board or make an existing one public on Pinterest, then choose Pinterest in Channels again.' },
        { problem: 'Channel not connected. Check the account permissions and try again.', fix: 'One known cause: the Pinterest account is a personal one. Switch it to a business account in the Pinterest settings and connect again. Also check that you allowed access in the Pinterest window.' },
        { problem: 'Pinterest accepts MP4 and MOV videos from 4 seconds to 15 minutes long.', fix: 'The form does not let another file through. Export the video in MP4, trim it to these limits and choose it again.' },
        { problem: 'Shorten the description for this platform.', fix: 'Pinterest allows 500 characters in the description and 100 in the title, counted separately. The counter under the text shows how many are left.' },
        { problem: 'Reconnect the Pinterest profile.', fix: 'The studio could not load your boards with the current access, for example because the app was removed in the Pinterest settings. Press Reconnect next to the profile in My channels and sign in again.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the profile. The studio deletes its access to the profile and the videos scheduled for it. Pins already published stay on Pinterest.',
        'Pinterest may keep listing the app in your account. To remove it there as well, open your Pinterest settings and the Security section, where connected apps are listed.',
      ],
    },
    mastodon: {
      name: 'Mastodon',
      summary: 'Schedule videos with text to your account on mastodon.social.',
      need: [
        'An account on mastodon.social. The studio does not connect accounts on other Mastodon servers.',
        'A video in MP4, MOV or WebM up to 2 GB. mastodon.social also has its own limits on video size and format.',
        'The phone app connects accounts on other Mastodon servers as well and posts every video from the app as Public. Follow the rules of the server your account is on.',
        'Follow the mastodon.social server rules, label AI-generated media and credit content made by other people.',
      ],
      steps: [
        'In the studio open Channels and press Connect in the Mastodon section.',
        'Sign in on mastodon.social and allow access to your profile, to uploading media and to publishing posts.',
        'You return to the studio and the account appears in the Mastodon section under its name, for example @name@mastodon.social.',
        'To post, open Schedule a video under the account. Choose the video, write the caption (up to 500 characters) and the video description (up to 1500 characters), set a time at least 5 minutes ahead and choose the audience: Followers, Unlisted or Public. Followers is selected at the start.',
        'Press Prepare video and wait for the upload to finish, then press Confirm schedule. You have 30 minutes between the two steps.',
      ],
      check: [
        'The Mastodon section has a line with the name of the account, for example @name@mastodon.social. The studio asks mastodon.social for the name each time you open Channels. If no answer comes, the line shows mastodon.social · # and the number of the account.',
        'After Confirm schedule the studio shows Scheduled with the date and the number of the scheduled post.',
        'The schedule is kept by mastodon.social itself, so the video does not appear in the calendar or in History of the studio. To call it off, press Cancel scheduled video. To schedule one more video, press Start again: videos that are still waiting move to the Scheduled list under the form and stay there after you reload the page. The list is kept in this browser, so a video scheduled from another device is cancelled on mastodon.social itself.',
      ],
      errors: [
        { problem: 'This channel is already linked to a different TubeForge profile.', fix: 'This mastodon.social account is connected in another TubeForge profile. Disconnect it there, then connect it here.' },
        { problem: 'Choose a video and a time at least five minutes ahead.', fix: 'The studio takes MP4, MOV and WebM files up to 2 GB and a time at least 5 minutes from now. The same message appears when more than 30 minutes have passed since Prepare video, or when less than 5 minutes are left before the chosen time: prepare the video again and set a later time if needed.' },
        { problem: 'Processing. Check again to finish scheduling.', fix: 'mastodon.social is still processing the video. Wait a little and press Confirm schedule again.' },
        { problem: 'Could not confirm this step. Try again.', fix: 'mastodon.social did not confirm the step. It refuses videos over its own size and format limits, and any step once you have revoked the access of the app in your Mastodon account. Try again. If the message comes back, compress the video or connect the account again with Add another. The studio also takes at most 10 videos for preparation in 10 minutes.' },
        { problem: 'Cancellation unconfirmed. Check your Mastodon schedule.', fix: 'mastodon.social did not confirm that the post left its schedule, so the video may still go out. Press Cancel scheduled video again.' },
        { problem: 'Could not confirm disconnection. Refresh and try again.', fix: 'The studio removes the account only after mastodon.social confirms that our access has ended. This time no confirmation came, so the account stays in the list. Reload the page and press Disconnect again.' },
      ],
      disconnect: [
        'Channels, Disconnect next to the account in the Mastodon section. The studio first ends its access on mastodon.social and only then removes the account from the list.',
        'Disconnecting does not cancel videos that are already scheduled. If a video should not go out, cancel it before you disconnect.',
      ],
    },
    vimeo: {
      name: 'Vimeo',
      summary: 'Upload a video to your Vimeo account straight from the studio and choose who can watch it.',
      need: [
        'A Vimeo account. Uploads use its storage and weekly upload quota, and your Vimeo plan sets both.',
        'A video in MP4, MOV or M4V up to 2 GB.',
        'Vimeo works only in the web studio, and a video goes out as soon as you publish it: the studio does not schedule Vimeo uploads.',
      ],
      steps: [
        'In the studio open Channels and scroll to the Vimeo block below the networks. Press Connect.',
        'Sign in to Vimeo in the window that opens and allow access. We receive your account ID, your name and an access token for uploads.',
        'You come back to the studio and the account appears in the Vimeo block with its number, for example Vimeo · #12345.',
      ],
      check: [
        'Under the account open Publish a video, choose the file, enter a title of up to 128 characters and, if you like, a description of up to 5000.',
        'Under Who can watch pick Anyone, Anyone with the link or Only me, press Prepare video, look over the summary the studio shows and press Publish to Vimeo.',
        'The studio says the video is uploaded and shows Open on Vimeo. The link works once Vimeo finishes processing, usually within a few minutes.',
      ],
      errors: [
        { problem: 'Choose an MP4, MOV or M4V video up to 2 GB.', fix: 'Export the video in one of these formats or compress it below 2 GB, then choose it again.' },
        { problem: 'Your Vimeo account is out of storage or weekly upload quota.', fix: 'Your Vimeo plan sets both limits. Free up space on Vimeo, wait for the weekly quota to renew or move to a larger plan.' },
        { problem: 'Your Vimeo plan does not allow link-only videos. Choose another option.', fix: 'Anyone with the link is not part of every Vimeo plan. Choose Anyone or Only me and prepare the video again.' },
        { problem: 'Vimeo did not confirm the upload. Check your Vimeo videos before trying again.', fix: 'The video may have reached Vimeo anyway. Open your videos on Vimeo: if it is there, do not publish it again, or you will get a second copy.' },
        { problem: 'Too many attempts. Try again in a few minutes.', fix: 'The studio limits how often one account prepares and publishes videos. Wait a few minutes and press the button again.' },
        { problem: 'Reconnect Vimeo.', fix: 'Vimeo no longer accepts the access of the studio, for example because the app was removed in the Vimeo settings. Press Disconnect from studio next to the account, then Connect, and sign in again.' },
      ],
      disconnect: [
        'In the Vimeo block press Disconnect from studio next to the account and confirm. The studio deletes its access token. Published videos stay on Vimeo.',
        'Vimeo keeps listing the app in your account after that. You can remove it at vimeo.com/settings/apps; the Manage access on Vimeo link under the block leads there while the account is connected.',
      ],
    },
    ...enAppGuides,
  },
};

export const ru: HelpCopy = {
  title: 'Справка',
  lead: 'Как подключить каждую сеть к «Автопостингу видео», что подготовить заранее и что делать, если что-то не получилось.',
  metaDescription: 'Пошаговые инструкции: как подключить YouTube, Instagram, TikTok, страницы Facebook, Telegram, X, LinkedIn и другие сети к «Автопостингу видео».',
  labels: {
    need: 'Что понадобится', steps: 'Как подключить', check: 'Как проверить', errors: 'Если не получилось',
    disconnect: 'Как отключить', openStudio: 'Открыть студию', allGuides: 'Все инструкции', general: 'Перед началом',
    getApp: 'Скачать приложение', appClosed: 'Сейчас новые подключения {name} закрыты. Инструкция пригодится, когда сеть снова откроется.',
    appTesters: 'В приложении на телефоне сеть {name} пока открыта только тестировщикам.',
    support: 'Не помогло?', supportLead: 'Напишите на support@tubeforge.co или через форму поддержки. Укажите сеть и точный текст сообщения, которое вы увидели.',
  },
  general: [
    'Аккаунты подключаются в студии: «Каналы», затем нужная сеть. Сеть открывает своё окно входа и подключает тот аккаунт, в который вы вошли в этом браузере. Если у вас несколько аккаунтов, проверьте, какой из них открыт, прежде чем продолжать.',
    'Часть сетей подключается в приложении на телефоне. Telegram подключается и в студии, и в приложении. X, Tumblr, Discord, WordPress, Blogger, Ghost, Misskey, Pixelfed, Viber, LINE, VK и OK подключаются только в приложении: откройте там вкладку «Каналы» и выберите сеть. Об этом сказано в начале каждой такой инструкции.',
    'На бесплатном тарифе можно подключить 3 канала. Когда места закончились, студия так и пишет. Отключите ненужный канал или выберите тариф больше в разделе «Тарифы».',
    'Видео принимаются в MP4, MOV и WebM размером до 2 ГБ. Дальше действуют ограничения самой сети, они указаны в инструкции по ней.',
    'Время публикации должно быть не раньше чем через 15 минут. «Ближайший свободный слот» берёт расписание канала, которое вы задаёте кнопкой «Настроить расписание».',
    'Мы публикуем только то, что вы сами запланировали. При отключении канала мы теряем к нему доступ, а запланированные для него ролики удаляются из студии. Уже опубликованное остаётся в сети.',
  ],
  networks: {
    youtube: {
      name: 'YouTube',
      summary: 'Загрузка роликов и Shorts на ваш канал YouTube.',
      need: [
        'Аккаунт Google с каналом YouTube. Аккаунт без канала подключить нельзя.',
        'Роль владельца или менеджера, если канал принадлежит аккаунту бренда.',
      ],
      steps: [
        'В студии откройте «Каналы» и выберите YouTube (или «Добавить ещё», если канал уже есть).',
        'Войдите в Google и выберите нужный канал. На экранах Google приложение называется TubeForge: это сервис, на котором работает «Автопостинг видео».',
        'Разрешите оба доступа: управление роликами YouTube и просмотр аккаунта YouTube. Без них мы не сможем загружать видео и показывать канал.',
        'Вы вернётесь в студию, канал появится в разделе «Мои каналы» со статусом «Подключён».',
      ],
      check: [
        'Название и картинка канала в «Моих каналах» совпадают с YouTube.',
        'Кнопка «Добавить ролик» открывает форму с этим каналом.',
      ],
      errors: [
        { problem: 'Подключите YouTube ещё раз и разрешите загрузку видео.', fix: 'На экране Google не была отмечена загрузка роликов. Подключите заново и оставьте обе галочки.' },
        { problem: 'Подключите YouTube ещё раз и разрешите просмотр сведений о канале.', fix: 'Не выдан доступ к просмотру. Подключите заново и разрешите его.' },
        { problem: 'В выбранном аккаунте не найден подходящий канал.', fix: 'У аккаунта Google нет канала YouTube. Создайте его на youtube.com или войдите в аккаунт, которому канал принадлежит.' },
        { problem: 'Этот канал уже связан с другим профилем TubeForge.', fix: 'Один канал связывается с одним профилем. Войдите в тот профиль и сначала отключите канал там.' },
        { problem: 'Ролик перенесён на следующий слот из-за суточного лимита.', fix: 'YouTube ограничивает число загрузок через приложения в сутки. Студия сохранит ролик и опубликует его в ближайший свободный слот.' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с каналом. Ещё доступ можно отозвать в аккаунте Google: «Сторонние приложения с доступом к аккаунту» (security.google.com/settings/security/permissions), там приложение называется TubeForge.',
      ],
    },
    instagram: {
      name: 'Instagram',
      summary: 'Публикация Reels в профессиональный аккаунт Instagram.',
      need: [
        'Профессиональный аккаунт Instagram: «Бизнес» или «Автор». Личные аккаунты не публикуют через приложения. Переключиться можно бесплатно в приложении Instagram: «Настройки», «Тип аккаунта и инструменты», «Переключиться на профессиональный аккаунт».',
      ],
      steps: [
        'В студии откройте «Каналы» и выберите Instagram.',
        'Войдите в Instagram в открывшемся окне и разрешите запрошенный доступ.',
        'Вы вернётесь в студию, аккаунт появится в «Моих каналах».',
      ],
      check: [
        'Имя аккаунта в «Моих каналах» совпадает с вашим именем в Instagram.',
        'Кнопка «Добавить ролик» открывает форму с этим аккаунтом.',
      ],
      errors: [
        { problem: 'Для Reels подключите профессиональный аккаунт Instagram.', fix: 'Аккаунт личный. Переключите его на «Бизнес» или «Автор» в приложении Instagram и подключите заново.' },
        { problem: 'Подключите площадку заново, выберите нужный аккаунт и подтвердите запрошенные разрешения.', fix: 'На экране Instagram были выключены некоторые разрешения. Подключите заново и оставьте их включёнными.' },
        { problem: 'Подключился не тот аккаунт.', fix: 'Instagram подключает аккаунт, в который вы вошли в этом браузере. Отключите его, смените аккаунт на instagram.com и подключите снова.' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с аккаунтом. Ещё приложение можно удалить в Instagram: «Настройки», «Разрешения для сайтов», «Приложения и сайты».',
      ],
    },
    tiktok: {
      name: 'TikTok',
      summary: 'Публикация роликов в профиль TikTok с настройками, которые требует TikTok.',
      need: [
        'Аккаунт TikTok, в который можно войти в этом браузере.',
      ],
      steps: [
        'В студии откройте «Каналы» и выберите TikTok.',
        'Войдите в TikTok и разрешите запрошенный доступ.',
        'Вы вернётесь в студию, профиль появится в «Моих каналах».',
      ],
      check: [
        'При добавлении ролика форма показывает ваш ник в TikTok и максимальную длительность, которую TikTok разрешает вашему аккаунту.',
      ],
      errors: [
        { problem: 'Ролик длиннее, чем разрешает TikTok.', fix: 'Форма показывает лимит, который TikTok выдаёт вашему аккаунту. Обрежьте ролик или выберите другой.' },
        { problem: 'Пост появляется не сразу.', fix: 'TikTok несколько минут обрабатывает каждое видео, прежде чем оно появится в профиле.' },
        { problem: 'Кто видит пост, комментарии, дуэты и отметка о рекламе.', fix: 'TikTok требует выбирать это для каждого поста. Форма спрашивает их перед публикацией.' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с профилем. Ещё доступ можно отозвать в TikTok: «Настройки и конфиденциальность», «Безопасность и разрешения», «Управление разрешениями приложений».',
      ],
    },
    facebook: {
      name: 'Страницы Facebook',
      summary: 'Публикация Reels на страницы Facebook, которыми вы управляете.',
      need: [
        'Страница Facebook, где у вас полный доступ (доступ Facebook с правом создавать контент). Подключаются только страницы, личные профили нельзя.',
      ],
      steps: [
        'В студии откройте «Каналы» и нажмите «Continue with Facebook».',
        'Facebook спросит, какие страницы открыть. Выберите «Только текущие страницы» и отметьте нужные или разрешите все страницы.',
        'Проверьте запрос доступа: создание и управление контентом страницы, чтение опубликованного на странице, список страниц, которыми вы управляете. Нажмите «Сохранить».',
        'Вы вернётесь в студию, каждая выбранная страница появится в «Моих каналах».',
      ],
      check: [
        'Все выбранные страницы есть в «Моих каналах» с названием и картинкой.',
        'Перед планированием форма просит подтвердить, что Reel будет опубликован открыто на выбранной странице.',
      ],
      errors: [
        { problem: 'Страница Facebook не найдена. Подключите заново и отметьте хотя бы одну страницу, которой вы управляете.', fix: 'На экране Facebook не отмечены страницы или у вас ещё нет страницы. Создайте страницу или подключите заново и отметьте её.' },
        { problem: 'После подключения не хватает страницы.', fix: 'Подключите заново, на экране Facebook нажмите «Изменить настройки» и отметьте эту страницу.' },
        { problem: 'Публикация перестала работать.', fix: 'Ваша роль на странице изменилась или доступ отозван в Facebook. Подключите страницу заново в «Каналах».' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом со страницей. Ещё приложение можно удалить в Facebook: «Настройки и конфиденциальность», «Настройки», «Бизнес-интеграции».',
      ],
    },
    bluesky: {
      name: 'Bluesky',
      summary: 'Публикация видео в ваш аккаунт Bluesky.',
      need: [
        'Аккаунт Bluesky. Аккаунты на других серверах тоже подходят, нужен полный адрес, например name.example.com.',
        'Правила Bluesky требуют прямо говорить, что пост платный, спонсорский или рекламный, например в тексте поста.',
      ],
      steps: [
        'В студии откройте «Каналы» и выберите Bluesky. Для аккаунта на другом сервере раскройте «Аккаунт Bluesky на другом сервере?» и введите адрес.',
        'Войдите на своём сервере Bluesky и разрешите доступ.',
        'Вы вернётесь в студию, аккаунт появится в «Моих каналах».',
      ],
      check: [
        'Адрес аккаунта в «Моих каналах» ваш.',
      ],
      errors: [
        { problem: 'Аккаунт Bluesky с таким именем не найден. Проверьте имя пользователя, например name.bsky.social.', fix: 'Введите полное имя без @. Для аккаунта на другом сервере укажите его адрес, например name.example.com.' },
        { problem: 'Вход выполнен в другой аккаунт Bluesky, не в указанный. Подключите заново и войдите в нужный аккаунт.', fix: 'Сервер Bluesky открыл аккаунт, в который вы уже были вошли. Сначала выйдите там или введите имя того аккаунта, в который вошли.' },
        { problem: 'Bluesky принимает видео до 300 МБ и до 10 минут.', fix: 'Сократите или сожмите ролик и выберите его снова.' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с аккаунтом. Заодно завершается наша сессия на вашем сервере Bluesky.',
      ],
    },
    threads: {
      name: 'Threads',
      summary: 'Публикация видео с текстом в ваш профиль Threads.',
      need: [
        'Профиль Threads. Он создаётся в приложении Threads через аккаунт Instagram.',
      ],
      steps: [
        'В студии откройте «Каналы» и выберите Threads.',
        'Войдите в Threads в открывшемся окне и разрешите доступ к профилю и публикации.',
        'Вы вернётесь в студию, профиль появится в «Моих каналах» как @имя с картинкой.',
      ],
      check: [
        '@имя в «Моих каналах» ваше.',
        'При добавлении ролика форма считает текст до 500 символов и просит подтвердить, что пост будет открытым.',
        'После публикации в «Истории» появится ссылка на пост в Threads.',
      ],
      errors: [
        { problem: 'Требуется подключение', fix: 'Threads больше не принимает наш доступ: он истёк или приложение удалено в настройках Threads. Нажмите «Подключить заново» рядом с профилем и войдите снова.' },
        { problem: 'Threads принимает видео MP4 и MOV до 1 ГБ и до 5 минут.', fix: 'Обрежьте или сожмите ролик либо сохраните его в MP4 и выберите снова.' },
        { problem: 'Текст длиннее 500 символов.', fix: 'Threads разрешает 500 символов в посте, счётчик под текстом показывает остаток. Сократите название и описание.' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с профилем. Ещё приложение можно удалить в Threads: «Настройки», «Аккаунт», «Разрешения для сайтов».',
      ],
    },
    linkedin: {
      name: 'LinkedIn',
      summary: 'Публикация видео с текстом в ваш личный профиль LinkedIn.',
      need: [
        'Личный профиль LinkedIn. Страницы компаний пока подключить нельзя.',
      ],
      steps: [
        'В студии откройте «Каналы» и выберите LinkedIn.',
        'Войдите в LinkedIn в открывшемся окне и разрешите доступ к имени и фото и публикацию от вашего имени.',
        'Вы вернётесь в студию, профиль появится в «Моих каналах» с вашим именем и фото.',
      ],
      check: [
        'Имя в «Моих каналах» ваше.',
        'При добавлении ролика форма считает текст до 3000 символов и просит подтвердить, что пост будет открытым в вашем профиле.',
        'После публикации в «Истории» появится ссылка на пост в LinkedIn.',
      ],
      errors: [
        { problem: 'Требуется подключение', fix: 'Доступ LinkedIn действует 60 дней, потом истекает. Ещё он прекращается, если удалить приложение в настройках LinkedIn. Нажмите «Подключить заново» рядом с профилем и войдите снова.' },
        { problem: 'LinkedIn принимает видео MP4 от 75 КБ до 500 МБ и от 3 секунд до 30 минут.', fix: 'Сохраните ролик в MP4, обрежьте или сожмите его под эти пределы и выберите снова.' },
        { problem: 'Текст длиннее 3000 символов.', fix: 'LinkedIn разрешает 3000 символов в посте, счётчик под текстом показывает остаток. Сократите название и описание.' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с профилем. Ещё приложение можно удалить в LinkedIn на странице разрешённых сервисов: linkedin.com/psettings/permitted-services.',
      ],
    },
    pinterest: {
      name: 'Pinterest',
      summary: 'Публикация видео пинами на публичную доску вашего бизнес-аккаунта Pinterest.',
      need: [
        'Бизнес-аккаунт Pinterest. Доски личных аккаунтов Pinterest не открывает таким приложениям, как наше, поэтому подключайте бизнес-аккаунт. Он бесплатный, перейти на него можно в настройках Pinterest.',
        'Хотя бы одна публичная доска. Пин с видео выходит на доску, которую вы выбираете для каждого ролика, и в списке есть только публичные доски.',
        'Pinterest подключается и в веб-студии, и в приложении на телефоне. Ниже описана студия: в ней доска выбирается для каждого ролика.',
      ],
      steps: [
        'В студии откройте «Каналы» и выберите Pinterest.',
        'Войдите в Pinterest в открывшемся окне и разрешите доступ. Мы получаем ID аккаунта, имя пользователя и фото профиля и читаем список досок, чтобы вы выбирали доску для каждого ролика.',
        'Вы вернётесь в студию, профиль появится в «Моих каналах».',
      ],
      check: [
        'В «Моих каналах» стоит тот профиль, в который вы вошли в Pinterest.',
        'При добавлении ролика форма показывает ваши публичные доски. Выберите доску и подтвердите, что пин с этим видео будет опубликован на ней.',
        'После публикации в «Истории» появится ссылка на пин.',
      ],
      errors: [
        { problem: 'На Pinterest нет публичной доски. Создайте её на Pinterest и подключите профиль снова.', fix: 'Пины выходят только на публичные доски, секретные не подходят. Создайте публичную доску или откройте существующую в Pinterest, затем снова выберите Pinterest в «Каналах».' },
        { problem: 'Канал не подключён. Проверьте разрешения аккаунта и повторите попытку.', fix: 'Одна из известных причин: аккаунт Pinterest личный. Переведите его в бизнес-аккаунт в настройках Pinterest и подключите снова. Ещё проверьте, что в окне Pinterest вы разрешили доступ.' },
        { problem: 'Pinterest принимает видео MP4 и MOV от 4 секунд до 15 минут.', fix: 'Форма не пропускает другой файл. Сохраните ролик в MP4, обрежьте под эти пределы и выберите снова.' },
        { problem: 'Сократите описание для этой площадки.', fix: 'Pinterest разрешает 500 символов в описании и 100 в названии, они считаются отдельно. Счётчик под текстом показывает остаток.' },
        { problem: 'Подключите профиль Pinterest заново.', fix: 'Студия не смогла загрузить доски с текущим доступом, например потому что приложение удалили в настройках Pinterest. Нажмите «Подключить заново» рядом с профилем в «Моих каналах» и войдите снова.' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с профилем. Студия удалит свой доступ к профилю и запланированные для него ролики. Уже опубликованные пины останутся в Pinterest.',
        'Pinterest может и дальше показывать приложение в вашем аккаунте. Чтобы убрать его и там, откройте настройки Pinterest, раздел «Безопасность», где перечислены подключённые приложения.',
      ],
    },
    mastodon: {
      name: 'Mastodon',
      summary: 'Отложенная публикация видео с текстом в ваш аккаунт на mastodon.social.',
      need: [
        'Аккаунт на mastodon.social. Аккаунты на других серверах Mastodon студия не подключает.',
        'Видео в MP4, MOV или WebM размером до 2 ГБ. У mastodon.social есть и свои ограничения на размер и формат видео.',
        'В приложении на телефоне можно подключить аккаунт и на другом сервере Mastodon, и ролики из приложения выходят с аудиторией «Все». Соблюдайте правила сервера, на котором ваш аккаунт.',
        'Соблюдайте правила сервера mastodon.social, помечайте медиа, созданные с помощью ИИ, и указывайте авторов чужого контента.',
      ],
      steps: [
        'В студии откройте «Каналы» и нажмите «Подключить» в блоке Mastodon.',
        'Войдите на mastodon.social и разрешите доступ к профилю, загрузке медиафайлов и публикации постов.',
        'Вы вернётесь в студию, аккаунт появится в блоке Mastodon под своим именем, например @name@mastodon.social.',
        'Чтобы опубликовать ролик, раскройте «Запланировать ролик» под аккаунтом. Выберите видео, напишите текст поста (до 500 символов) и описание видео (до 1500 символов), укажите время минимум на 5 минут позже текущего и выберите аудиторию: «Подписчики», «Без показа в общих лентах» или «Все». Изначально выбраны «Подписчики».',
        'Нажмите «Подготовить видео» и дождитесь конца загрузки, затем нажмите «Подтвердить расписание». На второй шаг есть 30 минут.',
      ],
      check: [
        'В блоке Mastodon есть строка с именем аккаунта, например @name@mastodon.social. Имя студия запрашивает у mastodon.social каждый раз, когда вы открываете «Каналы». Если ответ не пришёл, в строке будет mastodon.social · # и номер аккаунта.',
        'После «Подтвердить расписание» студия пишет «Запланировано», дату и номер запланированного поста.',
        'Расписание хранит сам mastodon.social, поэтому ролика не будет в календаре и «Истории» студии. Чтобы отменить публикацию, нажмите «Отменить запланированный ролик». Чтобы запланировать ещё один ролик, нажмите «Начать заново»: ролики, которые ждут выхода, перейдут в список «Запланировано» под формой и останутся там после обновления страницы. Список хранится в этом браузере, поэтому ролик, запланированный с другого устройства, отменяется в самом mastodon.social.',
      ],
      errors: [
        { problem: 'Этот канал уже связан с другим профилем TubeForge.', fix: 'Этот аккаунт mastodon.social подключён в другом профиле TubeForge. Отключите его там, затем подключите здесь.' },
        { problem: 'Выберите видео и время минимум на пять минут позже текущего.', fix: 'Студия принимает файлы MP4, MOV и WebM до 2 ГБ и время минимум на 5 минут позже текущего. То же сообщение появляется, если после «Подготовить видео» прошло больше 30 минут или до выбранного времени осталось меньше 5 минут: подготовьте видео заново и при необходимости укажите время позже.' },
        { problem: 'Видео обрабатывается. Нажмите ещё раз, чтобы завершить планирование.', fix: 'Сервер mastodon.social ещё обрабатывает видео. Подождите немного и снова нажмите «Подтвердить расписание».' },
        { problem: 'Не удалось подтвердить действие. Повторите попытку.', fix: 'Сервер mastodon.social не подтвердил шаг. Он отклоняет видео, которое не проходит по его ограничениям на размер и формат, и любой шаг, если вы отозвали доступ приложения в своём аккаунте Mastodon. Повторите попытку. Если сообщение появляется снова, сожмите видео или подключите аккаунт заново кнопкой «Добавить ещё». Ещё студия принимает на подготовку не больше 10 видео за 10 минут.' },
        { problem: 'Отмена не подтверждена. Проверьте расписание в Mastodon.', fix: 'Сервер mastodon.social не подтвердил, что пост убран из расписания, поэтому ролик всё ещё может выйти. Нажмите «Отменить запланированный ролик» ещё раз.' },
        { problem: 'Не удалось подтвердить отключение. Обновите список и попробуйте снова.', fix: 'Студия убирает аккаунт только после того, как mastodon.social подтвердит, что наш доступ завершён. Подтверждения не было, поэтому аккаунт остался в списке. Обновите страницу и снова нажмите «Отключить».' },
      ],
      disconnect: [
        '«Каналы», кнопка «Отключить» рядом с аккаунтом в блоке Mastodon. Студия сначала завершает свой доступ на mastodon.social и только потом убирает аккаунт из списка.',
        'Отключение не отменяет уже запланированные ролики. Если ролик не должен выйти, отмените его до отключения.',
      ],
    },
    vimeo: {
      name: 'Vimeo',
      summary: 'Загрузка видео в ваш аккаунт Vimeo прямо из студии с выбором, кто может его смотреть.',
      need: [
        'Аккаунт Vimeo. Загрузки расходуют его место и недельную квоту загрузок, оба лимита задаёт тариф Vimeo.',
        'Видео MP4, MOV или M4V до 2 ГБ.',
        'Vimeo работает только в веб-студии, и видео выходит сразу после публикации: расписания для Vimeo в студии нет.',
      ],
      steps: [
        'В студии откройте «Каналы» и пролистайте до блока Vimeo под списком сетей. Нажмите «Подключить».',
        'Войдите в Vimeo в открывшемся окне и разрешите доступ. Мы получаем ID аккаунта, имя и токен доступа для загрузок.',
        'Вы вернётесь в студию, аккаунт появится в блоке Vimeo со своим номером, например Vimeo · #12345.',
      ],
      check: [
        'Под аккаунтом откройте «Опубликовать видео», выберите файл, введите название до 128 символов и, если нужно, описание до 5000.',
        'В поле «Кто может смотреть» выберите «Все», «По ссылке» или «Только я», нажмите «Подготовить видео», проверьте сводку, которую покажет студия, и нажмите «Опубликовать в Vimeo».',
        'Студия сообщит, что видео загружено, и покажет ссылку «Открыть в Vimeo». Ссылка заработает, когда Vimeo закончит обработку, обычно через несколько минут.',
      ],
      errors: [
        { problem: 'Выберите видео MP4, MOV или M4V до 2 ГБ.', fix: 'Сохраните ролик в одном из этих форматов или сожмите его меньше чем до 2 ГБ и выберите снова.' },
        { problem: 'В аккаунте Vimeo закончилось место или недельная квота загрузок.', fix: 'Оба лимита задаёт тариф Vimeo. Освободите место в Vimeo, дождитесь новой недели или перейдите на тариф больше.' },
        { problem: 'Доступ по ссылке недоступен на вашем тарифе Vimeo. Выберите другой вариант.', fix: 'Вариант «По ссылке» есть не на всех тарифах Vimeo. Выберите «Все» или «Только я» и подготовьте видео заново.' },
        { problem: 'Vimeo не подтвердил загрузку. Проверьте свои видео в Vimeo перед новой попыткой.', fix: 'Видео могло всё же дойти до Vimeo. Откройте список своих видео: если ролик там есть, не публикуйте его снова, иначе появится копия.' },
        { problem: 'Слишком много попыток. Попробуйте через несколько минут.', fix: 'Студия ограничивает, как часто один аккаунт готовит и публикует видео. Подождите несколько минут и нажмите кнопку снова.' },
        { problem: 'Подключите Vimeo заново.', fix: 'Vimeo больше не принимает доступ студии, например потому что приложение удалили в настройках Vimeo. Нажмите «Отключить в студии» рядом с аккаунтом, затем «Подключить» и войдите снова.' },
      ],
      disconnect: [
        'В блоке Vimeo нажмите «Отключить в студии» рядом с аккаунтом и подтвердите. Студия удалит свой токен доступа. Опубликованные видео останутся в Vimeo.',
        'Vimeo и после этого показывает приложение в вашем аккаунте. Убрать его можно на странице vimeo.com/settings/apps, туда же ведёт ссылка «Управлять доступом в Vimeo» под блоком, пока аккаунт подключён.',
      ],
    },
    ...ruAppGuides,
  },
};
