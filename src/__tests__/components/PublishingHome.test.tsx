import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PublishingHome, googleAccessUrl, googleUserDataPolicyUrl } from '@/components/landing/PublishingHome';
import { independenceNote } from '@/app/autopost/market-locales';
import { appStoreUrl, googlePlayUrl } from '@/app/autopost/store-links';
import { metadata } from '@/app/page';
import en from '@/locales/en.json';
import ru from '@/locales/ru.json';
import es from '@/locales/es.json';
import kk from '@/locales/kk.json';

/** The server HTML of the home page: the locale store starts in English, as on the server. */
function render() {
  const html = renderToStaticMarkup(createElement(PublishingHome));
  return { html, doc: new DOMParser().parseFromString(html, 'text/html') };
}

const publishingKeys = (dict: Record<string, string>) => Object.keys(dict).filter(key => key.startsWith('publishing.')).sort();

describe('home page for the Google OAuth review', () => {
  it('names TubeForge the way the consent screen does and keeps one formula with the app name', () => {
    const { doc } = render();
    const text = doc.body.textContent ?? '';
    expect(doc.querySelector('.tf-product-name')?.textContent).toBe('Auto Post Scheduler by TubeForge');
    expect(doc.querySelector('footer b')?.textContent).toBe('Auto Post Scheduler by TubeForge');
    expect(text).toContain('TubeForge makes Auto Post Scheduler.');
    expect(text).toContain('YouTube channel');
    expect(metadata.title).toEqual({ absolute: 'Auto Post Scheduler by TubeForge' });
    expect(String(metadata.description)).toContain('TubeForge');
    expect(metadata.alternates?.canonical).toBe('https://tubeforge.co');
  });

  it('says which Google data the app uses and why', () => {
    const { doc } = render();
    const section = doc.getElementById('google-data');
    expect(section?.querySelector('h2')?.textContent).toBe('How TubeForge uses your Google data');
    const items = [...(section?.querySelectorAll('ul:not(.tf-home-links) li') ?? [])].map(li => li.textContent);
    expect(items).toEqual([en['publishing.googleChannel'], en['publishing.googleUpload'], en['publishing.googleStats']]);
    expect(items[0]).toMatch(/channel ID, name, avatar and subscriber count/);
    expect(items[1]).toMatch(/only the videos you schedule yourself/);
    const text = section?.textContent ?? '';
    expect(text).toContain('TubeForge, the service behind Auto Post Scheduler');
    expect(text).toContain('YouTube Analytics');
    expect(text).toContain('Limited Use');
    expect(text).not.toMatch(/\b(approved|partner|official|certified|endorsed)\b/i);
  });

  it('links the policies, the Google permissions page and every way into the app', () => {
    const { doc } = render();
    const hrefs = [...doc.querySelectorAll('a')].map(a => a.getAttribute('href'));
    for (const href of ['/privacy', '/terms', '/autopost/en/privacy', googleAccessUrl, googleUserDataPolicyUrl, '/autopost/studio', '/autopost#download', '/autopost/demo', '/dashboard']) {
      expect(hrefs, href).toContain(href);
    }
    expect(googleAccessUrl).toBe('https://myaccount.google.com/permissions');
    for (const a of doc.querySelectorAll('a[target="_blank"]')) expect(a.getAttribute('rel')).toContain('noopener');
    expect(hrefs).toContain(appStoreUrl);
    expect(hrefs).toContain(googlePlayUrl);
    expect(doc.querySelector('figure img')?.getAttribute('alt')).toBe(en['publishing.scheduleImage']);
  });

  it('carries the independence line and no long dashes', () => {
    const { html, doc } = render();
    expect(doc.querySelector('footer .tf-home-note')?.textContent).toBe(independenceNote.en);
    expect(html).not.toMatch(/[\u2013\u2014]/);
  });

  it('has the same home page texts in every language of the site', () => {
    const keys = publishingKeys(en);
    for (const [lang, dict] of Object.entries({ ru, es, kk })) {
      expect(publishingKeys(dict), lang).toEqual(keys);
      for (const key of keys) expect((dict as Record<string, string>)[key], lang + ' ' + key).not.toMatch(/[\u2013\u2014]/);
      expect((dict as Record<string, string>)['publishing.publisher'], lang).toContain('TubeForge');
    }
    expect(ru['publishing.publisher']).toBe('«Автопостинг видео» от TubeForge');
  });
});
