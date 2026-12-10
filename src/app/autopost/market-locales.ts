export const marketLabels = {
  en: 'English', ru: 'Русский', es: 'Español', 'pt-br': 'Português (Brasil)',
  de: 'Deutsch', fr: 'Français', kk: 'Қазақша',
} as const;
export type MarketLocale = keyof typeof marketLabels;
/** Legal operator of the product, shown in the footer and on every legal page. */
export const companyOperator: Record<MarketLocale, string> = {
  en: 'Auto Post Scheduler is operated by Britikov Group, Inc., a Delaware corporation · 1111B S Governors Ave, STE 39182, Dover, DE 19904, USA · support@tubeforge.co',
  ru: '«Автопостинг видео» управляет Britikov Group, Inc., корпорация штата Делавэр · 1111B S Governors Ave, STE 39182, Dover, DE 19904, США · support@tubeforge.co',
  es: 'Auto Post Scheduler es operado por Britikov Group, Inc., una sociedad de Delaware · 1111B S Governors Ave, STE 39182, Dover, DE 19904, EE. UU. · support@tubeforge.co',
  'pt-br': 'O Auto Post Scheduler é operado pela Britikov Group, Inc., uma empresa de Delaware · 1111B S Governors Ave, STE 39182, Dover, DE 19904, EUA · support@tubeforge.co',
  de: 'Auto Post Scheduler wird von der Britikov Group, Inc. betrieben, einer Gesellschaft aus Delaware · 1111B S Governors Ave, STE 39182, Dover, DE 19904, USA · support@tubeforge.co',
  fr: 'Auto Post Scheduler est exploité par Britikov Group, Inc., une société du Delaware · 1111B S Governors Ave, STE 39182, Dover, DE 19904, États-Unis · support@tubeforge.co',
  kk: 'Auto Post Scheduler қолданбасын Britikov Group, Inc. (Делавэр штатының корпорациясы) басқарады · 1111B S Governors Ave, STE 39182, Dover, DE 19904, АҚШ · support@tubeforge.co',
};
export const instagramDataController: Record<MarketLocale, string> = {
  en: 'Britikov Group, Inc. is responsible for the Instagram account data you share with Auto Post Scheduler.',
  ru: 'За обработку данных аккаунта Instagram, которые вы передаёте приложению «Автопостинг видео», отвечает Britikov Group, Inc.',
  es: 'Britikov Group, Inc. es responsable de los datos de Instagram que compartes con Auto Post Scheduler.',
  'pt-br': 'A Britikov Group, Inc. é responsável pelos dados do Instagram que você compartilha com o Auto Post Scheduler.',
  de: 'Britikov Group, Inc. ist für die Daten verantwortlich, die du aus deinem Instagram-Konto mit Auto Post Scheduler teilst.',
  fr: 'Britikov Group, Inc. est responsable des données Instagram que vous partagez avec Auto Post Scheduler.',
  kk: 'Auto Post Scheduler қолданбасына берген Instagram аккаунтыңыздың деректерін өңдеуге Britikov Group, Inc. жауапты.',
};
/** Shown in the landing, help and legal footers. */
export const independenceNote: Record<MarketLocale, string> = {
  en: 'Auto Post Scheduler is independent and not affiliated with or endorsed by the networks it works with; names and logos belong to their owners.',
  ru: '«Автопостинг видео» не связан с сетями, с которыми работает, и не одобрен ими: это независимый сервис. Названия и логотипы принадлежат их владельцам.',
  es: 'Auto Post Scheduler es independiente y no está afiliado a las redes con las que funciona ni cuenta con su respaldo; los nombres y logotipos pertenecen a sus propietarios.',
  'pt-br': 'O Auto Post Scheduler é independente e não é afiliado às redes com que funciona nem endossado por elas; os nomes e logotipos pertencem aos seus donos.',
  de: 'Auto Post Scheduler ist unabhängig und weder mit den Netzwerken verbunden, mit denen es arbeitet, noch von ihnen gebilligt; Namen und Logos gehören ihren Inhabern.',
  fr: 'Auto Post Scheduler est indépendant et n’est ni affilié aux réseaux avec lesquels il fonctionne ni approuvé par eux ; les noms et logos appartiennent à leurs propriétaires.',
  kk: 'Auto Post Scheduler тәуелсіз қызмет: ол жұмыс істейтін желілермен байланысты емес және олар оны мақұлдамаған. Атаулар мен логотиптер олардың иелеріне тиесілі.',
};
/** Footer names of the privacy policy and the terms, the same as in the landing documents list. */
export const documentLabels: Record<MarketLocale, { privacy: string; terms: string }> = {
  en: { privacy: 'Privacy', terms: 'Terms' },
  ru: { privacy: 'Конфиденциальность', terms: 'Условия' },
  es: { privacy: 'Privacidad', terms: 'Condiciones' },
  'pt-br': { privacy: 'Privacidade', terms: 'Termos de uso' },
  de: { privacy: 'Datenschutz', terms: 'Nutzungsbedingungen' },
  fr: { privacy: 'Confidentialité', terms: 'Conditions d’utilisation' },
  kk: { privacy: 'Құпиялық', terms: 'Шарттар' },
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
