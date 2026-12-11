import {
  bloggerConfig, blueskyEnabled, discordEnabled, mastodonAppEnabled, mastodonStudioConfig, misskeyEnabled, openNetworkEnabled, pixelfedEnabled,
  smugmugConfig, socialEnabled, studioGrantConfig, studioSocialEnabled, tokenNetworkEnabled, tumblrConfig, vkConfig, okConfig, wordpressConfig, xConfig,
} from '@/lib/autopost/social/config';
import { telegramStudioConfig } from '@/lib/autopost/social/telegram';

/**
 * The iPhone app in the App Store (1.2.6, approved in December 2026) publishes to every network open on the server and
 * has one upload for several channels, batch upload, a caption per network and statistics. The landing counts the phone
 * networks as working and shows those features. Set this back to false only if the live iPhone version loses them.
 */
export const iosAllNetworks = true;

export type LandingNetwork =
  | 'youtube' | 'telegram' | 'x' | 'linkedin' | 'bluesky' | 'mastodon' | 'tumblr' | 'discord' | 'wordpress' | 'blogger' | 'ghost'
  | 'misskey' | 'pixelfed' | 'viber' | 'line'
  | 'tiktok' | 'instagram' | 'threads' | 'facebook' | 'pinterest' | 'vimeo' | 'vk' | 'ok' | 'smugmug' | 'nostr' | 'peertube' | 'lemmy';

type Gate = (visitor: string) => boolean;
interface Entry {
  id: LandingNetwork;
  name: string;
  /** The web studio at /autopost/studio connects and publishes to it. */
  web?: Gate;
  /** The phone app connects it (server side gate of /api/v1/mobile/platforms). */
  app?: Gate;
  /** The phone app version live in the App Store already has it. */
  liveApp?: boolean;
  /** Closed to the public until access on the network side opens; the landing calls it "not open yet" without a reason. */
  review?: boolean;
}

/** Display order: the networks people ask for first. */
const catalog: Entry[] = [
  { id: 'youtube', name: 'YouTube', web: () => true, app: () => true, liveApp: true },
  { id: 'telegram', name: 'Telegram', web: v => telegramStudioConfig(v) !== null, app: v => telegramStudioConfig(v) !== null, liveApp: true },
  { id: 'x', name: 'X', app: v => xConfig(v) !== null },
  { id: 'linkedin', name: 'LinkedIn', web: v => studioGrantConfig('linkedin', v) !== null, app: v => studioGrantConfig('linkedin', v) !== null },
  { id: 'bluesky', name: 'Bluesky', web: blueskyEnabled, app: blueskyEnabled },
  { id: 'mastodon', name: 'Mastodon', web: v => mastodonStudioConfig(v) !== null, app: mastodonAppEnabled },
  { id: 'tumblr', name: 'Tumblr', app: v => tumblrConfig(v) !== null },
  { id: 'discord', name: 'Discord', app: discordEnabled },
  { id: 'wordpress', name: 'WordPress', app: v => wordpressConfig(v) !== null },
  { id: 'blogger', name: 'Blogger', app: v => bloggerConfig(v) !== null },
  { id: 'ghost', name: 'Ghost', app: v => tokenNetworkEnabled('ghost', v) },
  { id: 'misskey', name: 'Misskey', app: misskeyEnabled },
  { id: 'pixelfed', name: 'Pixelfed', app: pixelfedEnabled },
  { id: 'viber', name: 'Viber', app: v => tokenNetworkEnabled('viber', v) },
  { id: 'line', name: 'LINE', app: v => tokenNetworkEnabled('line', v) },
  { id: 'tiktok', name: 'TikTok', web: v => studioSocialEnabled('tiktok', v), app: v => socialEnabled('tiktok', v), review: true },
  { id: 'instagram', name: 'Instagram', web: v => studioSocialEnabled('instagram', v), app: v => socialEnabled('instagram', v), review: true },
  { id: 'threads', name: 'Threads', web: v => studioGrantConfig('threads', v) !== null, app: v => studioGrantConfig('threads', v) !== null, review: true },
  { id: 'facebook', name: 'Facebook', web: v => studioSocialEnabled('facebook', v), app: v => socialEnabled('facebook', v), review: true },
  { id: 'pinterest', name: 'Pinterest', web: v => studioGrantConfig('pinterest', v) !== null, app: v => studioGrantConfig('pinterest', v) !== null, review: true },
  { id: 'vimeo', name: 'Vimeo', web: v => studioGrantConfig('vimeo', v) !== null, review: true },
  { id: 'vk', name: 'VK', app: v => vkConfig(v) !== null, review: true },
  { id: 'ok', name: 'OK', app: v => okConfig(v) !== null, review: true },
  { id: 'smugmug', name: 'SmugMug', app: v => smugmugConfig(v) !== null },
  { id: 'nostr', name: 'Nostr', app: v => openNetworkEnabled('nostr', v) },
  { id: 'peertube', name: 'PeerTube', app: v => openNetworkEnabled('peertube', v) },
  { id: 'lemmy', name: 'Lemmy', app: v => openNetworkEnabled('lemmy', v) },
];

/**
 * A signed-out visitor: never one of AUTOPOST_SOCIAL_TEST_USER_IDS, so only the AUTOPOST_<NETWORK>_PUBLIC flags (and the
 * credentials the same gates need) open a network here. Tester access never shows up on the landing.
 */
const visitor = 'landing:public-visitor';

export interface NetworkItem { id: LandingNetwork; name: string; web: boolean; app: boolean; review: boolean }
export interface NetworkState {
  /** Anyone can connect and publish today, in the web studio or the live iPhone app. */
  live: NetworkItem[];
  /** Open on the server, arriving with the iPhone update in Apple review (empty once iosAllNetworks is true). */
  update: NetworkItem[];
  /** Code exists, the public flag is closed. */
  soon: NetworkItem[];
  /** Live networks the web studio publishes to. */
  web: NetworkItem[];
  /** Live networks the iPhone app publishes to. */
  phone: NetworkItem[];
  /** iPhone 1.2.6 features (batch upload, caption per network) are live. */
  appUpdateLive: boolean;
}

/** Read on every render: a flag changed with `pm2 restart --update-env` shows up without a rebuild. */
export function landingNetworks(allNetworksOnPhone = iosAllNetworks): NetworkState {
  const state: NetworkState = { live: [], update: [], soon: [], web: [], phone: [], appUpdateLive: allNetworksOnPhone };
  for (const entry of catalog) {
    const web = entry.web?.(visitor) ?? false;
    const app = entry.app?.(visitor) ?? false;
    const phone = app && (entry.liveApp === true || allNetworksOnPhone);
    const item: NetworkItem = { id: entry.id, name: entry.name, web, app: phone, review: entry.review === true };
    if (web || phone) {
      state.live.push(item);
      if (web) state.web.push(item);
      if (phone) state.phone.push(item);
    } else if (app) state.update.push(item);
    else state.soon.push(item);
  }
  return state;
}
