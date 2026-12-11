import type { AppHelpNetwork, HelpGuide } from '../en-ru';

/** Guides of the networks that connect in the phone app. Every step and limit repeats the app screens and src/lib/autopost. */
export const enAppGuides: Record<AppHelpNetwork, HelpGuide> = {
  telegram: {
    name: 'Telegram',
    summary: 'Post videos to your Telegram channel through our bot.',
    need: [
      'Telegram connects in the web studio and in the phone app.',
      'A Telegram channel that you own or administer with the right to post. Groups cannot be connected.',
      'Our bot added to the channel as an administrator that can post messages. The connect screen has a link to the bot.',
    ],
    steps: [
      'In the studio open Channels and go to the Telegram section. In the phone app open the Channels tab and choose Telegram: the connect page opens in your browser.',
      'Press Sign in with Telegram and confirm the sign-in. Telegram confirms it is you, and we never see your Telegram password.',
      'Follow the link to the bot and add it to your channel as an administrator that can post messages.',
      'Enter the channel as @name or a t.me link and press Connect channel.',
      'The channel appears in the list. In the phone app the page says Channel connected and takes you back to the app.',
    ],
    check: [
      'The channel is listed under the name it has in Telegram.',
      'In Telegram the bot is among the channel administrators and may post messages.',
    ],
    errors: [
      { problem: 'Channel not found. Check the name and that the bot is already in the channel.', fix: 'Add the bot to the channel first, then enter the channel again as @name or a t.me link.' },
      { problem: 'Make the bot a channel administrator that can post messages.', fix: 'The bot is in the channel but may not post. Open the channel administrators in Telegram and give the bot the right to post messages.' },
      { problem: 'Only a channel administrator who can post can connect it.', fix: 'Sign in with the Telegram account that owns the channel or administers it with the right to post.' },
      { problem: 'This link has expired. Start connecting again in the app.', fix: 'The connect page opened from the phone app works for 30 minutes. Go back to the app and choose Telegram again.' },
      { problem: 'The video is over 50 MB', fix: 'Telegram accepts videos up to 50 MB from bots. Compress the video or choose another one. The title and description together can be up to 1024 characters.' },
      { problem: 'Posts stopped going out to the channel.', fix: 'Before every post we check that you still administer the channel and that the bot may post. Return the bot to the administrators with the right to post messages, then connect the channel again.' },
    ],
    disconnect: [
      'In the studio: Channels, Disconnect next to the channel in the Telegram section. In the phone app: open the channel and tap Disconnect the channel. The bot stays in the channel until you remove it in Telegram.',
    ],
  },
  x: {
    name: 'X',
    summary: 'Post videos with text to your X account. X is available on the Solo and Studio plans.',
    need: [
      'The Auto Post Scheduler app on your phone. X connects in the app, not in the web studio.',
      'The Solo or Studio plan. On Free the X tile carries a Solo label and opens the plans in place of the sign-in.',
      'An X account you can sign in to on your phone.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose X under Connections. If you do not see it, tap All networks.',
      'X opens its sign-in page. Sign in if it asks and allow posting.',
      'You come back to the app and the account shows up in your list.',
    ],
    check: [
      'The app says Channel connected, and the account under My channels is the one you signed in to on X.',
    ],
    errors: [
      { problem: 'X is available on Solo and Studio', fix: 'Posts to X go out only on a paid plan. Your X channel stays connected: switch to Solo or Studio and tap Retry on the post.' },
      { problem: 'Your X posts for this month are used up', fix: 'Solo includes 150 posts to X a month and Studio 600, and a post with a link counts as 10. The limit renews at the start of the next month: tap Retry then.' },
      { problem: 'The text does not fit into a post.', fix: 'X allows 280 characters for the title and description together and counts them its own way: a link is 23 characters, an emoji is 2. Shorten the text.' },
      { problem: 'The video is longer than this network accepts', fix: 'X accepts videos up to 20 minutes. Trim the video or pick another one.' },
    ],
    disconnect: [
      'Open the account in the Channels tab and tap Disconnect the channel. It leaves the app together with its videos and schedule. What is already published stays on X.',
    ],
  },
  tumblr: {
    name: 'Tumblr',
    summary: 'Post videos with text to the primary blog of your Tumblr account through the Tumblr API.',
    need: [
      'The Auto Post Scheduler app on your phone. Tumblr connects in the app, not in the web studio.',
      'A Tumblr account. Posts go to its primary blog, and that blog must not be private.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose Tumblr under Connections. If you do not see it, tap All networks.',
      'Tumblr opens its sign-in page. Sign in if it asks and allow access.',
      'You come back to the app and the blog shows up in your list.',
    ],
    check: [
      'The app says Channel connected, and the channel under My channels carries the name of your primary blog.',
    ],
    errors: [
      { problem: 'The service did not confirm the connection', fix: 'One known cause: the account has no primary blog we can post to, for example because that blog is private. Make the primary blog public in Tumblr and connect again. If the blog is public, try again in a minute.' },
      { problem: 'The video is larger than Tumblr accepts', fix: 'Tumblr accepts videos up to 500 MB and 10 minutes. Compress or trim the video.' },
      { problem: 'The text does not fit into a post.', fix: 'Each paragraph of the title and description can be up to 4096 characters. Split the long paragraph in two.' },
      { problem: 'Tumblr refused the post because of its daily limit.', fix: 'Tumblr limits how many posts and uploads one account gets in a day. Publish the video the next day.' },
    ],
    disconnect: [
      'Open the blog in the Channels tab and tap Disconnect the channel. It leaves the app together with its videos and schedule. What is already published stays on Tumblr.',
    ],
  },
  discord: {
    name: 'Discord',
    summary: 'Post videos to a Discord channel through a webhook.',
    need: [
      'The Auto Post Scheduler app on your phone. Discord connects in the app, not in the web studio.',
      'A Discord server where you can open Server Settings and create a webhook, and a text channel for the videos.',
      'The link of that webhook. It works like a password: anyone who has it can post to the channel, so the app hides it once you paste it.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose Discord under Connections. If you do not see it, tap All networks.',
      'In Discord, open Server Settings, then Integrations.',
      'Choose Webhooks and tap New Webhook. Pick the channel where videos should go.',
      'Tap Copy Webhook URL, go back to the app, paste the link and tap Connect.',
    ],
    check: [
      'The app says Channel connected, and the channel under My channels carries the name of the webhook.',
    ],
    errors: [
      { problem: 'This webhook link does not work', fix: 'Discord did not recognise this webhook. Copy the link again in Server Settings: Integrations, Webhooks. It starts with https://discord.com/api/webhooks/' },
      { problem: 'Discord needs a new webhook link', fix: 'The webhook was deleted in Discord. Disconnect this channel and connect Discord again with a fresh link from Server Settings.' },
      { problem: 'The video is too large for Discord.', fix: 'A webhook takes files up to 20 MB. We compress a larger video to fit when it is up to 3 minutes long. Compress or trim a longer one before you add it.' },
      { problem: 'The text does not fit into a message.', fix: 'A Discord message holds the title and description together, up to 2000 characters. Shorten the text.' },
    ],
    disconnect: [
      'Open the channel in the Channels tab and tap Disconnect the channel. The webhook itself stays in Discord: to close it for good, delete it in Server Settings, Integrations, Webhooks, or in the channel itself: Edit Channel, Integrations, Webhooks.',
    ],
  },
  wordpress: {
    name: 'WordPress',
    summary: 'Publish videos as posts on your WordPress.com site.',
    need: [
      'The Auto Post Scheduler app on your phone. WordPress connects in the app, not in the web studio.',
      'A site on WordPress.com where you can publish posts and upload files. A private site cannot be connected.',
      'A paid WordPress.com plan with video uploads on that site. Without it WordPress.com refuses the video and the post does not go out.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose WordPress under Connections. If you do not see it, tap All networks.',
      'WordPress.com opens its sign-in page. Sign in, pick the site on the approval screen and approve access.',
      'You come back to the app and the site shows up in your list.',
    ],
    check: [
      'The app says Channel connected, and the channel under My channels carries the name of the site.',
      'One sign-in connects one site. To add another, choose WordPress again and pick that site.',
      'A published post has the title, the video and the description as text.',
    ],
    errors: [
      { problem: 'This WordPress.com plan does not accept videos', fix: 'Your channel is fine. Switch the site to a WordPress.com plan with video uploads and tap Retry.' },
      { problem: 'No supported account was found', fix: 'The site you picked is private, or your role on it may not publish posts or upload files. Pick a site where you can do both and connect again.' },
      { problem: 'The video is larger than WordPress accepts', fix: 'Every site announces its own upload limit, and we check the file against it. Compress the video or pick another one.' },
    ],
    disconnect: [
      'Open the site in the Channels tab and tap Disconnect the channel. It leaves the app together with its videos and schedule. Posts that are already published stay on the site.',
    ],
  },
  blogger: {
    name: 'Blogger',
    summary: 'Publish a text post for every video on your Blogger blog. The video itself is shown from YouTube or by a link.',
    need: [
      'The Auto Post Scheduler app on your phone. Blogger connects in the app, not in the web studio.',
      'A Google account with at least one blog on Blogger.',
      'Blogger does not take video uploads. The post embeds the YouTube player when the same video goes to your YouTube channel through the app, or links to the video on another network. With neither, the post carries a frame of the video.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose Blogger under Connections. If you do not see it, tap All networks.',
      'Google opens its sign-in page. Choose the account that owns the blog and allow access to your Blogger blogs. On the Google sign-in page the app appears as tubeforge.co: TubeForge is the service behind Auto Post Scheduler.',
      'You come back to the app. One sign-in connects every blog of the account, each as a channel of its own.',
    ],
    check: [
      'The app says how many channels were connected, and every blog is listed under My channels.',
      'A published post has the title and description as text, the hashtags as labels and the video as a YouTube player or a link.',
    ],
    errors: [
      { problem: 'This Google account has no blog', fix: 'Create a blog on blogger.com or restore the deleted one, then connect Blogger again.' },
      { problem: 'The post came out with a picture and no video.', fix: 'The same video was not published to YouTube or another network, so there was nothing to embed or link. Schedule the same file to YouTube for about the same time: the Blogger post waits for it for up to 2 hours.' },
      { problem: 'The channel was disconnected', fix: 'Google access to Blogger was removed or no longer covers your blogs. Connect Blogger again and allow access.' },
    ],
    disconnect: [
      'Open the blog in the Channels tab and tap Disconnect the channel. When you disconnect the last blog of the account, we end the access at Google as well. You can also remove it yourself in your Google Account under Third-party apps with account access (security.google.com/settings/security/permissions). In that list, look for the entry whose details mention access to Blogger.',
    ],
  },
  ghost: {
    name: 'Ghost',
    summary: 'Publish videos as posts on your Ghost site.',
    need: [
      'The Auto Post Scheduler app on your phone. Ghost connects in the app, not in the web studio.',
      'A Ghost site that opens over https, and access to its admin.',
      'The Admin API key of a custom integration on that site. The Content API key will not work.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose Ghost under Connections. If you do not see it, tap All networks.',
      'Open your Ghost admin: Settings, then Integrations.',
      'Tap Add custom integration and name it, for example, Auto Post Scheduler.',
      'Copy the API URL into the Site address field and the Admin API key into the key field, then tap Connect.',
    ],
    check: [
      'The app says Channel connected, and the site is listed under My channels.',
      'A post is published at once: the title, the description as text and the video, uploaded to your Ghost site.',
    ],
    errors: [
      { problem: 'No Ghost site was found', fix: 'Check the site address. You can copy it from the API URL field of the integration.' },
      { problem: 'This Admin API key does not work', fix: 'Copy it again in Ghost: Settings, Integrations, your integration, Admin API key. It has two parts joined by a colon.' },
      { problem: 'The Ghost site did not respond', fix: 'Make sure the site opens in a browser and try again.' },
      { problem: 'The video is larger than your Ghost site accepts', fix: 'The upload limit depends on the plan of your Ghost site. Compress the video or pick another one.' },
      { problem: 'Your Ghost site did not accept the video format', fix: 'Ghost takes MP4 and WebM. Save the video as MP4 and upload it again.' },
    ],
    disconnect: [
      'Open the site in the Channels tab and tap Disconnect the channel. The integration stays on your Ghost site until you delete it in Settings, Integrations.',
    ],
  },
  misskey: {
    name: 'Misskey',
    summary: 'Post videos as notes from your account on any Misskey server.',
    need: [
      'The Auto Post Scheduler app on your phone. Misskey connects in the app, not in the web studio.',
      'An account on a Misskey server and the address of that server. It is the end of your full handle: @name@misskey.io.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose Misskey under Connections. If you do not see it, tap All networks.',
      'Enter the server your account is on or pick one under Popular servers. You can paste a profile link or your full handle, the app takes the address from it.',
      'Tap Continue. Sign-in opens on your server: sign in and allow posting.',
      'You come back to the app and the account shows up in your list.',
    ],
    check: [
      'The app says Channel connected, and the account is listed under My channels.',
      'The text and file limits are the ones your server announces. The app checks a video against them when you add it.',
    ],
    errors: [
      { problem: 'This server address does not look right', fix: 'Enter just the server address, for example misskey.io.' },
      { problem: 'No server was found at this address', fix: 'Check the address: the server does not exist or is not responding right now.' },
      { problem: 'This server cannot be connected', fix: 'This address runs a different network or a version that is too old. Check the address or pick a server from the suggestions.' },
      { problem: 'The video is larger than Misskey accepts', fix: 'The limit is set by your server and by your role on it. Compress the video or pick another one.' },
      { problem: 'The text does not fit into a note.', fix: 'Every server sets its own note length, and 3000 characters apply when it does not name one. Shorten the title and description.' },
    ],
    disconnect: [
      'Open the account in the Channels tab and tap Disconnect the channel. Misskey access does not expire by itself: you can also revoke it in your Misskey settings.',
    ],
  },
  pixelfed: {
    name: 'Pixelfed',
    summary: 'Post videos from your account on any Pixelfed server.',
    need: [
      'The Auto Post Scheduler app on your phone. Pixelfed connects in the app, not in the web studio.',
      'An account on a Pixelfed server and the address of that server. It is the end of your full handle: @name@pixelfed.social.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose Pixelfed under Connections. If you do not see it, tap All networks.',
      'Enter the server your account is on or pick one under Popular servers. You can paste a profile link or your full handle, the app takes the address from it.',
      'Tap Continue. Sign-in opens on your server: sign in and allow posting.',
      'You come back to the app and the account shows up in your list.',
    ],
    check: [
      'The app says Channel connected, and the account is listed under My channels.',
      'The text and file limits are the ones your server announces. The app checks a video against them when you add it.',
    ],
    errors: [
      { problem: 'This server address does not look right', fix: 'Enter just the server address, for example pixelfed.social.' },
      { problem: 'No server was found at this address', fix: 'Check the address: the server does not exist or is not responding right now.' },
      { problem: 'This server cannot be connected', fix: 'This address runs a different network or a version that is too old. Check the address or pick a server from the suggestions.' },
      { problem: 'The video is larger than Pixelfed accepts', fix: 'The limit is set by your server. Compress the video or pick another one.' },
      { problem: 'The text does not fit into a post.', fix: 'Every server sets its own caption length, and 2000 characters apply when it does not name one. Shorten the title and description.' },
    ],
    disconnect: [
      'Open the account in the Channels tab and tap Disconnect the channel. It leaves the app together with its videos and schedule. What is already published stays on your server.',
    ],
  },
  viber: {
    name: 'Viber',
    summary: 'Post videos to your Viber channel.',
    need: [
      'The Auto Post Scheduler app on your phone. Viber connects in the app, not in the web studio.',
      'A Viber channel and its token. Only the channel super admin sees Developer Tools and can copy the token.',
      'Videos in MP4, up to 50 MB and 3 minutes. Viber takes nothing larger or longer.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose Viber under Connections. If you do not see it, tap All networks.',
      'Open your channel in Viber and tap its name.',
      'Choose Developer Tools and tap Copy token.',
      'Go back to the app, paste the token and tap Connect.',
    ],
    check: [
      'The app says Channel connected, and the channel is listed under My channels.',
      'A post arrives as two messages: the video first, then the title and description as text, up to 7000 characters.',
    ],
    errors: [
      { problem: 'This Viber token does not work', fix: 'Copy it again in Viber: channel info, Developer Tools, Copy token.' },
      { problem: 'The token must come from the channel super admin', fix: 'Only the super admin can copy the token. Ask them to send it, or open Viber with their account.' },
      { problem: 'This Viber channel is blocked', fix: 'Viber has restricted this channel. Check it in the Viber app.' },
      { problem: 'The video is larger than Viber accepts', fix: 'Viber takes MP4 videos (H.264) up to 50 MB and 3 minutes. Compress or trim the video.' },
      { problem: 'Connect Viber again', fix: 'The token stopped working. Open Channels, pick Viber and paste a fresh token. The channel videos stay in place.' },
    ],
    disconnect: [
      'Open the channel in the Channels tab and tap Disconnect the channel. It leaves the app together with its videos and schedule. What is already published stays in Viber.',
    ],
  },
  line: {
    name: 'LINE',
    summary: 'Send videos to the friends of your LINE Official Account.',
    need: [
      'The Auto Post Scheduler app on your phone. LINE connects in the app, not in the web studio.',
      'A LINE Official Account with the Messaging API. If there is no Messaging API channel, turn it on in LINE Official Account Manager: Settings, Messaging API.',
      'Every post is a broadcast: it goes to all friends of the account, and each friend it reaches uses the monthly message quota of the account.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose LINE under Connections. If you do not see it, tap All networks.',
      'Open LINE Developers and sign in with your LINE account.',
      'Pick the provider and the Messaging API channel of your official account.',
      'On the Messaging API tab, find Channel access token (long-lived), tap Issue and copy the token.',
      'Go back to the app, paste the token and tap Connect.',
    ],
    check: [
      'The app says Channel connected, and the channel under My channels carries the name of your official account.',
      'Friends get the video and then the title and description as text, up to 5000 characters.',
    ],
    errors: [
      { problem: 'This LINE token does not work', fix: 'Issue a new long-lived channel access token in LINE Developers: Messaging API, Channel access token, Issue.' },
      { problem: 'Your LINE messages for this month are used up', fix: 'Your channel is fine. The message limit of your official account renews at the start of the month, or you can raise it with a LINE plan. Then tap Retry.' },
      { problem: 'The video is larger than LINE accepts', fix: 'LINE takes MP4 videos up to 200 MB. Compress the video or pick another one.' },
      { problem: 'Connect LINE again', fix: 'The token was reissued or revoked. Open Channels, pick LINE and paste a fresh token. The channel videos stay in place.' },
    ],
    disconnect: [
      'Open the account in the Channels tab and tap Disconnect the channel. The token itself stays valid in LINE: to retire it, reissue it in LINE Developers.',
    ],
  },
  vk: {
    name: 'VK',
    summary: 'Publish videos with a title and description to the videos of your VK profile.',
    need: [
      'The Auto Post Scheduler app on your phone. VK connects in the app, not in the web studio.',
      'A VK ID account, the one you sign in to VK with. Videos go to your personal profile; communities cannot be connected.',
      'A video in MP4, MOV, M4V or WebM.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose VK under Connections. If you do not see it, tap All networks.',
      'VK ID opens its sign-in page. Sign in if it asks and allow access to your profile and videos. We receive your user ID, first and last name, photo and the device identifier VK ID issues at sign-in.',
      'You come back to the app and the profile shows up in your list under your name.',
    ],
    check: [
      'The app says Channel connected, and the channel under My channels carries your first and last name from VK.',
      'A published video appears among the videos of your profile, open to everyone. No separate post is made on your wall.',
    ],
    errors: [
      { problem: 'Connecting was cancelled', fix: 'The VK ID window closed before access was allowed. Choose VK again and finish signing in.' },
      { problem: 'Publishing permission was not granted', fix: 'VK ID gave access without the permission for videos. Connect again and allow access to your videos.' },
      { problem: 'The channel was disconnected', fix: 'VK no longer accepts our access, for example because the app was removed in VK ID. Reconnect the channel and the video will go out in the next free slot.' },
      { problem: 'The description is over 5000 characters', fix: 'VK allows up to 5000 characters in a video description. Make it shorter.' },
      { problem: 'The platform rejected the video', fix: 'VK did not accept the file. Check the length, the file type and the VK rules, then choose another video.' },
    ],
    disconnect: [
      'Open the profile in the Channels tab and tap Disconnect the channel. It leaves the app together with its videos and schedule, and our access is withdrawn at VK ID as well. What is already published stays on VK.',
    ],
  },
  ok: {
    name: 'OK',
    summary: 'Publish videos with a title and description to the Videos section of your OK profile.',
    need: [
      'The Auto Post Scheduler app on your phone. OK connects in the app, not in the web studio.',
      'An OK account. Videos go to your own profile; groups cannot be connected.',
      'A video file up to 1 GB.',
    ],
    steps: [
      'In the phone app open the Channels tab and choose OK under Connections. If you do not see it, tap All networks.',
      'OK opens its sign-in page. Sign in if it asks and allow access to your profile, long-lived access and video uploads. We receive your OK user ID, name and profile photo.',
      'You come back to the app and the profile shows up in your list under your name.',
    ],
    check: [
      'The app says Channel connected, and the channel under My channels carries your name from OK.',
      'A published video appears in the Videos section of your profile with its title and description, open to everyone.',
    ],
    errors: [
      { problem: 'Connecting was cancelled', fix: 'The OK window closed before access was allowed. Choose OK again and finish signing in.' },
      { problem: 'Publishing permission was not granted', fix: 'OK gave access without the permission for video uploads. Connect again and allow access to your videos. If it happens again, OK may not have opened video uploads for our app yet.' },
      { problem: 'The channel was disconnected', fix: 'OK no longer accepts our access: it was withdrawn at ok.ru/settings/oauth, the OK password was changed, or the channel was not used for 30 days. Reconnect the channel and the video will go out in the next free slot.' },
      { problem: 'The description is over 5000 characters', fix: 'For OK a video description can be up to 5000 characters. Make it shorter.' },
      { problem: 'The video is larger than OK accepts', fix: 'OK accepts files up to 1 GB. Compress the video or pick another one.' },
      { problem: 'OK refused the text.', fix: 'The OK filter did not accept the title or description. Change the text and try again.' },
      { problem: 'OK asks you to confirm your account.', fix: 'OK takes no uploads until you confirm your account there. Open OK, follow its instructions, then tap Retry on the post.' },
    ],
    disconnect: [
      'Open the profile in the Channels tab and tap Disconnect the channel. It leaves the app together with its videos and schedule. What is already published stays on OK. To withdraw our access at OK as well, remove the app at ok.ru/settings/oauth.',
    ],
  },
};
