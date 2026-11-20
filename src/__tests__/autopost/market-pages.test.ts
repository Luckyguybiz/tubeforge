// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { landingMessages, landingMetadata, landingSchema } from '@/app/autopost/landing-content';
import { demoAlternates, isMarketLocale, marketAlternates, marketDemoPath, marketLang, marketLocales, marketPath } from '@/app/autopost/market-locales';
import { demoMetadata } from '@/app/autopost/demo/DemoPage';
import sitemap from '@/app/sitemap';

describe('Auto Post international landing pages', () => {
  it.each(marketLocales)('publishes consistent metadata and visible content for %s', async locale => {
    const url = 'https://tubeforge.co' + marketPath(locale);
    const metadata = landingMetadata(locale);
    const copy = await landingMessages(locale);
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

  it('keeps languages and other product routes distinct', () => {
    expect(isMarketLocale('studio')).toBe(false);
    expect(isMarketLocale('toString')).toBe(false);
    expect(marketAlternates['x-default']).toBe(marketAlternates.en);
    expect(marketAlternates['pt-BR']).toBe('https://tubeforge.co/autopost/pt-br');
  });
});
