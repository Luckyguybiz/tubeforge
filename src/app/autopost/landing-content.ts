import type { Metadata } from 'next';
import { marketAlternates, marketLang, marketPath, type MarketLocale } from './market-locales';

const searchCopy = {
  en: ['YouTube Video & Shorts Scheduler', 'Schedule YouTube videos and Shorts', 'Schedule YouTube uploads in your browser or on iPhone. Choose a time for each channel, manage your video queue and track publication with Auto Post Scheduler by TubeForge.', 'YouTube Terms of Service', 'Google Privacy Policy', 'en_US'],
  ru: ['Планировщик видео и Shorts для YouTube', 'Планируйте видео и Shorts для YouTube', 'Планируйте публикации на YouTube с iPhone или из браузера. Автопостинг от TubeForge помогает выбрать время, перенести ролик и проверить статус публикации.', 'Условия использования YouTube', 'Политика конфиденциальности Google', 'ru_RU'],
  es: ['Programador de vídeos y Shorts de YouTube', 'Programa tus vídeos y Shorts de YouTube', 'Programa vídeos de YouTube desde el navegador o el iPhone. Elige el horario de cada canal, cambia fechas y consulta el estado de cada publicación con Auto Post de TubeForge.', 'Condiciones del Servicio de YouTube', 'Política de Privacidad de Google', 'es_ES'],
  'pt-br': ['Agendador de vídeos e Shorts do YouTube', 'Agende seus vídeos e Shorts no YouTube', 'Agende vídeos para o YouTube pelo navegador ou iPhone. Defina horários por canal, reagende seus vídeos e acompanhe cada publicação com o Auto Post da TubeForge.', 'Termos de Serviço do YouTube', 'Política de Privacidade do Google', 'pt_BR'],
  de: ['YouTube-Videos und Shorts planen', 'Plane deine YouTube-Videos und Shorts', 'Plane YouTube-Videos im Browser oder auf dem iPhone. Lege Zeiten pro Kanal fest, verschiebe Videos und verfolge jede Veröffentlichung mit Auto Post von TubeForge.', 'Nutzungsbedingungen von YouTube', 'Datenschutzerklärung von Google', 'de_DE'],
  fr: ['Planificateur de vidéos et de Shorts YouTube', 'Planifiez vos vidéos et Shorts YouTube', 'Programmez vos vidéos YouTube depuis un navigateur ou un iPhone. Choisissez les horaires de chaque chaîne et suivez vos publications avec Auto Post de TubeForge.', 'Conditions d’utilisation de YouTube', 'Règles de confidentialité de Google', 'fr_FR'],
  kk: ['YouTube бейнелері мен Shorts жариялау кестесі', 'YouTube бейнелері мен Shorts жарияланымдарын жоспарлаңыз', 'TubeForge Auto Post арқылы YouTube бейнелерін браузерден немесе iPhone арқылы жоспарлаңыз. Әр арнаның уақытын таңдап, жарияланымның күйін тексеріңіз.', 'YouTube қызметін пайдалану шарттары', 'Google құпиялылық саясаты', 'kk_KZ'],
} as const;

const platformCatalogs = {
  en: () => import('@/locales/en.json'), ru: () => import('@/locales/ru.json'),
  es: () => import('@/locales/es.json'), kk: () => import('@/locales/kk.json'),
};
const marketCatalogs = {
  de: () => import('./market-copy/de.json'), fr: () => import('./market-copy/fr.json'),
  'pt-br': () => import('./market-copy/pt-br.json'),
};

export async function landingMessages(locale: MarketLocale): Promise<Record<string, string>> {
  const local = locale === 'de' || locale === 'fr' || locale === 'pt-br';
  const catalog = local ? (await marketCatalogs[locale]()).default : (await platformCatalogs[locale]()).default;
  const messages: Record<string, string> = {};
  for (const [key, value] of Object.entries(catalog)) {
    if (local) messages[key] = value;
    else if (key.startsWith('autopost.') && !key.startsWith('autopost.help.')) messages[key.slice(9)] = value;
  }
  const [, hero,, youtubeTerms, googlePrivacy] = searchCopy[locale];
  return { ...messages, hero, youtubeTerms, googlePrivacy };
}

export function landingMetadata(locale: MarketLocale): Metadata {
  const [keyword,, description,,, ogLocale] = searchCopy[locale];
  const title = keyword + ' | Auto Post by TubeForge';
  const url = 'https://tubeforge.co' + marketPath(locale);
  const images = [{ url: '/autopost/og.png', width: 1200, height: 630, alt: 'Auto Post Scheduler' }];
  return {
    title: { absolute: title }, description,
    alternates: { canonical: url, languages: marketAlternates },
    openGraph: { type: 'website', url, title, description, siteName: 'TubeForge', locale: ogLocale,
      alternateLocale: Object.values(searchCopy).map(item => item[5]).filter(value => value !== ogLocale), images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export function landingSchema(locale: MarketLocale) {
  const url = 'https://tubeforge.co' + marketPath(locale);
  return {
    '@context': 'https://schema.org', '@type': 'WebPage', '@id': url, url, inLanguage: marketLang(locale),
    name: searchCopy[locale][1], description: searchCopy[locale][2],
    mainEntity: { '@type': 'MobileApplication', name: 'Auto Post Scheduler',
      operatingSystem: 'iOS', applicationCategory: 'BusinessApplication', inLanguage: ['en', 'ru'],
      downloadUrl: 'https://apps.apple.com/app/id6835879670', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
  };
}
