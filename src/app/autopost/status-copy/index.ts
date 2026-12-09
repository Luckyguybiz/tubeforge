import type { StudioLanguage } from '../market-locales';

export { statusCopy, type StatusCopy } from './copy';
export { changelog, type ChangelogEntry } from './changelog';

export function statusPath(lang: StudioLanguage) {
  return '/autopost/' + lang + '/status';
}

export function changelogPath(lang: StudioLanguage) {
  return '/autopost/' + lang + '/changelog';
}

/** "9 December 2026" in the page language; release days are calendar dates, so UTC keeps them from shifting. */
export function releaseDate(lang: StudioLanguage, day: string) {
  return new Intl.DateTimeFormat(lang === 'pt-br' ? 'pt-BR' : lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z'));
}
