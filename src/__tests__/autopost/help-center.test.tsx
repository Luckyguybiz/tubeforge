import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HelpIndex from '@/app/autopost/[language]/help/page';
import HelpGuidePage from '@/app/autopost/[language]/help/[network]/page';
import { helpCopy, helpNetworks, helpPath } from '@/app/autopost/help-copy';
import { studioLanguages } from '@/app/autopost/market-locales';
import { statusCopy } from '@/app/autopost/status-copy';
import HelpRedirect from '@/app/autopost/help/page';
import HelpGuideRedirect from '@/app/autopost/help/[network]/page';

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

  const guideDoc = (lang: (typeof studioLanguages)[number], network: (typeof helpNetworks)[number]) =>
    html(HelpGuidePage({ params: Promise.resolve({ language: lang, network }) }));
  const tiktokApp = () => {
    vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
    vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_KEY', 'key');
    vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_SECRET', 'secret');
  };
  afterEach(() => vi.unstubAllEnvs());

  it.each(studioLanguages)('says in %s what TikTok waits for and never sends people to a closed phone app', async lang => {
    for (const flag of ['AUTOPOST_TIKTOK_WEB', 'AUTOPOST_TIKTOK_PUBLIC', 'AUTOPOST_TIKTOK_WEB_PUBLIC', 'AUTOPOST_SOCIAL_TEST_USER_IDS']) vi.stubEnv(flag, '');
    tiktokApp();
    // Closed everywhere: the note does not promise the phone app.
    let doc = await guideDoc(lang, 'tiktok');
    expect(doc.querySelector('[data-note="tiktok-web"]')?.textContent).toBe(statusCopy[lang].tiktokPending);
    // Open in the phone app, web sign-in still waits.
    vi.stubEnv('AUTOPOST_TIKTOK_PUBLIC', 'true');
    doc = await guideDoc(lang, 'tiktok');
    expect(doc.querySelector('[data-note="tiktok-web"]')?.textContent).toBe(statusCopy[lang].tiktokWeb);
    // Web sign-in approved but open to testers only: the guide still says the network is closed.
    vi.stubEnv('AUTOPOST_TIKTOK_WEB', 'true');
    doc = await guideDoc(lang, 'tiktok');
    expect(doc.querySelector('[data-note="tiktok-web"]')).toBeNull();
    expect(doc.querySelector('[data-note="network-closed"]')?.textContent).toBe(statusCopy[lang].closedGuide.replace('{name}', helpCopy[lang].networks.tiktok.name));
    // Open to everyone: no note at all.
    vi.stubEnv('AUTOPOST_TIKTOK_WEB_PUBLIC', 'true');
    doc = await guideDoc(lang, 'tiktok');
    expect(doc.querySelector('[role="note"]')).toBeNull();
  });

  it.each(studioLanguages)('marks in %s the guides of networks closed to the public and leaves open ones alone', async lang => {
    for (const flag of ['AUTOPOST_SOCIAL_TEST_USER_IDS', 'AUTOPOST_INSTAGRAM_DIRECT_PUBLIC', 'AUTOPOST_INSTAGRAM_PUBLIC', 'AUTOPOST_LINKEDIN_PUBLIC']) vi.stubEnv(flag, '');
    vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
    vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_ID', 'id');
    vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_SECRET', 'secret');
    let doc = await guideDoc(lang, 'instagram');
    const name = helpCopy[lang].networks.instagram.name;
    expect(doc.querySelector('[data-note="network-closed"]')?.textContent).toBe(statusCopy[lang].closedGuide.replace('{name}', name));
    expect(doc.querySelector('[data-note="network-closed"]')?.textContent).not.toMatch(dash);
    doc = await guideDoc(lang, 'linkedin');
    expect(doc.querySelector('[data-note="network-closed"]')).not.toBeNull();
    vi.stubEnv('AUTOPOST_LINKEDIN_PUBLIC', 'true');
    doc = await guideDoc(lang, 'linkedin');
    expect(doc.querySelector('[role="note"]')).toBeNull();
    doc = await guideDoc(lang, 'youtube');
    expect(doc.querySelector('[role="note"]')).toBeNull();
  });

  it('opens the English help center from an address without a language', async () => {
    expect(() => HelpRedirect()).toThrow(/NEXT_REDIRECT/);
    await expect(HelpGuideRedirect({ params: Promise.resolve({ network: 'tiktok' }) })).rejects.toThrow(/NEXT_REDIRECT/);
    await expect(HelpGuideRedirect({ params: Promise.resolve({ network: 'nope' }) })).rejects.toThrow(/NEXT_(HTTP_ERROR_FALLBACK|NOT_FOUND)/);
  });

  it('keeps every language in step with English', () => {
    for (const lang of studioLanguages) for (const network of helpNetworks) {
      const a = helpCopy.en.networks[network], b = helpCopy[lang].networks[network];
      expect([b.need.length, b.steps.length, b.check.length, b.errors.length, b.disconnect.length], lang + ' ' + network)
        .toEqual([a.need.length, a.steps.length, a.check.length, a.errors.length, a.disconnect.length]);
    }
  });
});
