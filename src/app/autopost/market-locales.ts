export const marketLabels = {
  en: 'English', ru: 'Русский', es: 'Español', 'pt-br': 'Português (Brasil)',
  de: 'Deutsch', fr: 'Français', kk: 'Қазақша',
} as const;
export type MarketLocale = keyof typeof marketLabels;
export const marketLocales = Object.keys(marketLabels) as MarketLocale[];
export const isMarketLocale = (value: string): value is MarketLocale => Object.hasOwn(marketLabels, value);
export const marketLang = (locale: MarketLocale) => locale === 'pt-br' ? 'pt-BR' : locale;
export const marketPath = (locale: MarketLocale) => locale === 'en' ? '/autopost' : '/autopost/' + locale;
export const marketAlternates = Object.fromEntries([
  ...marketLocales.map(locale => [marketLang(locale), 'https://tubeforge.co' + marketPath(locale)]),
  ['x-default', 'https://tubeforge.co/autopost'],
]);
