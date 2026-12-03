import { androidDownloadCopy, xiaomiStoreUrl } from './android-download-copy';
import release from './android-build.json';
import type { Metadata } from 'next';
import { PLAN_PRICES, type PaidPlan } from '@/lib/autopost/billing/plans';
import { landingCopy } from './landing-copy';
import { landingMeta } from './landing-model';
import { landingNetworks, type NetworkState } from './landing-networks';
import { marketAlternates, marketLang, marketManifest, marketPath, productName, studioLanguages, type MarketLocale } from './market-locales';

/** Names used by the demo, support and document pages (publicMarketMessages); the landing itself reads landing-copy. */
const searchCopy: Record<MarketLocale, { hero: string; youtubeTerms: string; googlePrivacy: string }> = {
  en: { hero: 'Schedule YouTube videos and Shorts', youtubeTerms: 'YouTube Terms of Service', googlePrivacy: 'Google Privacy Policy' },
  ru: { hero: 'Планируйте видео и Shorts для YouTube', youtubeTerms: 'Условия использования YouTube', googlePrivacy: 'Политика конфиденциальности Google' },
  es: { hero: 'Programa tus vídeos y Shorts de YouTube', youtubeTerms: 'Condiciones del Servicio de YouTube', googlePrivacy: 'Política de Privacidad de Google' },
  'pt-br': { hero: 'Agende seus vídeos e Shorts no YouTube', youtubeTerms: 'Termos de Serviço do YouTube', googlePrivacy: 'Política de Privacidade do Google' },
  de: { hero: 'Plane deine YouTube-Videos und Shorts', youtubeTerms: 'Nutzungsbedingungen von YouTube', googlePrivacy: 'Datenschutzerklärung von Google' },
  fr: { hero: 'Planifiez vos vidéos et Shorts YouTube', youtubeTerms: 'Conditions d’utilisation de YouTube', googlePrivacy: 'Règles de confidentialité de Google' },
  kk: { hero: 'YouTube бейнелері мен Shorts жарияланымдарын жоспарлаңыз', youtubeTerms: 'YouTube қызметін пайдалану шарттары', googlePrivacy: 'Google құпиялылық саясаты' },
};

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
  return { ...messages, ...searchCopy[locale] };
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
  const android = androidDownloadCopy[locale];
  all.availability = android.availability;
  all.releaseAnswer = [android.releaseAnswer, androidDownload && android.apkAnswer, currentStoreName[locale]].filter(Boolean).join(' ');
  return Object.fromEntries(Object.entries(all).filter(([key]) =>
    (!key.startsWith('auth.') && !key.startsWith('help.') && !key.startsWith('androidTest.')) || key === 'androidTest.link'));
}

export function landingMetadata(locale: MarketLocale, networks: NetworkState = landingNetworks()): Metadata {
  const { title, description } = landingMeta(locale, networks);
  const name = productName(locale);
  const url = 'https://tubeforge.co' + marketPath(locale);
  const ogLocale = landingCopy[locale].meta.ogLocale;
  const images = [{ url: '/autopost/share/' + locale + '.jpg', width: 1200, height: 630, alt: name }];
  return {
    title: { absolute: title }, description,
    manifest: marketManifest(locale),
    appleWebApp: { capable: true, title: name, statusBarStyle: 'default' },
    alternates: { canonical: url, languages: marketAlternates },
    openGraph: { type: 'website', url, title, description, siteName: name, locale: ogLocale,
      alternateLocale: Object.values(landingCopy).map(copy => copy.meta.ogLocale).filter(value => value !== ogLocale), images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** Plans as schema.org offers, straight from billing/plans.ts. */
export function planOffers() {
  const amount = (cents: number) => (cents / 100).toFixed(2);
  const paid = (plan: PaidPlan) => (['month', 'year'] as const).map(interval => ({
    '@type': 'Offer', name: (plan === 'SOLO' ? 'Solo' : 'Studio') + (interval === 'month' ? ', monthly' : ', yearly'),
    price: amount(PLAN_PRICES[plan][interval]), priceCurrency: 'USD',
    priceSpecification: { '@type': 'UnitPriceSpecification', price: amount(PLAN_PRICES[plan][interval]), priceCurrency: 'USD',
      billingDuration: interval === 'month' ? 'P1M' : 'P1Y' },
  }));
  return [{ '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'USD' }, ...paid('SOLO'), ...paid('STUDIO')];
}

export function landingSchema(locale: MarketLocale, androidDownload = false, networks: NetworkState = landingNetworks()) {
  const url = 'https://tubeforge.co' + marketPath(locale);
  return {
    '@context': 'https://schema.org', '@type': 'WebPage', '@id': url, url, inLanguage: marketLang(locale),
    name: landingCopy[locale].hero.title, description: landingMeta(locale, networks).description,
    mentions: { '@type': 'MobileApplication', name: productName(locale), operatingSystem: 'Android ' + release.minimumAndroid + '+', softwareVersion: release.version,
      applicationCategory: 'BusinessApplication', inLanguage: studioLanguages.map(marketLang),
      installUrl: xiaomiStoreUrl,
      ...(androidDownload && { downloadUrl: 'https://tubeforge.co/downloads/autopost/' + release.fileName }),
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
    mainEntity: { '@type': 'MobileApplication', name: productName(locale), alternateName: productName(locale === 'ru' ? 'en' : 'ru'),
      operatingSystem: 'iOS', applicationCategory: 'BusinessApplication', inLanguage: studioLanguages.map(marketLang),
      downloadUrl: 'https://apps.apple.com/app/id6835879670', offers: planOffers() },
  };
}
