import { androidDownloadCopy } from './android-download-copy';
import release from './android-build.json';
import type { Metadata } from 'next';
import { marketAlternates, marketLang, marketManifest, marketPath, productName, studioLanguages, type MarketLocale } from './market-locales';

const searchCopy = {
  en: ['YouTube Video & Shorts Scheduler', 'Schedule YouTube videos and Shorts', (android: boolean) => `Schedule YouTube videos and Shorts ${android ? 'from Android, iPhone or your browser' : 'from your browser or iPhone'}. Set a time for each channel, move a video in your queue, and check its publishing status.`, 'YouTube Terms of Service', 'Google Privacy Policy', 'en_US'],
  ru: ['Планировщик видео и Shorts для YouTube', 'Планируйте видео и Shorts для YouTube', (android: boolean) => `Планируйте публикации на YouTube ${android ? 'с Android, iPhone или из браузера' : 'с iPhone или из браузера'}. Приложение помогает выбрать время, перенести ролик и проверить статус публикации.`, 'Условия использования YouTube', 'Политика конфиденциальности Google', 'ru_RU'],
  es: ['Programador de vídeos y Shorts de YouTube', 'Programa tus vídeos y Shorts de YouTube', (android: boolean) => `Programa vídeos y Shorts de YouTube ${android ? 'desde Android, iPhone o el navegador' : 'desde el navegador o el iPhone'}. Elige un horario por canal, cambia la fecha de un vídeo y consulta su estado.`, 'Condiciones del Servicio de YouTube', 'Política de Privacidad de Google', 'es_ES'],
  'pt-br': ['Agendador de vídeos e Shorts do YouTube', 'Agende seus vídeos e Shorts no YouTube', (android: boolean) => `Agende vídeos e Shorts do YouTube ${android ? 'pelo Android, iPhone ou navegador' : 'pelo navegador ou iPhone'}. Escolha um horário por canal, reagende um vídeo e acompanhe a publicação.`, 'Termos de Serviço do YouTube', 'Política de Privacidade do Google', 'pt_BR'],
  de: ['YouTube-Videos und Shorts planen', 'Plane deine YouTube-Videos und Shorts', (android: boolean) => `Plane YouTube-Videos und Shorts ${android ? 'auf Android, auf dem iPhone oder im Browser' : 'im Browser oder auf dem iPhone'}. Lege Zeiten pro Kanal fest, verschiebe Videos und prüfe den Status deiner Veröffentlichungen.`, 'Nutzungsbedingungen von YouTube', 'Datenschutzerklärung von Google', 'de_DE'],
  fr: ['Planificateur de vidéos et de Shorts YouTube', 'Planifiez vos vidéos et Shorts YouTube', (android: boolean) => `Planifiez vos vidéos et Shorts YouTube ${android ? 'sur Android, iPhone ou le Web' : 'depuis un navigateur ou un iPhone'}. Choisissez un horaire par chaîne, déplacez une vidéo et suivez sa publication.`, 'Conditions d’utilisation de YouTube', 'Règles de confidentialité de Google', 'fr_FR'],
  kk: ['YouTube бейнелері мен Shorts жариялау кестесі', 'YouTube бейнелері мен Shorts жарияланымдарын жоспарлаңыз', (android: boolean) => `Auto Post Scheduler арқылы YouTube бейнелерін ${android ? 'Android, iPhone немесе браузер арқылы' : 'браузерден немесе iPhone арқылы'} жоспарлаңыз. Әр арнаның уақытын таңдап, жарияланымның күйін тексеріңіз.`, 'YouTube қызметін пайдалану шарттары', 'Google құпиялылық саясаты', 'kk_KZ'],
} as const;

const platformCatalogs = {
  en: () => import('@/locales/en.json'), ru: () => import('@/locales/ru.json'),
  es: () => import('@/locales/es.json'), kk: () => import('@/locales/kk.json'),
};
const marketCatalogs = {
  de: () => import('./market-copy/de.json'), fr: () => import('./market-copy/fr.json'),
  'pt-br': () => import('./market-copy/pt-br.json'),
};

export async function publicMarketMessages(locale: MarketLocale): Promise<Record<string, string>> {
  const local = locale === 'de' || locale === 'fr' || locale === 'pt-br';
  const catalog = local ? (await marketCatalogs[locale]()).default : (await platformCatalogs[locale]()).default;
  const messages: Record<string, string> = {};
  for (const [key, value] of Object.entries(catalog)) {
    if (local) messages[key] = value;
    else if (key.startsWith('autopost.')) messages[key.slice(9)] = value;
  }
  const [, hero,, youtubeTerms, googlePrivacy] = searchCopy[locale];
  return { ...messages, hero, youtubeTerms, googlePrivacy };
}

const currentStoreName: Record<MarketLocale,string> = {
  en: 'The current App Store listing is called Auto Post Scheduler and lists Nikita Britikov as the seller.',
  ru: 'В App Store приложение называется «Автопостинг видео». Продавец: Nikita Britikov.',
  es: 'La ficha actual del App Store se llama Auto Post Scheduler. El vendedor es Nikita Britikov.',
  de: 'Der aktuelle App-Store-Eintrag heißt Auto Post Scheduler. Als Anbieter ist Nikita Britikov angegeben.',
  fr: 'La fiche actuelle de l’App Store porte le nom Auto Post Scheduler. Le vendeur est Nikita Britikov.',
  'pt-br': 'A página atual na App Store se chama Auto Post Scheduler. O vendedor é Nikita Britikov.',
  kk: 'App Store дүкеніндегі қазіргі атауы Auto Post Scheduler. Сатушысы: Nikita Britikov.',
};

export async function landingMessages(locale: MarketLocale, androidDownload = false): Promise<Record<string, string>> {
  const all = { ...await publicMarketMessages(locale) };
  if (androidDownload) {
    all.availability = androidDownloadCopy[locale].availability;
    all.releaseAnswer = androidDownloadCopy[locale].releaseAnswer;
  }
  all.releaseAnswer += ' ' + currentStoreName[locale];
  return Object.fromEntries(Object.entries(all).filter(([key]) =>
    (!key.startsWith('auth.') && !key.startsWith('help.') && !key.startsWith('androidTest.')) || key === 'androidTest.link'));
}

export function landingMetadata(locale: MarketLocale, androidDownload = false): Metadata {
  const [keyword,, describe,,, ogLocale] = searchCopy[locale];
  const description = describe(androidDownload);
  const name = productName(locale);
  const title = keyword + ' | ' + name;
  const url = 'https://tubeforge.co' + marketPath(locale);
  const images = [{ url: '/autopost/share/' + locale + '.jpg', width: 1200, height: 630, alt: name }];
  return {
    title: { absolute: title }, description,
    manifest: marketManifest(locale),
    appleWebApp: { capable: true, title: name, statusBarStyle: 'default' },
    alternates: { canonical: url, languages: marketAlternates },
    openGraph: { type: 'website', url, title, description, siteName: name, locale: ogLocale,
      alternateLocale: Object.values(searchCopy).map(item => item[5]).filter(value => value !== ogLocale), images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export function landingSchema(locale: MarketLocale, androidDownload = false) {
  const url = 'https://tubeforge.co' + marketPath(locale);
  return {
    '@context': 'https://schema.org', '@type': 'WebPage', '@id': url, url, inLanguage: marketLang(locale),
    name: searchCopy[locale][1], description: searchCopy[locale][2](androidDownload),
    ...(androidDownload && { mentions: { '@type': 'MobileApplication', name: productName(locale), operatingSystem: 'Android ' + release.minimumAndroid + '+', softwareVersion: release.version,
      applicationCategory: 'BusinessApplication', inLanguage: studioLanguages.map(marketLang),
      downloadUrl: 'https://tubeforge.co/downloads/autopost/' + release.fileName, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } } }),
    mainEntity: { '@type': 'MobileApplication', name: productName(locale), alternateName: productName(locale === 'ru' ? 'en' : 'ru'),
      operatingSystem: 'iOS', applicationCategory: 'BusinessApplication', inLanguage: studioLanguages.map(marketLang),
      downloadUrl: 'https://apps.apple.com/app/id6835879670', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
  };
}
