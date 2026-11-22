// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import * as android from '@/app/autopost/android-download-server';
import { generateMetadata as englishMetadata } from '@/app/autopost/page';
import { generateMetadata as localizedMetadata } from '@/app/autopost/[language]/page';
import { landingMessages, landingMetadata, landingSchema } from '@/app/autopost/landing-content';
import { demoAlternates, isMarketLocale, marketAlternates, marketDemoPath, marketLang, marketLocales, marketPath } from '@/app/autopost/market-locales';
import { demoMetadata } from '@/app/autopost/demo/DemoPage';
import sitemap from '@/app/sitemap';

describe('Auto Post international landing pages', () => {
  it.each(marketLocales)('publishes consistent metadata and visible content for %s', async locale => {
    const url = 'https://tubeforge.co' + marketPath(locale);
    const metadata = landingMetadata(locale);
    const copy = await landingMessages(locale);
    const downloadable = landingMetadata(locale, true);
    expect(downloadable.description).toMatch(/Android/);
    expect(metadata.description).not.toMatch(/Android/);
    for (const available of [true, false]) {
      const seo = landingMetadata(locale, available);
      expect(landingSchema(locale, available).description).toBe(seo.description);
      expect(seo.openGraph?.description).toBe(seo.description);
      expect(seo.twitter?.description).toBe(seo.description);
    }
    expect(metadata.alternates).toEqual({ canonical: url, languages: marketAlternates });
    expect(metadata.openGraph).toMatchObject({ url, description: metadata.description });
    expect(metadata.description).not.toMatch(/TubeForge/i);
    expect(landingSchema(locale)).toMatchObject({ '@id': url, name: copy.hero, inLanguage: marketLang(locale) });
    expect(landingSchema(locale).mainEntity.inLanguage).toEqual(['en','ru','es','pt-BR','de','fr']);
    const demoUrl = 'https://tubeforge.co' + marketDemoPath(locale);
    expect(demoMetadata(locale).alternates).toEqual({ canonical: demoUrl, languages: demoAlternates });
    for (const key of ['hero','intro','workflow','webCta','availability','privacy','manualInstall','installSafari','installFirefox','installClose','androidTest.link',
      'connectBody','trackBody','releaseAnswer','accessQuestion','preview.title','preview.kitchen-2','preview.travel-1','googlePrivacy']) {
      expect(copy[key], locale + '/' + key).toBeTruthy();
    }
    const entries = await sitemap();
    expect(entries.filter(item=>item.url===demoUrl)).toHaveLength(1);
    expect(entries.find(item=>item.url===demoUrl)?.alternates?.languages).toEqual(demoAlternates);
    expect(entries.filter(item => item.url === url)).toHaveLength(1);
    expect(entries.find(item => item.url === url)?.alternates?.languages).toEqual(marketAlternates);
  });

  it.each([false, true])('reflects APK availability in both page routes: %s', async available => {
    const check = vi.spyOn(android, 'hasAndroidDownload').mockResolvedValue(available);
    try {
      expect(await englishMetadata()).toEqual(landingMetadata('en', available));
      expect(await localizedMetadata({ params: Promise.resolve({ language: 'ru' }) })).toEqual(landingMetadata('ru', available));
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
