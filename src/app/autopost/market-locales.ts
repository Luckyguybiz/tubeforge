export const marketLabels = {
  en: 'English', ru: 'Русский', es: 'Español', 'pt-br': 'Português (Brasil)',
  de: 'Deutsch', fr: 'Français', kk: 'Қазақша',
} as const;
export type MarketLocale = keyof typeof marketLabels;
export const instagramDataController: Record<MarketLocale, string> = {
  en: 'Britikov Group, Inc. is responsible for the Instagram account data you share with Auto Post Scheduler.',
  ru: 'За обработку данных аккаунта Instagram, которые вы передаёте приложению «Автопостинг видео», отвечает Britikov Group, Inc.',
  es: 'Britikov Group, Inc. es responsable de los datos de Instagram que compartes con Auto Post Scheduler.',
  'pt-br': 'A Britikov Group, Inc. é responsável pelos dados do Instagram que você compartilha com o Auto Post Scheduler.',
  de: 'Britikov Group, Inc. ist für die Daten verantwortlich, die du aus deinem Instagram-Konto mit Auto Post Scheduler teilst.',
  fr: 'Britikov Group, Inc. est responsable des données Instagram que vous partagez avec Auto Post Scheduler.',
  kk: 'Auto Post Scheduler қолданбасына берген Instagram аккаунтыңыздың деректерін өңдеуге Britikov Group, Inc. жауапты.',
};
export const marketLocales = Object.keys(marketLabels) as MarketLocale[];
export const isMarketLocale = (value: string): value is MarketLocale => Object.hasOwn(marketLabels, value);
export const marketLang = (locale: MarketLocale) => locale === 'pt-br' ? 'pt-BR' : locale;
export const productName = (locale: MarketLocale = 'en') => locale === 'ru' ? 'Автопостинг видео' : 'Auto Post Scheduler';
export const marketPath = (locale: MarketLocale) => locale === 'en' ? '/autopost' : '/autopost/' + locale;
export const marketDemoPath = (locale: MarketLocale) => marketPath(locale) + '/demo';
export const demoLinkText: Record<MarketLocale, string> = {
  en: 'Try the demo', ru: 'Попробовать демо', es: 'Probar la demo', 'pt-br': 'Experimentar a demonstração',
  de: 'Demo ausprobieren', fr: 'Essayer la démo', kk: 'Демоны ашу',
};
export const demoAlternates = Object.fromEntries([
  ...marketLocales.map(locale => [marketLang(locale), 'https://tubeforge.co' + marketDemoPath(locale)]),
  ['x-default', 'https://tubeforge.co/autopost/demo'],
]);
export const marketManifest = (locale: MarketLocale) => locale === 'en' ? '/autopost/app.webmanifest' : '/autopost/manifest/' + locale;
export const marketAlternates = Object.fromEntries([
  ...marketLocales.map(locale => [marketLang(locale), 'https://tubeforge.co' + marketPath(locale)]),
  ['x-default', 'https://tubeforge.co/autopost'],
]);

export type StudioLanguage = Exclude<MarketLocale, 'kk'>;
export const studioLanguages = marketLocales.filter((code): code is StudioLanguage => code !== 'kk');
export function isStudioLanguage(value: string | null): value is StudioLanguage {
  return value !== null && value !== 'kk' && isMarketLocale(value);
}

export const legalDocuments = ['privacy', 'terms', 'delete-account'] as const;
export type ProductDocument = typeof legalDocuments[number];
export function productDocumentPath(lang: MarketLocale, doc: ProductDocument) {
  if (lang === 'kk') return doc === 'delete-account' ? '/delete-account' : '/' + doc + '#autopost';
  return '/autopost/' + lang + '/' + doc;
}

export const productDescriptor: Record<MarketLocale, string> = {
  "en": "Video scheduler",
  "ru": "Автопостинг видео",
  "es": "Programador de vídeos",
  "pt-br": "Agendador de vídeos",
  "de": "Videoplaner",
  "fr": "Planificateur vidéo",
  "kk": "Бейне жариялау кестесі"
};
