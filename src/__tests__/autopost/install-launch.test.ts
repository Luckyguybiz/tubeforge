// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { GET } from '@/app/autopost/manifest/[language]/route';
import { marketLang, marketLocales, productName } from '@/app/autopost/market-locales';
import OpenAutopost from '@/app/autopost/open/page';
import { generateMetadata as studioMetadata } from '@/app/autopost/studio/page';

vi.mock('@/server/auth', () => ({ auth: async () => ({ user: { id: 'scheduled-creator' } }) }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw new Error('redirect ' + url); } }));
const base = JSON.parse(readFileSync('public/autopost/app.webmanifest', 'utf8'));
const manifest = (language: string) => GET(new Request('https://example.com'), { params: Promise.resolve({ language }) });

describe('installed studio', () => {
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
