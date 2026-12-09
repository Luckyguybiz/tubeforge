import type { StudioLanguage } from '../market-locales';
import { en, ru, type HelpCopy, type HelpNetwork } from './en-ru';
import { es } from './es';
import { ptBr } from './pt-br';
import { de } from './de';
import { fr } from './fr';

export type { HelpCopy, HelpNetwork, HelpGuide } from './en-ru';

/** Guides in the order the studio lists the networks. */
export const helpNetworks: readonly HelpNetwork[] = ['youtube', 'instagram', 'tiktok', 'facebook', 'bluesky', 'threads', 'linkedin'];

export function isHelpNetwork(value: string): value is HelpNetwork {
  return helpNetworks.some(network => network === value);
}

export const helpCopy: Record<StudioLanguage, HelpCopy> = { en, ru, es, 'pt-br': ptBr, de, fr };

export function helpPath(lang: StudioLanguage, network?: HelpNetwork) {
  return '/autopost/' + lang + '/help' + (network ? '/' + network : '');
}
