// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { GET } from '@/app/autopost/manifest/[language]/route';
import { marketLang, marketLocales, productName } from '@/app/autopost/market-locales';
import OpenAutopost, { generateMetadata as launchMetadata } from '@/app/autopost/open/page';
import { GET as chooseLanguage } from '@/app/autopost/language/[language]/route';
import StudioPage, { generateMetadata as studioMetadata } from '@/app/autopost/studio/page';

const session = vi.hoisted(() => vi.fn<() => Promise<{user:{id:string}} | null>>(async () => ({user:{id:'scheduled-creator'}})));
vi.mock('@/server/auth', () => ({ auth: session }));
const requestHeaders = vi.hoisted(() => vi.fn(async () => new Headers()));
const savedCookie = vi.hoisted(() => vi.fn<(key: string) => {value:string} | undefined>());
vi.mock('next/headers', async importOriginal => ({
  ...await importOriginal<typeof import('next/headers')>(),
  headers: requestHeaders,
  cookies: async () => ({ get: savedCookie }),
}));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw new Error('redirect ' + url); } }));
const base = JSON.parse(readFileSync('public/autopost/app.webmanifest', 'utf8'));
const manifest = (language: string) => GET(new Request('https://example.com'), { params: Promise.resolve({ language }) });

describe('installed studio', () => {
  it('saves the menu choice on a native navigation before the client has hydrated', async () => {
    const response = await chooseLanguage(new Request('https://tubeforge.co/autopost/language/de'), { params: Promise.resolve({language:'de'}) });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/autopost/de');
    expect(response.headers.get('set-cookie')).toContain('autopost-language=de;');
    expect(response.headers.get('cache-control')).toContain('no-store');
    savedCookie.mockReturnValueOnce({value:'de'});
    session.mockResolvedValueOnce(null);
    const page = await OpenAutopost({searchParams:Promise.resolve({})});
    expect(page.props.page.locale).toBe('de');
  });
  it('does not save a prefetched choice or an unknown language', async () => {
    const req = new Request('https://tubeforge.co/autopost/language/fr', {headers:{'Sec-Purpose':'prefetch'}});
    const preview = await chooseLanguage(req, {params:Promise.resolve({language:'fr'})});
    expect(preview.headers.get('set-cookie')).toBeNull();
    const bad = await chooseLanguage(req, {params:Promise.resolve({language:'unknown'})});
    expect(bad.status).toBe(404);
    expect(bad.headers.get('location')).toBeNull();
  });
  it.each([
    ['ru-KZ,ru;q=0.9,en;q=0.8', 'ru'],
    ['fr-CA,fr;q=0.9', 'fr'],
    ['ja-JP,pt-PT;q=0.8', 'pt-br'],
    ['en;q=0.3, de-DE;q=0.9', 'de'],
    ['fr;q=0, es-MX;q=0.7', 'es'],
    ['kk-KZ', 'kk'],
    ['xx;q=nonsense, es;q=0', 'en'],
  ])('opens the anonymous install in the supported device language for %s', async (header, expected) => {
    session.mockResolvedValueOnce(null);
    requestHeaders.mockResolvedValueOnce(new Headers({ 'accept-language': header }));
    const result = await OpenAutopost({ searchParams: Promise.resolve({}) });
    expect(result.props.page?.locale).toBe(expected);
  });
  it('keeps an explicitly localized install in its selected language', async () => {
    session.mockResolvedValueOnce(null);
    const result = await OpenAutopost({ searchParams: Promise.resolve({ lang: 'pt-br' }) });
    expect(result.props.page.locale).toBe('pt-br');
  });
  it('uses the localized product title on the launch page', async () => {
    requestHeaders.mockResolvedValueOnce(new Headers({ 'accept-language': 'ru-KZ' }));
    expect((await launchMetadata({ searchParams: Promise.resolve({}) })).title.absolute).toBe('Автопостинг видео');
  });
  it('passes a supported browser language as a fallback for a signed-in first launch', async () => {
    requestHeaders.mockResolvedValueOnce(new Headers({ 'accept-language': 'kk-KZ,ru;q=0.9' }));
    await expect(OpenAutopost({ searchParams: Promise.resolve({}) })).rejects.toThrow('redirect /autopost/studio?launchLang=ru');
  });
  it.each([
    ['social_scope_missing', 'social_scope_missing'],
    ['arbitrary-provider-detail', 'provider_error'],
  ])('preserves a safe connection failure after reauthentication: %s', async (reason, expected) => {
    session.mockResolvedValueOnce(null);
    const returned = new URLSearchParams({ view: 'channels', lang: 'ru', status: 'error', reason: expected });
    await expect(StudioPage({ searchParams: Promise.resolve({ view: 'channels', lang: 'ru', status: 'error', reason }) }))
      .rejects.toThrow('redirect /autopost/login?callbackUrl=' + encodeURIComponent('/autopost/studio?' + returned));
  });
  it('uses the localized product name as the workspace tab title', async () => {
    expect((await studioMetadata({ searchParams: Promise.resolve({ lang: 'ru', launchLang: 'de' }) })).title).toEqual({ absolute: 'Автопостинг видео' });
    expect((await studioMetadata({ searchParams: Promise.resolve({}) })).title).toEqual({ absolute: 'Auto Post Scheduler' });
  });
  it.each(marketLocales)('keeps the application identity, icons and launch language for %s', async locale => {
    const response = await manifest(locale);
    expect(response.headers.get('content-type')).toMatch(/application\/manifest\+json/);
    expect(await response.json()).toMatchObject({
      id: base.id, scope: base.scope, icons: base.icons, display: 'standalone',
      lang: marketLang(locale), name: productName(locale), start_url: '/autopost/open?lang=' + locale,
    });
  });
  it.each(['default', ...marketLocales] as const)('describes phone and desktop install previews for %s', async locale => {
    const result = locale === 'default' ? base : await (await manifest(locale)).json();
    const language = locale === 'default' ? 'en' : locale;
    expect(result.categories).toContain('productivity');
    expect(result.shortcuts).toHaveLength(2);
    const [channels, demo] = result.shortcuts;
    expect(channels.name).toBeTruthy();
    expect(demo.name).toBeTruthy();
    const target = new URL(channels.url, 'https://tubeforge.co');
    expect(target.pathname).toBe('/autopost/studio');
    expect(target.searchParams.get('view')).toBe('channels');
    expect(target.searchParams.get('lang')).toBe(['default','kk'].includes(locale) ? null : language);
    expect(demo.url).toBe('/autopost'+(language === 'en' ? '' : '/'+language)+'/demo');
    expect(result.screenshots).toHaveLength(2);
    for (const [index, [name, factor, dimensions]] of [
      ['phone', 'narrow', '780x1620'], ['desktop', 'wide', '1440x900'],
    ].entries()) {
      const entry = result.screenshots[index];
      expect(entry).toMatchObject({
        src: '/autopost/install/' + language + '-' + name + '.png', sizes: dimensions, form_factor: factor, type: 'image/png',
      });
      expect(entry.label).toBeTruthy();
      const png = readFileSync('public' + entry.src);
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20)).toBe(dimensions);
    }
  });
  it('rejects unknown manifest locales', async () => {
    expect((await manifest('constructor')).status).toBe(404);
  });
  it.each([
    ['fr', '/autopost/studio?launchLang=fr'],
    ['pt-br', '/autopost/studio?launchLang=pt-br'],
    ['kk', '/autopost/studio'],
    [undefined, '/autopost/studio'],
    ['https://example.com', '/autopost/studio'],
  ])('opens the signed-in workspace for %s', async (lang, target) => {
    await expect(OpenAutopost({ searchParams: Promise.resolve({ lang }) })).rejects.toThrow('redirect ' + target);
  });
});
