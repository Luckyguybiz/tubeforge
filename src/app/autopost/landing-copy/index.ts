import type { MarketLocale } from '../market-locales';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { kk } from './kk';
import { ptBr } from './pt-br';
import { ru } from './ru';
import type { LandingCopy } from './types';

export type { LandingCopy, Plural } from './types';

/** Landing copy by language. RU and EN are the masters from docs/research/2026-12-03-landing-brief.md. */
export const landingCopy: Record<MarketLocale, LandingCopy> = { en, ru, es, 'pt-br': ptBr, de, fr, kk };
