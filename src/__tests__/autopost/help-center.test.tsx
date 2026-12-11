import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HelpIndex from '@/app/autopost/[language]/help/page';
import HelpGuidePage, { generateStaticParams } from '@/app/autopost/[language]/help/[network]/page';
import {
  appHelpNetworks, connectsInStudio, helpCopy, helpNetworks, helpPath, isAppHelpNetwork, studioHelpNetworks, type HelpGuide,
} from '@/app/autopost/help-copy';
import { landingNetworks } from '@/app/autopost/landing-networks';
import { marketPath, productName, studioLanguages } from '@/app/autopost/market-locales';
import { MAX_UPLOAD_BYTES, PINTEREST_UPLOAD_SECONDS } from '@/app/autopost/studio/studio-api';
import { statusCopy } from '@/app/autopost/status-copy';
import HelpRedirect from '@/app/autopost/help/page';
import HelpGuideRedirect from '@/app/autopost/help/[network]/page';
import sitemap from '@/app/sitemap';
import { PLAN_LIMITS } from '@/lib/autopost/billing/plans';
import { PINTEREST_DESCRIPTION_LIMIT, PINTEREST_TITLE_LIMIT, TUMBLR_TEXT_BLOCK_LIMIT } from '@/lib/autopost/social/caption';
import { DISCORD_TRANSCODE_SECONDS } from '@/lib/autopost/social/discord-video';
import { DISCORD_CONTENT_LIMIT, DISCORD_FILE_BYTES } from '@/lib/autopost/social/discord-webhook';
import { MISSKEY_TEXT_DEFAULT } from '@/lib/autopost/social/misskey-auth';
import { TELEGRAM_CAPTION_LIMIT, TELEGRAM_VIDEO_LIMIT } from '@/lib/autopost/social/telegram';
import { LINE_TEXT_LIMIT, LINE_VIDEO_BYTES, VIBER_TEXT_LIMIT, VIBER_VIDEO_BYTES, VIBER_VIDEO_SECONDS } from '@/lib/autopost/social/token-limits';
import { TUMBLR_VIDEO_BYTES, TUMBLR_VIDEO_SECONDS } from '@/lib/autopost/social/tumblr-post';
import { VIMEO_DESCRIPTION_MAX, VIMEO_TITLE_MAX } from '@/lib/autopost/social/vimeo-input';
import { OK_DESCRIPTION_LIMIT, OK_MAX_BYTES } from '@/lib/autopost/social/ok-video';
import { VK_DESCRIPTION_LIMIT, VK_VIDEO_TYPES } from '@/lib/autopost/social/vk-video';
import { X_TEXT_LIMIT, X_URL_WEIGHT, X_VIDEO_SECONDS } from '@/lib/autopost/social/x-post';

const dash = /[–—]/;
const html = async (el: Promise<React.ReactElement>) => {
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(await el), 'text/html');
  return doc;
};

/** The public flags of production for the phone app networks, as in the landing tests. */
const oauth = (network: string) => ({ [`AUTOPOST_${network}_CLIENT_ID`]: 'id', [`AUTOPOST_${network}_CLIENT_SECRET`]: 'secret' });
const openAppNetworks: Record<string, string> = {
  AUTH_SECRET: 'x'.repeat(40), AUTOPOST_SOCIAL_TEST_USER_IDS: 'tester-1',
  AUTOPOST_TELEGRAM_BOT_TOKEN: '123456:' + 'a'.repeat(35), AUTOPOST_TELEGRAM_PUBLIC: 'true',
  ...oauth('X'), AUTOPOST_X_PUBLIC: 'true', ...oauth('TUMBLR'), AUTOPOST_TUMBLR_PUBLIC: 'true', AUTOPOST_DISCORD_PUBLIC: 'true',
  ...oauth('WORDPRESS'), AUTOPOST_WORDPRESS_PUBLIC: 'true', ...oauth('BLOGGER'), AUTOPOST_BLOGGER_PUBLIC: 'true',
  AUTOPOST_GHOST_PUBLIC: 'true', AUTOPOST_MISSKEY_PUBLIC: 'true', AUTOPOST_PIXELFED_PUBLIC: 'true',
  AUTOPOST_VIBER_PUBLIC: 'true', AUTOPOST_LINE_PUBLIC: 'true', AUTOPOST_VK_CLIENT_ID: '12345', AUTOPOST_VK_PUBLIC: 'true',
  AUTOPOST_OK_CLIENT_ID: '512005764106', AUTOPOST_OK_PUBLIC_KEY: 'PUBLICKEY1', AUTOPOST_OK_CLIENT_SECRET: 'SECRETKEY1', AUTOPOST_OK_PUBLIC: 'true',
};
function useFlags(flags: Record<string, string>) {
  for (const key of Object.keys(process.env)) if (key.startsWith('AUTOPOST_') || key === 'AUTH_SECRET') vi.stubEnv(key, '');
  for (const [key, value] of Object.entries(flags)) vi.stubEnv(key, value);
}

/** A constant of a module that opens the database on import: read from the source, so the guide cannot drift from it. */
function sourceConstant(file: string, name: string) {
  const source = readFileSync(join(process.cwd(), 'src/lib/autopost', file), 'utf8');
  const value = new RegExp(`const ${name} = ([\\d_ *]+);`).exec(source)?.[1];
  if (!value) throw new Error(name + ' is not in ' + file);
  return value.split('*').reduce((product, factor) => product * Number(factor.trim().replaceAll('_', '')), 1);
}

const guideLines = (guide: HelpGuide) =>
  [guide.summary, ...guide.need, ...guide.steps, ...guide.check, ...guide.errors.flatMap(error => [error.problem, error.fix]), ...guide.disconnect];
const guideText = (guide: HelpGuide) => guideLines(guide).join(' ');
const has = (text: string, value: number, label: string) => expect(text, label).toMatch(new RegExp(`(^|\\D)${value}(\\D|$)`));
const appOnly = appHelpNetworks.filter(network => !connectsInStudio(network));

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
    // The button under the steps leads to where the network really connects.
    const studio = doc.querySelector('a[href^="/autopost/studio?view=channels"]');
    const app = doc.querySelector(`a[href="${marketPath(lang)}#download"]`);
    if (connectsInStudio(network)) {
      expect(studio?.textContent).toBe(helpCopy[lang].labels.openStudio);
      expect(app).toBeNull();
    } else {
      expect(app?.textContent).toBe(helpCopy[lang].labels.getApp);
      expect(studio).toBeNull();
    }
    // Every other guide is one tap away.
    for (const other of helpNetworks) if (other !== network) expect(doc.querySelector(`a[href="${helpPath(lang, other)}"]`), other).not.toBeNull();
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
    await expect(HelpGuideRedirect({ params: Promise.resolve({ network: 'discord' }) })).rejects.toThrow(/NEXT_REDIRECT/);
    await expect(HelpGuideRedirect({ params: Promise.resolve({ network: 'mastodon' }) })).rejects.toMatchObject({ digest: expect.stringContaining('/autopost/en/help/mastodon') });
    await expect(HelpGuideRedirect({ params: Promise.resolve({ network: 'nope' }) })).rejects.toThrow(/NEXT_(HTTP_ERROR_FALLBACK|NOT_FOUND)/);
  });

  it('keeps every language in step with English', () => {
    for (const lang of studioLanguages) {
      expect(helpCopy[lang].general, lang).toHaveLength(helpCopy.en.general.length);
      expect(Object.keys(helpCopy[lang].networks).sort(), lang).toEqual([...helpNetworks].sort());
      for (const network of helpNetworks) {
        const a = helpCopy.en.networks[network], b = helpCopy[lang].networks[network];
        expect([b.need.length, b.steps.length, b.check.length, b.errors.length, b.disconnect.length], lang + ' ' + network)
          .toEqual([a.need.length, a.steps.length, a.check.length, a.errors.length, a.disconnect.length]);
      }
    }
  });
});

describe('help for the phone app networks', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('has a guide, a page and a sitemap address for every network in every language', () => {
    expect(helpNetworks).toEqual([...studioHelpNetworks, ...appHelpNetworks]);
    expect(new Set(helpNetworks).size).toBe(helpNetworks.length);
    expect(appHelpNetworks).toEqual(['telegram', 'x', 'tumblr', 'discord', 'wordpress', 'blogger', 'ghost', 'misskey', 'pixelfed', 'viber', 'line', 'vk', 'ok']);
    const pages = generateStaticParams().map(page => page.language + '/' + page.network);
    const addresses = sitemap().map(entry => entry.url);
    for (const lang of studioLanguages) for (const network of helpNetworks) {
      expect(pages, lang + ' ' + network).toContain(lang + '/' + network);
      expect(addresses, lang + ' ' + network).toContain('https://tubeforge.co' + helpPath(lang, network));
    }
  });

  it.each(studioLanguages)('fills every part of every guide in %s, without long dashes', lang => {
    for (const network of appHelpNetworks) {
      const guide = helpCopy[lang].networks[network];
      const label = lang + ' ' + network;
      expect(guide.name, label).toBe(helpCopy.en.networks[network].name);
      for (const part of [guide.need, guide.steps, guide.check, guide.disconnect]) expect(part.length, label).toBeGreaterThan(0);
      expect(guide.steps.length, label).toBeGreaterThanOrEqual(3);
      expect(guide.errors.length, label).toBeGreaterThanOrEqual(3);
      const lines = guideLines(guide);
      for (const line of lines) {
        expect(line.trim(), label).toBe(line);
        expect(line.length, label + ': ' + line).toBeGreaterThan(10);
        expect(line, label).not.toMatch(dash);
        expect(line, label).not.toMatch(/[  ]|\s{2}/);
      }
      expect(new Set(lines).size, label).toBe(lines.length);
    }
    for (const line of [helpCopy[lang].labels.getApp, helpCopy[lang].labels.appClosed, ...helpCopy[lang].general]) expect(line, lang).not.toMatch(dash);
    expect(helpCopy[lang].labels.appClosed, lang).toContain('{name}');
  });

  it('keeps Russian free of the "not this, but that" turn', () => {
    for (const network of appHelpNetworks) for (const line of guideLines(helpCopy.ru.networks[network])) {
      expect(line, network).not.toMatch(/(^|[\s«(])не\s[^.!?:]{0,80},\sа\s/i);
    }
  });

  it.each(studioLanguages)('says in %s where each network connects', lang => {
    const c = helpCopy[lang];
    const template = (network: (typeof appHelpNetworks)[number], line: string) => line.replaceAll(c.networks[network].name, '{name}');
    // Every phone-only guide opens with the same two lines: the app is needed, and where the network is in it.
    const need = new Set(appOnly.map(network => template(network, c.networks[network].need[0])));
    const step = new Set(appOnly.map(network => template(network, c.networks[network].steps[0])));
    expect([...need], lang).toHaveLength(1);
    expect([...step], lang).toHaveLength(1);
    expect([...need][0], lang).toContain(productName(lang));
    expect([...need][0], lang).toContain('{name}');
    expect([...step][0], lang).toContain('{name}');
    // Telegram is the one network of the list that the studio connects too, and its first line is its own.
    expect(appHelpNetworks.filter(connectsInStudio)).toEqual(['telegram']);
    expect(template('telegram', c.networks.telegram.need[0]), lang).not.toBe([...need][0]);
    // The paragraph before the guides names every phone-only network.
    const paragraph = c.general.find(line => appOnly.every(network => line.includes(c.networks[network].name)));
    expect(paragraph, lang).toBeDefined();
    expect(paragraph, lang).toContain('Telegram');
  });

  it('sends the connect button where the catalog of the landing says the network connects', () => {
    useFlags(openAppNetworks);
    const live = landingNetworks().live;
    for (const network of appHelpNetworks) {
      const item = live.find(entry => entry.id === network);
      expect(item, network).toBeDefined();
      expect(item?.app, network).toBe(true);
      expect(item?.web, network).toBe(connectsInStudio(network));
      expect(isAppHelpNetwork(network)).toBe(true);
    }
    for (const network of studioHelpNetworks) expect(isAppHelpNetwork(network), network).toBe(false);
  });

  it.each(studioLanguages)('shows no note in %s while the network is open and an honest one when its flag is closed', async lang => {
    const page = (network: (typeof helpNetworks)[number]) => html(HelpGuidePage({ params: Promise.resolve({ language: lang, network }) }));
    useFlags(openAppNetworks);
    for (const network of appHelpNetworks) expect((await page(network)).querySelector('[role="note"]'), network).toBeNull();
    useFlags({ AUTH_SECRET: 'x'.repeat(40) });
    for (const network of appHelpNetworks) {
      const note = (await page(network)).querySelector('[data-note="network-closed"]')?.textContent;
      const name = helpCopy[lang].networks[network].name;
      // A network that was open says it is closed right now. VK and OK have never been open to everyone and say only that.
      const neverOpen = network === 'vk' || network === 'ok';
      const closed = neverOpen ? statusCopy[lang].closedGuide : helpCopy[lang].labels.appClosed;
      expect(note, network).toBe(closed.replace('{name}', name));
      if (!neverOpen) expect(note, network).not.toBe(statusCopy[lang].closedGuide.replace('{name}', name));
      expect(note, network).not.toMatch(dash);
    }
  });

  it.each(studioLanguages)('quotes in %s the limits the server enforces', lang => {
    const text = (network: (typeof appHelpNetworks)[number]) => guideText(helpCopy[lang].networks[network]);
    has(text('telegram'), TELEGRAM_VIDEO_LIMIT / 1024 ** 2, 'telegram size');
    has(text('telegram'), TELEGRAM_CAPTION_LIMIT, 'telegram text');
    has(text('telegram'), sourceConstant('social/telegram-app-connect.ts', 'TELEGRAM_CONNECT_MINUTES'), 'telegram link');
    // X: off on Free, a monthly allowance on the paid plans, a link costs more.
    expect(PLAN_LIMITS.FREE.xUnitsPerMonth).toBe(0);
    has(text('x'), PLAN_LIMITS.SOLO.xUnitsPerMonth, 'x solo');
    has(text('x'), PLAN_LIMITS.STUDIO.xUnitsPerMonth, 'x studio');
    has(text('x'), sourceConstant('billing/x-quota.ts', 'X_LINK_POST_UNITS'), 'x link');
    has(text('x'), X_TEXT_LIMIT, 'x text');
    has(text('x'), X_URL_WEIGHT, 'x link weight');
    has(text('x'), X_VIDEO_SECONDS / 60, 'x length');
    has(text('tumblr'), TUMBLR_VIDEO_BYTES / 1e6, 'tumblr size');
    has(text('tumblr'), TUMBLR_VIDEO_SECONDS / 60, 'tumblr length');
    has(text('tumblr'), TUMBLR_TEXT_BLOCK_LIMIT, 'tumblr text');
    has(text('discord'), DISCORD_FILE_BYTES / 1024 ** 2, 'discord size');
    has(text('discord'), DISCORD_TRANSCODE_SECONDS / 60, 'discord length');
    has(text('discord'), DISCORD_CONTENT_LIMIT, 'discord text');
    has(text('blogger'), sourceConstant('social/blogger-delivery.ts', 'COMPANION_WAIT_MS') / 3_600_000, 'blogger wait');
    has(text('misskey'), MISSKEY_TEXT_DEFAULT, 'misskey text');
    has(text('pixelfed'), sourceConstant('social/pixelfed-auth.ts', 'PIXELFED_TEXT_DEFAULT'), 'pixelfed text');
    has(text('viber'), VIBER_VIDEO_BYTES / 1e6, 'viber size');
    has(text('viber'), VIBER_VIDEO_SECONDS / 60, 'viber length');
    has(text('viber'), VIBER_TEXT_LIMIT, 'viber text');
    has(text('line'), LINE_VIDEO_BYTES / 1e6, 'line size');
    has(text('line'), LINE_TEXT_LIMIT, 'line text');
    has(text('vk'), VK_DESCRIPTION_LIMIT, 'vk description');
    for (const type of Object.keys(VK_VIDEO_TYPES)) expect(text('vk').toLowerCase(), 'vk ' + type).toContain(type);
    has(text('ok'), OK_DESCRIPTION_LIMIT, 'ok description');
    has(text('ok'), OK_MAX_BYTES / 1024 ** 3, 'ok size');
  });
});

describe('help for Mastodon in the web studio', () => {
  afterEach(() => vi.unstubAllEnvs());

  type Lang = (typeof studioLanguages)[number];
  /** Production today: the studio connects mastodon.social for everyone, the phone app has it for testers. */
  const openInStudio = { AUTH_SECRET: 'x'.repeat(40), ...oauth('MASTODON'), AUTOPOST_MASTODON_PUBLIC: 'true' };
  const studioSource = (file: string) => readFileSync(join(process.cwd(), 'src/app/autopost/studio', file), 'utf8');
  const routeSource = () => readFileSync(join(process.cwd(), 'src/app/api/v1/autopost-web/mastodon/schedule/route.ts'), 'utf8');
  /** A number written in place in the scheduling route or the form: read from the source, so the guide cannot drift from it. */
  function sourceNumber(source: string, pattern: RegExp) {
    const value = pattern.exec(source)?.[1];
    if (!value) throw new Error(pattern + ' is not in the source');
    return Number(value.replaceAll('_', ''));
  }
  /** The words of the scheduling form in one language: the form itself, then its cancellation lines. */
  function formWords(lang: Lang) {
    const lines = [...studioSource('MastodonComposer.tsx').matchAll(new RegExp(`^  '?${lang}'?: \\[(.*)\\],$`, 'gm'))];
    const [form, cancellation] = lines.map(line => [...line[1].matchAll(/'([^']*)'/g)].map(word => word[1]));
    expect(form, lang).toHaveLength(16);
    expect(cancellation, lang).toHaveLength(4);
    return { form, cancellation };
  }
  const guidePage = (lang: Lang) => html(HelpGuidePage({ params: Promise.resolve({ language: lang, network: 'mastodon' }) }));

  it('is the ninth studio guide of 23, with a short address of its own', async () => {
    expect(studioHelpNetworks).toEqual(['youtube', 'instagram', 'tiktok', 'facebook', 'bluesky', 'threads', 'linkedin', 'pinterest', 'mastodon', 'vimeo']);
    expect(helpNetworks).toHaveLength(23);
    expect(connectsInStudio('mastodon')).toBe(true);
    expect(isAppHelpNetwork('mastodon')).toBe(false);
    await expect(HelpGuideRedirect({ params: Promise.resolve({ network: 'mastodon' }) })).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it.each(studioLanguages)('shows 23 cards on the %s index in the order of the guides', async lang => {
    const doc = await html(HelpIndex({ params: Promise.resolve({ language: lang }) }));
    const cards = [...doc.querySelectorAll('ul.grid > li > a')].map(card => card.getAttribute('href'));
    expect(cards).toHaveLength(23);
    expect(cards).toEqual(helpNetworks.map(network => helpPath(lang, network)));
    expect(doc.querySelector(`a[href="${helpPath(lang, 'mastodon')}"]`)?.textContent).toContain(helpCopy[lang].networks.mastodon.summary);
  });

  it.each(studioLanguages)('fills every part of the guide in %s, without long dashes', lang => {
    const guide = helpCopy[lang].networks.mastodon;
    expect(guide.name).toBe('Mastodon');
    for (const part of [guide.need, guide.check, guide.disconnect]) expect(part.length).toBeGreaterThan(0);
    expect(guide.steps.length).toBeGreaterThanOrEqual(3);
    expect(guide.errors.length).toBeGreaterThanOrEqual(3);
    const lines = [...guideLines(guide), helpCopy[lang].labels.appTesters];
    for (const line of lines) {
      expect(line.trim(), line).toBe(line);
      expect(line.length, line).toBeGreaterThan(10);
      expect(line, line).not.toMatch(dash);
      expect(line, line).not.toMatch(/[\u00a0\u202f]|\s{2}/);
    }
    expect(new Set(lines).size).toBe(lines.length);
    expect(helpCopy[lang].labels.appTesters).toContain('{name}');
    // The studio connects mastodon.social and nothing else, and the guide says so before the steps.
    expect(guide.summary).toContain('mastodon.social');
    expect(guide.need[0]).toContain('mastodon.social');
  });

  it('keeps Russian free of the "not this, but that" turn', () => {
    for (const line of [...guideLines(helpCopy.ru.networks.mastodon), helpCopy.ru.labels.appTesters]) {
      expect(line).not.toMatch(/(^|[\s«(])не\s[^.!?:]{0,80},\sа\s/i);
    }
  });

  it.each(studioLanguages)('quotes in %s the limits of the scheduling form and its route', lang => {
    const [route, form] = [routeSource(), studioSource('MastodonComposer.tsx')];
    const text = guideText(helpCopy[lang].networks.mastodon);
    const caption = sourceNumber(route, /caption: z\.string\(\)\.max\((\d+)\)/);
    const description = sourceNumber(route, /description: z\.string\(\)\.max\((\d+)\)/);
    const lead = sourceNumber(route, /Date\.now\(\) \+ ([\d_]+)\) return fail\(400, 'schedule_too_soon'/);
    // The form and the route hold the same numbers.
    expect(sourceNumber(form, /name="caption"[^>]*maxLength=\{(\d+)\}/)).toBe(caption);
    expect(sourceNumber(form, /name="description"[^>]*maxLength=\{(\d+)\}/)).toBe(description);
    expect(sourceNumber(form, /Date\.now\(\)\+([\d_]+)\)/)).toBe(lead);
    has(text, caption, 'caption');
    has(text, description, 'video description');
    has(text, lead / 60_000, 'lead time');
    has(text, sourceNumber(route, /expires:Date\.now\(\)\+(\d+)\*60_000/), 'time between the two steps');
    has(text, sourceNumber(route, /'mastodon-prepare:'\+user\.userId,limit:(\d+),/), 'preparations');
    has(text, sourceNumber(route, /'mastodon-prepare:'\+user\.userId,limit:\d+,window:(\d+)/) / 60, 'preparation window');
    has(text, MAX_UPLOAD_BYTES / 1024 ** 3, 'file size');
    const types = /accept="([^"]+)"/.exec(form)?.[1].split(',') ?? [];
    expect(types).toHaveLength(3);
    for (const type of types) expect(text.toLowerCase(), type).toContain(type.slice(1));
  });

  it.each(studioLanguages)('uses in %s the words the studio shows', lang => {
    const guide = helpCopy[lang].networks.mastodon;
    const text = guideText(guide);
    const { form, cancellation } = formWords(lang);
    // The section, the two buttons, the three audiences, the receipt, the way back and the cancellation.
    for (const index of [0, 5, 6, 7, 8, 9, 11, 14]) expect(text, form[index]).toContain(form[index]);
    expect(text).toContain(cancellation[0]);
    // Every message the guide explains is one the studio really shows.
    const shown = ['MastodonComposer.tsx', 'ChannelsPanel.tsx', 'Studio.tsx'].map(studioSource).join('\n');
    for (const error of guide.errors) expect(shown, error.problem).toContain(error.problem);
    for (const index of [10, 12, 13]) expect(guide.errors.map(error => error.problem), form[index]).toContain(form[index]);
    expect(guide.errors.map(error => error.problem)).toContain(cancellation[2]);
  });

  it('agrees with the catalog of the landing about where Mastodon connects', () => {
    useFlags(openInStudio);
    const item = landingNetworks().live.find(entry => entry.id === 'mastodon');
    expect(item?.web).toBe(true);
    expect(item?.app).toBe(false);
    expect(item?.web).toBe(connectsInStudio('mastodon'));
  });

  it.each(studioLanguages)('follows in %s the studio flag and says who has Mastodon in the phone app', async lang => {
    const c = helpCopy[lang];
    const name = c.networks.mastodon.name;
    // Open in the studio, testers only in the phone app: no note, the button to the studio and one line about the app.
    useFlags(openInStudio);
    let doc = await guidePage(lang);
    expect(doc.querySelector('[role="note"]')).toBeNull();
    expect(doc.querySelector('[data-note="app-testers"]')?.textContent).toBe(c.labels.appTesters.replace('{name}', name));
    expect(doc.querySelectorAll('#need ~ ul li')).toHaveLength(c.networks.mastodon.need.length + 1);
    expect(doc.querySelector('a[href^="/autopost/studio?view=channels"]')?.textContent).toBe(c.labels.openStudio);
    expect(doc.querySelector(`a[href="${marketPath(lang)}#download"]`)).toBeNull();
    // The phone flag opens: the line leaves by itself.
    vi.stubEnv('AUTOPOST_MASTODON_MOBILE_PUBLIC', 'true');
    doc = await guidePage(lang);
    expect(doc.querySelector('[data-note="app-testers"]')).toBeNull();
    expect(doc.querySelectorAll('#need ~ ul li')).toHaveLength(c.networks.mastodon.need.length);
    // The studio flag closed: the note of a closed network. No platform reviews Mastodon, so the note does not say so.
    useFlags({ AUTH_SECRET: 'x'.repeat(40), ...oauth('MASTODON') });
    doc = await guidePage(lang);
    const note = doc.querySelector('[data-note="network-closed"]')?.textContent;
    expect(note).toBe(c.labels.appClosed.replace('{name}', name));
    expect(note).not.toBe(statusCopy[lang].closedGuide.replace('{name}', name));
    expect(note).not.toMatch(dash);
    expect(doc.querySelector('[data-note="app-testers"]')).not.toBeNull();
  });
});

describe('help for Pinterest, Vimeo and VK', () => {
  afterEach(() => vi.unstubAllEnvs());

  type Lang = (typeof studioLanguages)[number];
  const added = ['pinterest', 'vimeo', 'vk'] as const;
  /** Credentials in place, the public flags closed: how the three networks stand until they open to everyone. */
  const testersOnly = { AUTH_SECRET: 'x'.repeat(40), ...oauth('PINTEREST'), ...oauth('VIMEO'), AUTOPOST_VK_CLIENT_ID: '12345' };
  const everyone = { ...testersOnly, AUTOPOST_PINTEREST_PUBLIC: 'true', AUTOPOST_VIMEO_PUBLIC: 'true', AUTOPOST_VK_PUBLIC: 'true' };
  const page = (lang: Lang, network: (typeof added)[number]) => html(HelpGuidePage({ params: Promise.resolve({ language: lang, network }) }));
  const studioSource = (file: string) => readFileSync(join(process.cwd(), 'src/app/autopost/studio', file), 'utf8');
  /** Words that would claim a review, an approval, a partnership or an official status, in the six languages. */
  const claims = /review|approv|aprob|aprova|partner|parceir|official|oficial|offiziell|officiel|genehmig|freigabe|одобр|ревью|партн[её]р|официальн|модерац/i;

  it('puts Pinterest and Vimeo where the studio lists them and VK among the phone app networks', async () => {
    expect(studioHelpNetworks.indexOf('pinterest')).toBe(studioHelpNetworks.indexOf('linkedin') + 1);
    expect(studioHelpNetworks.at(-1)).toBe('vimeo');
    expect(appHelpNetworks.slice(-2)).toEqual(['vk', 'ok']);
    expect(added.map(network => connectsInStudio(network))).toEqual([true, true, false]);
    for (const network of added) {
      await expect(HelpGuideRedirect({ params: Promise.resolve({ network }) })).rejects.toMatchObject({ digest: expect.stringContaining('/autopost/en/help/' + network) });
    }
  });

  it('agrees with the catalog of the landing about where each one connects', () => {
    useFlags(everyone);
    const live = landingNetworks().live;
    const where = (id: string) => { const item = live.find(entry => entry.id === id); return [item?.web, item?.app]; };
    expect(where('pinterest')).toEqual([true, true]);
    expect(where('vimeo')).toEqual([true, false]);
    expect(where('vk')).toEqual([false, true]);
  });

  it.each(studioLanguages)('fills every part of the three guides in %s, without dashes or claims', lang => {
    for (const network of added) {
      const guide = helpCopy[lang].networks[network];
      const label = lang + ' ' + network;
      expect(guide.name, label).toBe(helpCopy.en.networks[network].name);
      expect(guide.steps.length, label).toBeGreaterThanOrEqual(3);
      expect(guide.errors.length, label).toBeGreaterThanOrEqual(3);
      const lines = guideLines(guide);
      for (const line of lines) {
        expect(line.trim(), label).toBe(line);
        expect(line.length, label + ': ' + line).toBeGreaterThan(10);
        expect(line, label).not.toMatch(dash);
        expect(line, label).not.toMatch(/[\u00a0\u202f]|\s{2}/);
        expect(line, label + ': ' + line).not.toMatch(claims);
      }
      expect(new Set(lines).size, label).toBe(lines.length);
    }
  });

  it('keeps Russian free of the "not this, but that" turn', () => {
    for (const network of added) for (const line of guideLines(helpCopy.ru.networks[network])) {
      expect(line, network).not.toMatch(/(^|[\s«(])не\s[^.!?:]{0,80},\sа\s/i);
    }
  });

  it.each(studioLanguages)('shows in %s the closed note until each network opens to everyone, then none', async lang => {
    useFlags(testersOnly);
    for (const network of added) {
      const doc = await page(lang, network);
      expect(doc.querySelector('[data-note="network-closed"]')?.textContent, network)
        .toBe(statusCopy[lang].closedGuide.replace('{name}', helpCopy[lang].networks[network].name));
      expect(doc.querySelectorAll('[role="note"]'), network).toHaveLength(1);
    }
    useFlags(everyone);
    for (const network of added) expect((await page(lang, network)).querySelector('[role="note"]'), network).toBeNull();
  });

  it.each(studioLanguages)('quotes in %s the limits of the studio and the server', lang => {
    const text = (network: (typeof added)[number]) => guideText(helpCopy[lang].networks[network]);
    has(text('pinterest'), PINTEREST_TITLE_LIMIT, 'pinterest title');
    has(text('pinterest'), PINTEREST_DESCRIPTION_LIMIT, 'pinterest description');
    has(text('pinterest'), PINTEREST_UPLOAD_SECONDS[0], 'pinterest shortest');
    has(text('pinterest'), PINTEREST_UPLOAD_SECONDS[1] / 60, 'pinterest longest');
    has(text('vimeo'), VIMEO_TITLE_MAX, 'vimeo title');
    has(text('vimeo'), VIMEO_DESCRIPTION_MAX, 'vimeo description');
  });

  it.each(studioLanguages)('explains in %s only messages the studio really shows for Pinterest and Vimeo', lang => {
    const shown = ['Studio.tsx', 'Composer.tsx', 'PinterestBoardField.tsx', 'VimeoComposer.tsx'].map(studioSource).join('\n');
    for (const network of ['pinterest', 'vimeo'] as const) for (const error of helpCopy[lang].networks[network].errors) {
      expect(shown, lang + ' ' + network + ': ' + error.problem).toContain(error.problem);
    }
  });
});

describe('help lines the platform rules ask for', () => {
  type Lang = (typeof studioLanguages)[number];
  const permissions = 'security.google.com/settings/security/permissions';
  /** The audience the phone app always posts with (visibility 'public'), in the words the studio form uses. */
  const everyoneAudience: Record<Lang, string> = { en: 'Public', ru: '«Все»', es: 'Público', 'pt-br': 'Todos', de: 'Öffentlich', fr: 'Tout le monde' };
  const promotional: Record<Lang, string> = { en: 'promotional', ru: 'рекламный', es: 'promocional', 'pt-br': 'promocional', de: 'werbliche', fr: 'promotionnelle' };
  const editChannel: Record<Lang, string> = { en: 'Edit Channel', ru: '«Настроить канал»', es: 'Editar canal', 'pt-br': 'Editar canal', de: 'Kanal bearbeiten', fr: 'Modifier le salon' };

  it.each(studioLanguages)('says in %s which name Google shows for YouTube and Blogger', lang => {
    const { youtube, blogger } = helpCopy[lang].networks;
    // The YouTube client belongs to the verified TubeForge brand; Google names it so on sign-in and in the account.
    expect(youtube.steps.some(line => line.includes('TubeForge') && line.includes(productName(lang))), lang).toBe(true);
    expect(youtube.disconnect.some(line => line.includes('TubeForge') && line.includes(permissions)), lang).toBe(true);
    // Blogger has a Google project of its own: the sign-in page shows the domain, the list entry is found by its access.
    expect(blogger.steps.some(line => line.includes('tubeforge.co') && line.includes(productName(lang))), lang).toBe(true);
    expect(blogger.disconnect.some(line => line.includes(permissions) && line.split(permissions)[1].includes('Blogger')), lang).toBe(true);
  });

  it.each(studioLanguages)('asks in %s for the disclosures Bluesky and Mastodon expect', lang => {
    const { bluesky, mastodon } = helpCopy[lang].networks;
    expect(bluesky.need.some(line => line.includes(promotional[lang])), lang).toBe(true);
    const app = mastodon.need.find(line => line.includes(everyoneAudience[lang]));
    expect(app, lang).toBeDefined();
    expect(mastodon.steps.join(' '), lang).toContain(everyoneAudience[lang]);
    // The phone app really posts to Mastodon for everyone.
    expect(readFileSync(join(process.cwd(), 'src/lib/autopost/social/mastodon-instance-delivery.ts'), 'utf8')).toContain("visibility: 'public'");
  });

  it.each(studioLanguages)('says in %s where to delete the Discord webhook and that Tumblr posts go through its API', lang => {
    const { discord, tumblr } = helpCopy[lang].networks;
    const last = discord.disconnect.at(-1) ?? '';
    expect(last, lang).toContain(editChannel[lang]);
    expect(last.match(/Webhooks|«Вебхуки»/g), lang).toHaveLength(2);
    expect(tumblr.summary, lang).toMatch(/API/);
    expect(tumblr.summary, lang).toContain('Tumblr');
  });
});
