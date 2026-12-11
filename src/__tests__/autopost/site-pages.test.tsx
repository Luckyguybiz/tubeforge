/**
 * Site pages audit, December 2026: what a guest gets on a mistyped address, where the old status page went, how long
 * a browser may show a stale copy of a page rebuilt every 300 s, the shared footer of the product pages and the
 * picture shared with links.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import middleware from '@/middleware';
import sitemap from '@/app/sitemap';
import nextConfig from '../../../next.config';
import { SIGNED_IN_SECTIONS, isSignedInPage } from '@/lib/signed-in-pages';
import { helpCopy, helpNetworks } from '@/app/autopost/help-copy';
import { HelpShell, NetworkIcon, SupportLead, supportEmail } from '@/app/autopost/help-copy/HelpShell';
import { nameOnlyNetworks } from '@/app/autopost/NetworkMark';
import { marketLabels, productDocumentPath, studioLanguages } from '@/app/autopost/market-locales';

const root = process.cwd();
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const dirs = (path: string) => readdirSync(path).filter(name => statSync(join(path, name)).isDirectory());

describe('signed-in pages', () => {
  it('lists every section of the signed-in app and the pages that read a session outside it', () => {
    const app = dirs(join(root, 'src/app/(app)'));
    expect([...SIGNED_IN_SECTIONS].sort()).toEqual([...app, 'dev', 'profile', 'share'].sort());
  });

  it('matches a section and its sub-pages only', () => {
    expect(isSignedInPage('/dashboard')).toBe(true);
    expect(isSignedInPage('/publish/calendar')).toBe(true);
    expect(isSignedInPage('/dashboards')).toBe(false);
    expect(isSignedInPage('/no-such-page')).toBe(false);
  });

  it('answers a mistyped address with the 404 page instead of the login form', () => {
    for (const path of ['/no-such-page', '/autopost-studio', '/pricing-old/x']) {
      const response = middleware(new NextRequest('https://tubeforge.co' + path));
      expect(response.headers.get('location'), path).toBeNull();
      expect(response.headers.get('x-middleware-next'), path).toBe('1');
    }
  });

  it('still sends a guest from a signed-in page to the login page, and API calls get 401', async () => {
    expect(middleware(new NextRequest('https://tubeforge.co/settings')).headers.get('location')).toContain('/login?callbackUrl=');
    expect(middleware(new NextRequest('https://tubeforge.co/profile/abc')).headers.get('location')).toContain('/login?callbackUrl=');
    expect(middleware(new NextRequest('https://tubeforge.co/api/user/settings')).status).toBe(401);
  });
});

describe('old status page', () => {
  it('sends /status to the Auto Post status page for good', () => {
    const response = middleware(new NextRequest('https://tubeforge.co/status'));
    expect(response.status).toBe(301);
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/autopost/en/status');
  });

  it('leaves /status and the unreleased tools out of the sitemap', () => {
    const paths = sitemap().map(entry => new URL(entry.url).pathname);
    expect(paths).not.toContain('/status');
    expect(paths).not.toContain('/ai-thumbnails');
    for (const tool of ['speech-enhancer', 'veo3-generator', 'autoclip', 'face-swap', 'fake-texts', 'voice-changer']) {
      expect(paths).not.toContain('/tools/' + tool);
    }
    expect(paths).toContain('/autopost/en/status');
  });

  it('lists only pages a guest can open: no studio tools and no gallery of signed-in projects', () => {
    const paths = sitemap().map(entry => new URL(entry.url).pathname);
    for (const path of ['/tools', '/tools/image-generator', '/tools/video-inspector', '/tools/content-planner', '/gallery']) {
      expect(paths).not.toContain(path);
    }
    for (const path of ['/tools/ai-title-generator', '/tools/revenue-calculator', '/free-tools']) expect(paths).toContain(path);
  });
});

describe('cache of pages rebuilt every 300 s', () => {
  it('lets a browser show a stale copy for a minute at most', () => {
    expect(nextConfig.expireTime).toBe(360);
    for (const page of ['src/app/autopost/page.tsx', 'src/app/autopost/[language]/page.tsx', 'src/app/autopost/[language]/help/[network]/page.tsx']) {
      expect(readFileSync(join(root, page), 'utf8')).toMatch(/export const revalidate = 300\b/);
    }
  });
});

describe('product page frame', () => {
  it.each(studioLanguages)('links account deletion and sign in on the %s help pages', lang => {
    const html = doc(renderToStaticMarkup(HelpShell({ lang, languageLabel: 'Language', supportLabel: 'Support', deleteLabel: 'Delete account', pathFor: code => '/' + code, children: null })));
    expect(html.querySelector(`footer a[href="${productDocumentPath(lang, 'delete-account')}"]`)?.textContent).toBe('Delete account');
    expect(html.querySelector('header a[href^="/autopost/studio"]')).not.toBeNull();
    // On a phone the language button shows an icon only, so a long name (Português (Brasil)) never covers the product name.
    expect(html.querySelector('header summary')?.getAttribute('aria-label')).toBe('Language: ' + marketLabels[lang]);
    expect(html.querySelector('header summary span')?.className).toContain('hidden sm:inline');
  });

  it.each(studioLanguages)('links the address and the support form in the %s help', lang => {
    const html = doc(renderToStaticMarkup(SupportLead({ lang, text: helpCopy[lang].labels.supportLead })));
    expect(html.querySelector(`a[href="mailto:${supportEmail}"]`)?.textContent).toBe(supportEmail);
    expect(html.querySelector(`a[href="/support?lang=${lang}"]`)).not.toBeNull();
    expect(html.body.textContent).toBe(helpCopy[lang].labels.supportLead);
  });

  it('gives a name-only network a letter in the list of guides and nothing next to its own heading', () => {
    for (const network of helpNetworks.filter(n => nameOnlyNetworks.has(n))) {
      const name = helpCopy.en.networks[network].name;
      const tile = doc(renderToStaticMarkup(NetworkIcon({ network, name }))).querySelector('[data-letter]');
      expect(tile?.textContent).toBe(name.slice(0, 1).toUpperCase());
      expect(tile?.querySelector('svg')).toBeNull();
      expect(NetworkIcon({ network })).toBeNull();
    }
  });
});

describe('link previews', () => {
  it('never points a page at the old picture route, which answers 401', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) { if (path !== join(root, 'src/app/api/og')) walk(path); continue; }
        if (/\.(ts|tsx)$/.test(name) && /['"`](https:\/\/tubeforge\.co)?\/api\/og['"`?]/.test(readFileSync(path, 'utf8'))) offenders.push(path.slice(root.length + 1));
      }
    };
    walk(join(root, 'src/app'));
    expect(offenders).toEqual([]);
  });
});
