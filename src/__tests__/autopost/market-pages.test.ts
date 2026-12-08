// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import * as android from '@/app/autopost/android-download-server';
import { generateMetadata as englishMetadata } from '@/app/autopost/page';
import { generateMetadata as localizedMetadata } from '@/app/autopost/[language]/page';
import { landingMessages, landingMetadata, landingSchema } from '@/app/autopost/landing-content';
import { landingCopy } from '@/app/autopost/landing-copy';
import { demoAlternates, isMarketLocale, marketAlternates, marketDemoPath, marketLang, marketLocales, marketPath } from '@/app/autopost/market-locales';
import { demoMetadata } from '@/app/autopost/demo/DemoPage';
import sitemap from '@/app/sitemap';

describe('Auto Post international landing pages', () => {
  it.each(marketLocales)('publishes consistent metadata and visible content for %s', async locale => {
    const url = 'https://tubeforge.co' + marketPath(locale);
    const metadata = landingMetadata(locale);
    const copy = await landingMessages(locale);
    expect(metadata.description).toMatch(/Android/);
    for (const available of [true, false]) {
      const seo = metadata;
      const schema = landingSchema(locale, available);
      expect(schema.description).toBe(seo.description);
      expect(schema.mentions).toMatchObject({ installUrl: 'https://play.google.com/store/apps/details?id=co.tubeforge.autopost' });
      expect(Boolean(schema.mentions?.downloadUrl)).toBe(available);
      expect(seo.openGraph?.description).toBe(seo.description);
      expect(seo.twitter?.description).toBe(seo.description);
    }
    expect(metadata.alternates).toEqual({ canonical: url, languages: marketAlternates });
    expect(metadata.openGraph).toMatchObject({ url, description: metadata.description });
    expect(metadata.description).not.toMatch(/TubeForge/i);
    expect(landingSchema(locale)).toMatchObject({ '@id': url, name: landingCopy[locale].hero.title, inLanguage: marketLang(locale) });
    expect(landingSchema(locale).mainEntity.offers.map(offer => offer.price)).toEqual(['0', '12.99', '99.99', '29.99', '239.99']);
    expect(landingSchema(locale).mainEntity.inLanguage).toEqual(['en','ru','es','pt-BR','de','fr']);
    const demoUrl = 'https://tubeforge.co' + marketDemoPath(locale);
    expect(demoMetadata(locale).alternates).toEqual({ canonical: demoUrl, languages: demoAlternates });
    // Lines the new landing still reads from the shared catalogs: footer, Android test link and the web studio install dialog.
    for (const key of ['hero','privacy','terms','support','delete','documents','youtube','youtubeTerms','googlePrivacy','androidTest.link',
      'installWeb','manualInstall','installSafari','installFirefox','installClose','releaseAnswer']) {
      expect(copy[key], locale + '/' + key).toBeTruthy();
    }
    const entries = await sitemap();
    expect(entries.filter(item=>item.url===demoUrl)).toHaveLength(1);
    expect(entries.find(item=>item.url===demoUrl)?.alternates?.languages).toEqual(demoAlternates);
    expect(entries.filter(item => item.url === url)).toHaveLength(1);
    expect(entries.find(item => item.url === url)?.alternates?.languages).toEqual(marketAlternates);
  });

  it('builds store metadata without checking the local APK', async () => {
    const check = vi.spyOn(android, 'hasAndroidDownload');
    try {
      expect(await englishMetadata()).toEqual(landingMetadata('en'));
      expect(await localizedMetadata({ params: Promise.resolve({ language: 'ru' }) })).toEqual(landingMetadata('ru'));
      expect(check).not.toHaveBeenCalled();
    } finally {
      check.mockRestore();
    }
  });

  it('keeps languages and other product routes distinct', () => {
    expect(isMarketLocale('studio')).toBe(false);
    expect(isMarketLocale('toString')).toBe(false);
    expect(marketAlternates['x-default']).toBe(marketAlternates.en);
    expect(marketAlternates['pt-BR']).toBe('https://tubeforge.co/autopost/pt-br');
  });
});
