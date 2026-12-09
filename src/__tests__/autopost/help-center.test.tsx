import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import HelpIndex from '@/app/autopost/[language]/help/page';
import HelpGuidePage from '@/app/autopost/[language]/help/[network]/page';
import { helpCopy, helpNetworks, helpPath } from '@/app/autopost/help-copy';
import { studioLanguages } from '@/app/autopost/market-locales';
import { statusCopy } from '@/app/autopost/status-copy';

const dash = /[–—]/;
const html = async (el: Promise<React.ReactElement>) => {
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(await el), 'text/html');
  return doc;
};

describe('help center', () => {
  it.each(studioLanguages)('lists every network guide in %s', async lang => {
    const doc = await html(HelpIndex({ params: Promise.resolve({ language: lang }) }));
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelector('h1')?.textContent).toBe(helpCopy[lang].title);
    for (const network of helpNetworks) expect(doc.querySelector(`a[href="${helpPath(lang, network)}"]`), network).not.toBeNull();
    expect(doc.body.textContent).toContain('Britikov Group, Inc.');
    expect(doc.body.textContent).not.toMatch(dash);
  });

  it.each(studioLanguages.flatMap(lang => helpNetworks.map(network => [lang, network] as const)))('renders the %s %s guide', async (lang, network) => {
    const doc = await html(HelpGuidePage({ params: Promise.resolve({ language: lang, network }) }));
    const guide = helpCopy[lang].networks[network];
    expect(doc.querySelector('h1')?.textContent).toBe(guide.name);
    for (const id of ['need', 'steps', 'check', 'errors', 'disconnect', 'support']) expect(doc.getElementById(id), id).not.toBeNull();
    expect(doc.querySelectorAll('ol li')).toHaveLength(guide.steps.length);
    expect(doc.querySelectorAll('dt')).toHaveLength(guide.errors.length);
    expect(doc.querySelector('a[href^="/autopost/studio?view=channels"]')).not.toBeNull();
    expect(doc.body.textContent).not.toMatch(dash);
  });

  it.each(studioLanguages)('says in %s that TikTok web sign-in waits for TikTok until the flag opens it', async lang => {
    const before = process.env.AUTOPOST_TIKTOK_WEB;
    try {
      delete process.env.AUTOPOST_TIKTOK_WEB;
      let doc = await html(HelpGuidePage({ params: Promise.resolve({ language: lang, network: 'tiktok' }) }));
      expect(doc.querySelector('[data-note="tiktok-web"]')?.textContent).toBe(statusCopy[lang].tiktokWeb);
      doc = await html(HelpGuidePage({ params: Promise.resolve({ language: lang, network: 'youtube' }) }));
      expect(doc.querySelector('[data-note="tiktok-web"]')).toBeNull();
      process.env.AUTOPOST_TIKTOK_WEB = 'true';
      doc = await html(HelpGuidePage({ params: Promise.resolve({ language: lang, network: 'tiktok' }) }));
      expect(doc.querySelector('[data-note="tiktok-web"]')).toBeNull();
    } finally {
      if (before === undefined) delete process.env.AUTOPOST_TIKTOK_WEB; else process.env.AUTOPOST_TIKTOK_WEB = before;
    }
  });

  it('keeps every language in step with English', () => {
    for (const lang of studioLanguages) for (const network of helpNetworks) {
      const a = helpCopy.en.networks[network], b = helpCopy[lang].networks[network];
      expect([b.need.length, b.steps.length, b.check.length, b.errors.length, b.disconnect.length], lang + ' ' + network)
        .toEqual([a.need.length, a.steps.length, a.check.length, a.errors.length, a.disconnect.length]);
    }
  });
});
