import { isMarketLocale, marketLocales, studioLanguages, type MarketLocale } from './market-locales';

export function deviceLanguage(header: string | null, studio: boolean): MarketLocale | undefined {
  const supported: readonly MarketLocale[] = studio ? studioLanguages : marketLocales;
  const choices = (header ?? '').split(',').flatMap(part => {
    const match = /^\s*(\*|[a-z]{1,8}(?:-[a-z0-9]{1,8})*)(?:\s*;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/i.exec(part);
    if (!match) return [];
    const primary = match[1].toLowerCase().split('-')[0];
    return [{ locale: primary === 'pt' ? 'pt-br' : primary, weight: Number(match[2] ?? 1) }];
  }).sort((a, b) => b.weight - a.weight);
  for (const choice of choices) {
    if (choice.weight === 0) continue;
    const locale = choice.locale === '*'
      ? supported.find(value => !choices.some(item => item.locale === value))
      : supported.find(value => value === choice.locale);
    if (locale) return locale;
  }
}

export function savedLanguage(): MarketLocale | undefined {
  try {
    const app = localStorage.getItem('autopost-language');
    if (app && isMarketLocale(app)) return app;
    const platform = JSON.parse(localStorage.getItem('tf-locale') ?? 'null')?.state?.locale;
    if (typeof platform === 'string' && isMarketLocale(platform)) return platform;
  } catch { /* Private browsing can disable storage. */ }
}

export function rememberLanguage(locale: MarketLocale) {
  try { localStorage.setItem('autopost-language', locale); } catch { /* The selected URL still works. */ }
}
