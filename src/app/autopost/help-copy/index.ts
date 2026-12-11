import type { StudioLanguage } from '../market-locales';
import { en, ru, type AppHelpNetwork, type HelpCopy, type HelpNetwork, type StudioHelpNetwork } from './en-ru';
import { es } from './es';
import { ptBr } from './pt-br';
import { de } from './de';
import { fr } from './fr';

export type { AppHelpNetwork, HelpCopy, HelpNetwork, HelpGuide, StudioHelpNetwork } from './en-ru';

/** Guides of the networks the web studio connects, in the order the studio lists them: the tiles, then the Mastodon and Vimeo blocks. */
export const studioHelpNetworks: readonly StudioHelpNetwork[] = [
  'youtube', 'instagram', 'tiktok', 'facebook', 'bluesky', 'threads', 'linkedin', 'pinterest', 'mastodon', 'vimeo',
];
/** Guides of the networks that connect in the phone app, in the order of the landing. */
export const appHelpNetworks: readonly AppHelpNetwork[] = [
  'telegram', 'x', 'tumblr', 'discord', 'wordpress', 'blogger', 'ghost', 'misskey', 'pixelfed', 'viber', 'line', 'vk', 'ok',
];
export const helpNetworks: readonly HelpNetwork[] = [...studioHelpNetworks, ...appHelpNetworks];

export function isHelpNetwork(value: string): value is HelpNetwork {
  return helpNetworks.some(network => network === value);
}

export function isAppHelpNetwork(value: string): value is AppHelpNetwork {
  return appHelpNetworks.some(network => network === value);
}

/**
 * Where the connect button of a guide leads: the studio for the networks it connects, the phone app for the rest.
 * Telegram is in both, and its guide says so. A test keeps this in step with the web gates of the landing catalog.
 */
export function connectsInStudio(network: HelpNetwork) {
  return !isAppHelpNetwork(network) || network === 'telegram';
}

export const helpCopy: Record<StudioLanguage, HelpCopy> = { en, ru, es, 'pt-br': ptBr, de, fr };

export function helpPath(lang: StudioLanguage, network?: HelpNetwork) {
  return '/autopost/' + lang + '/help' + (network ? '/' + network : '');
}
