import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutopostLanding } from '@/app/autopost/AutopostLanding';
import { landingMessages, landingMetadata } from '@/app/autopost/landing-content';
import { landingCopy, type Plural } from '@/app/autopost/landing-copy';
import { landingMeta, landingModel, plural } from '@/app/autopost/landing-model';
import { iosAllNetworks, landingNetworks } from '@/app/autopost/landing-networks';
import { independenceNote, marketLang, marketLocales } from '@/app/autopost/market-locales';
import { PLAN_LIMITS, PLAN_PRICES, TRIAL_DAYS } from '@/lib/autopost/billing/plans';
import { BLUESKY_VIDEO_BYTES, BLUESKY_VIDEO_SECONDS } from '@/lib/autopost/social/bluesky-video';
import { DISCORD_TRANSCODE_SECONDS } from '@/lib/autopost/social/discord-video';
import { DISCORD_FILE_BYTES } from '@/lib/autopost/social/discord-webhook';
import { fitsLinkedInDuration, fitsLinkedInFile } from '@/lib/autopost/social/linkedin-media-limits';
import { TELEGRAM_VIDEO_LIMIT } from '@/lib/autopost/social/telegram';
import { LINE_VIDEO_BYTES, VIBER_VIDEO_BYTES, VIBER_VIDEO_SECONDS } from '@/lib/autopost/social/token-limits';
import { TUMBLR_VIDEO_BYTES, TUMBLR_VIDEO_SECONDS } from '@/lib/autopost/social/tumblr-post';
import { X_VIDEO_SECONDS } from '@/lib/autopost/social/x-post';

const app = join(process.cwd(), 'src/app/autopost');
const secret = 'x'.repeat(40);
const oauth = (network: string) => ({ [`AUTOPOST_${network}_CLIENT_ID`]: 'id', [`AUTOPOST_${network}_CLIENT_SECRET`]: 'secret' });
/** The production picture on 3 December 2026: fifteen public flags, TikTok and Instagram closed. */
const productionFlags: Record<string, string> = {
  AUTH_SECRET: secret, AUTOPOST_SOCIAL_TEST_USER_IDS: 'tester-1',
  AUTOPOST_TELEGRAM_BOT_TOKEN: '123456:' + 'a'.repeat(35), AUTOPOST_TELEGRAM_PUBLIC: 'true',
  ...oauth('X'), AUTOPOST_X_PUBLIC: 'true', ...oauth('LINKEDIN'), AUTOPOST_LINKEDIN_PUBLIC: 'true',
  AUTOPOST_BLUESKY_CLIENT_KEYS: '[{}]', AUTOPOST_BLUESKY_PUBLIC: 'true', ...oauth('MASTODON'), AUTOPOST_MASTODON_PUBLIC: 'true',
  ...oauth('TUMBLR'), AUTOPOST_TUMBLR_PUBLIC: 'true', AUTOPOST_DISCORD_PUBLIC: 'true', ...oauth('WORDPRESS'), AUTOPOST_WORDPRESS_PUBLIC: 'true',
  ...oauth('BLOGGER'), AUTOPOST_BLOGGER_PUBLIC: 'true', AUTOPOST_GHOST_PUBLIC: 'true', AUTOPOST_MISSKEY_PUBLIC: 'true', AUTOPOST_PIXELFED_PUBLIC: 'true',
  AUTOPOST_VIBER_PUBLIC: 'true', AUTOPOST_LINE_PUBLIC: 'true', AUTOPOST_TIKTOK_PUBLIC: 'false', AUTOPOST_INSTAGRAM_PUBLIC: 'false',
  ...oauth('THREADS'), ...oauth('PINTEREST'), ...oauth('VIMEO'),
};

function useFlags(flags: Record<string, string>) {
  for (const key of Object.keys(process.env)) if (key.startsWith('AUTOPOST_') || key === 'AUTH_SECRET') vi.stubEnv(key, '');
  for (const [key, value] of Object.entries(flags)) vi.stubEnv(key, value);
}

function strings(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, item]) => strings(item, path ? path + '.' + key : key));
}
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort().join(',');
const isPlural = (value: unknown): value is Plural => typeof value === 'object' && value !== null && 'other' in value;
function plurals(value: unknown, path = ''): [string, Plural][] {
  if (isPlural(value)) return [[path, value]];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) => plurals(item, path ? path + '.' + key : key));
}

beforeEach(() => useFlags(productionFlags));
afterEach(() => vi.unstubAllEnvs());

describe('landing copy', () => {
  it.each(marketLocales)('has every line of the English master, with the same placeholders, in %s', locale => {
    const master = new Map(strings(landingCopy.en));
    const lines = strings(landingCopy[locale]);
    const keys = (entries: [string, string][]) => entries.map(([key]) => key).filter(key => !/\.(zero|one|two|few|many)$/.test(key)).sort();
    expect(keys(lines)).toEqual(keys([...master]));
    for (const [key, text] of lines) {
      expect(text.trim(), locale + '/' + key).not.toBe('');
      const base = master.get(key) ?? master.get(key.replace(/\.(zero|one|two|few|many)$/, '.other'));
      expect(placeholders(text), locale + '/' + key).toBe(placeholders(base ?? ''));
    }
  });

  it.each(marketLocales)('covers every plural category of %s', locale => {
    const categories = new Intl.PluralRules(marketLang(locale)).resolvedOptions().pluralCategories;
    for (const [key, forms] of plurals(landingCopy[locale])) {
      for (const category of categories) expect(forms[category], locale + '/' + key + '.' + category).toBeTruthy();
    }
  });

  it('uses no en dash or em dash anywhere in the landing sources', () => {
    const files = [
      ...readdirSync(join(app, 'landing-copy')).map(file => join(app, 'landing-copy', file)),
      ...['AutopostLanding.tsx', 'LandingClient.tsx', 'PhoneShowcase.tsx', 'StoreBadges.tsx', 'AppQr.tsx', 'store-links.ts', 'get/route.ts',
        'landing-model.ts', 'landing-networks.ts', 'landing-content.ts', 'page.tsx', '[language]/page.tsx']
        .map(file => join(app, file)),
    ];
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/[\u2013\u2014]/);
  });

  it('keeps the spelled out numbers of the copy equal to the plans', () => {
    // "Бесплатно до трёх каналов", "три канала и десять роликов", "7 дней": change the copy when a plan changes.
    expect(PLAN_LIMITS.FREE.channels).toBe(3);
    expect(PLAN_LIMITS.FREE.queue).toBe(10);
    expect(TRIAL_DAYS).toBe(7);
  });
});

describe('networks on the landing', () => {
  it('reads the public flags, never tester access', () => {
    const state = landingNetworks(false);
    expect(state.live.map(item => item.id)).toEqual(['youtube', 'telegram', 'linkedin', 'bluesky', 'mastodon']);
    expect(state.update.map(item => item.id)).toEqual(['x', 'tumblr', 'discord', 'wordpress', 'blogger', 'ghost', 'misskey', 'pixelfed', 'viber', 'line']);
    expect(state.soon.map(item => item.id)).toEqual(['tiktok', 'instagram', 'threads', 'facebook', 'pinterest', 'vimeo', 'vk', 'ok', 'smugmug', 'nostr', 'peertube', 'lemmy']);
    expect(state.phone.map(item => item.id)).toEqual(['youtube', 'telegram']);

    const everywhere = landingNetworks(true);
    expect(everywhere.live).toHaveLength(15);
    expect(everywhere.update).toEqual([]);

    vi.stubEnv('AUTOPOST_X_PUBLIC', 'false');
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'tester-1,landing:public-visitor-other');
    expect(landingNetworks(true).live.map(item => item.id)).not.toContain('x');
    expect(landingNetworks(true).soon.map(item => item.id)).toContain('x');
    vi.stubEnv('AUTOPOST_TELEGRAM_PUBLIC', '');
    expect(landingNetworks(false).live.map(item => item.id)).toEqual(['youtube', 'linkedin', 'bluesky', 'mastodon']);
  });

  it('opens a network without a rebuild when its flag changes', () => {
    vi.stubEnv('AUTOPOST_TIKTOK_PUBLIC', 'true');
    vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_KEY', 'key');
    vi.stubEnv('AUTOPOST_TIKTOK_CLIENT_SECRET', 'secret');
    vi.stubEnv('AUTOPOST_TIKTOK_WEB_PUBLIC', 'true');
    expect(landingNetworks(false).live.map(item => item.id)).toContain('tiktok');
    expect(landingModel('en', landingNetworks(false)).faq.map(item => item.id)).not.toContain('tiktok');
  });

  it('builds the brief texts once the iPhone update is live', () => {
    expect(iosAllNetworks).toBe(true);
    expect(landingNetworks()).toEqual(landingNetworks(true));
    const networks = landingNetworks(true);
    expect(landingMeta('ru', networks)).toEqual({
      title: 'Автопостинг видео в YouTube, Telegram, X и другие сети | Автопостинг видео',
      description: 'Загрузите видео один раз и опубликуйте его по расписанию в YouTube, Telegram, X, LinkedIn, Bluesky и других сетях. Бесплатно до трёх каналов. Браузер, iPhone и Android.',
    });
    expect(landingMeta('en', networks)).toEqual({
      title: 'Video Scheduler for YouTube, Telegram, X and More | Auto Post Scheduler',
      description: 'Upload a video once and publish it on schedule to YouTube, Telegram, X, LinkedIn, Bluesky and more. Free for up to three channels. Web, iPhone and Android.',
    });
    const ru = landingModel('ru', networks);
    expect(ru.networksHeading).toBe('15 площадок работают уже сейчас');
    expect(ru.mock.map(row => row.name + ' ' + row.text)).toEqual([
      'YouTube Вышло · 10:00', 'Telegram Вышло · 10:00', 'X В очереди · 18:00', 'LinkedIn В очереди · завтра, 09:00', 'Bluesky В очереди · завтра, 09:00',
    ]);
    expect(ru.connectBody).toBe('Войдите по коду из письма и подключите YouTube, Telegram, X или другую сеть. На бесплатном тарифе до трёх каналов.');
    expect(ru.features.map(item => item.id)).toEqual(['slots', 'batch', 'status', 'caption', 'devices']);
    expect(ru.features[1].body).toBe('Загрузите до 100 видео за раз на тарифе Solo. Название берётся из имени файла и правится в одно касание.');
    expect(ru.soonText).toBe('Сети TikTok, Instagram, Threads, Facebook, Pinterest, Vimeo, VK и OK пока открыты не всем. Остальные откроем после тестирования. Когда сеть откроется, она появится в вашем списке каналов.');
    expect(ru.faq.find(item => item.id === 'buffer')?.answer).toBe('Мы делаем только видео: Shorts, вертикальные ролики и длинные видео. Расписание по слотам, пачки роликов и статус каждой публикации. И площадки, до которых другие планировщики редко доходят: Telegram, Viber, LINE, Discord, Ghost, Mastodon.');
    const [free, solo, studio] = ru.pricing.plans;
    expect(free.items).toEqual(['3 канала', '10 роликов в очереди', 'Пачка до 5 видео', 'Статистика за 7 дней', 'X на платных тарифах']);
    expect(solo.items).toEqual(['10 каналов', '300 роликов в очереди', 'Пачка до 100 видео', 'Статистика за 90 дней', 'X: до 150 постов в месяц']);
    expect(studio.items).toEqual(['30 каналов', 'Очередь без ограничений', 'Пачка до 500 видео', 'Статистика за 2 года', 'X: до 600 постов в месяц']);
    expect(ru.pricing.note).toBe('7 дней бесплатно на годовых тарифах при первой подписке. Отменить можно в любой момент. Цены в долларах США. Пост в X со ссылкой считается за 10.');
  });

  it('says only what works today when the live iPhone version has only YouTube and Telegram', () => {
    const ru = landingModel('ru', landingNetworks(false));
    expect(ru.networksHeading).toBe('5 площадок работают уже сейчас');
    expect(ru.surfaces).toBe('В веб-студии: YouTube, Telegram, LinkedIn, Bluesky и Mastodon. В приложении для iPhone: YouTube и Telegram.');
    expect(ru.features.map(item => item.id)).toEqual(['slots', 'status', 'devices']);
    expect(ru.addBody).toBe(landingCopy.ru.how.addBodySingle);
    expect(ru.pricing.plans.flatMap(plan => plan.items).join(' ')).not.toMatch(/X|Пачка|Статистика|участник/);
    expect(ru.pricing.note).not.toContain('X');
    expect(ru.mock.map(row => row.network)).toEqual(['youtube', 'telegram', 'linkedin', 'bluesky', 'mastodon']);
    expect(ru.faq.find(item => item.id === 'buffer')?.answer).toMatch(/Telegram, Mastodon\.$/);
    expect(ru.faq.find(item => item.id === 'tiktok')?.answer).toMatch(/Сейчас работают: YouTube, Telegram, LinkedIn, Bluesky и Mastodon\.$/);
  });
});

describe('limits by network', () => {
  it('names a limit only for a network that is live', () => {
    const model = landingModel('en');
    const live = new Set(model.networks.live.map(item => item.id));
    expect(model.limits.map(item => item.id)).toEqual(
      ['telegram', 'x', 'linkedin', 'bluesky', 'mastodon', 'tumblr', 'discord', 'wordpress', 'blogger', 'ghost', 'misskey', 'pixelfed', 'viber', 'line']);
    for (const item of model.limits) expect(live.has(item.id), item.id).toBe(true);
    expect(model.limits.find(item => item.id === 'blogger')).toEqual({ id: 'blogger', name: 'Blogger', text: landingCopy.en.networks.limits.items.blogger });
    useFlags({ ...productionFlags, AUTOPOST_VIBER_PUBLIC: 'false', AUTOPOST_BLOGGER_PUBLIC: 'false' });
    const closed = landingModel('en').limits.map(item => item.id);
    expect(closed).not.toContain('viber');
    expect(closed).not.toContain('blogger');
    expect(closed).toContain('line');
  });

  it('drops the web studio note once Mastodon opens on the phone', () => {
    const state = landingNetworks();
    expect(state.live.find(item => item.id === 'mastodon')).toMatchObject({ web: true, app: false });
    const opened = { ...state, live: state.live.map(item => item.id === 'mastodon' ? { ...item, app: true } : item) };
    expect(landingModel('en', opened).limits.some(item => item.id === 'mastodon')).toBe(false);
  });

  it.each(marketLocales)('keeps the numbers of the %s copy equal to the limits in the code', locale => {
    const { any, items } = landingCopy[locale].networks.limits;
    const has = (text: string, value: number) => expect(text, `${value} in "${text}"`).toMatch(new RegExp(`(^|\\D)${value}(\\D|$)`));
    has(any, 2);
    has(items.telegram, TELEGRAM_VIDEO_LIMIT / 1024 ** 2);
    has(items.x, X_VIDEO_SECONDS / 60);
    expect(fitsLinkedInFile('mp4', 500_000_000) && !fitsLinkedInFile('mp4', 500_000_001) && !fitsLinkedInFile('mov', 1_000_000)).toBe(true);
    expect(fitsLinkedInDuration(30 * 60) && !fitsLinkedInDuration(30 * 60 + 1)).toBe(true);
    has(items.linkedin, 500);
    has(items.linkedin, 30);
    expect(items.linkedin).toContain('MP4');
    has(items.bluesky, BLUESKY_VIDEO_BYTES / 1e6);
    has(items.bluesky, BLUESKY_VIDEO_SECONDS / 60);
    has(items.tumblr, TUMBLR_VIDEO_BYTES / 1e6);
    has(items.tumblr, TUMBLR_VIDEO_SECONDS / 60);
    has(items.discord, DISCORD_FILE_BYTES / 1024 ** 2);
    has(items.discord, DISCORD_TRANSCODE_SECONDS / 60);
    has(items.viber, VIBER_VIDEO_BYTES / 1e6);
    has(items.viber, VIBER_VIDEO_SECONDS / 60);
    has(items.line, LINE_VIDEO_BYTES / 1e6);
    expect(items.mastodon).toContain('mastodon.social');
    expect(items.wordpress).toContain('WordPress.com');
  });

  it.each(marketLocales)('shows the limits of the live networks on the %s page, closed until opened', async locale => {
    const page = { locale, messages: await landingMessages(locale, false) };
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(createElement(AutopostLanding, { page, androidDownload: false })), 'text/html');
    const block = doc.querySelector('#networks details#network-limits');
    expect(block).not.toBeNull();
    expect(block!.hasAttribute('open')).toBe(false);
    expect(block!.querySelector('summary')?.textContent).toBe(landingCopy[locale].networks.limits.title);
    const model = landingModel(locale);
    expect([...block!.querySelectorAll('dt')].map(node => node.textContent)).toEqual(model.limits.map(item => item.name));
    expect([...block!.querySelectorAll('dd')].map(node => node.textContent)).toEqual(model.limits.map(item => item.text));
  });
});

describe('prices and plurals', () => {
  it('formats prices from the plans in each language', () => {
    expect(PLAN_PRICES).toEqual({ SOLO: { month: 1299, year: 9999 }, STUDIO: { month: 2999, year: 23999 } });
    const ru = landingModel('ru', landingNetworks(false)).pricing;
    const nb = (text: string) => text.replace(/[  ]/g, ' ');
    expect(ru.plans.map(plan => nb(plan.price.month.amount))).toEqual(['0 $', '12,99 $', '29,99 $']);
    expect(ru.plans.map(plan => nb(plan.price.year.amount + ' ' + (plan.price.year.note ?? '')))).toEqual(['0 $ ', '99,99 $ 8,33 $ в месяц', '239,99 $ 20 $ в месяц']);
    expect(nb(ru.save)).toBe('Выгоднее до 36 %');
    const en = landingModel('en', landingNetworks(false)).pricing;
    expect(en.plans.map(plan => plan.price.year.amount)).toEqual(['$0', '$99.99', '$239.99']);
    expect(en.save).toBe('Save up to 36%');
    expect(en.plans.map(plan => plan.cta.href)).toEqual(['/autopost/studio', '/autopost/studio?view=plans', '/autopost/studio?view=plans']);
    expect(landingModel('kk', landingNetworks(false)).pricing.plans[1].cta.href).toBe('/autopost/studio?view=plans');
    expect(landingModel('de', landingNetworks(false)).pricing.plans[1].cta.href).toBe('/autopost/studio?view=plans&lang=de');
  });

  it('declines Russian numbers with Intl.PluralRules', () => {
    const heading = landingCopy.ru.networks.heading;
    expect([1, 2, 5, 21, 22].map(count => plural('ru', heading, count))).toEqual([
      '1 площадка работает уже сейчас', '2 площадки работают уже сейчас', '5 площадок работают уже сейчас',
      '21 площадка работает уже сейчас', '22 площадки работают уже сейчас',
    ]);
    expect(plural('en', landingCopy.en.networks.heading, 1)).toBe('1 network works today');
  });
});

describe('rendered landing', () => {
  it.each(marketLocales)('renders the new page in %s', async locale => {
    const page = { locale, messages: await landingMessages(locale, false) };
    const html = renderToStaticMarkup(createElement(AutopostLanding, { page, androidDownload: false }));
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('h1')?.textContent).toBe(landingCopy[locale].hero.title);
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelector('figure img')?.getAttribute('alt')).toBe(landingCopy[locale].hero.screen);
    for (const id of ['networks', 'pricing', 'faq', 'download']) expect(doc.getElementById(id), id).not.toBeNull();
    expect(doc.getElementById('how')).toBeNull();
    expect(doc.querySelectorAll(`a[aria-label="${landingCopy[locale].appStore.label}"]`).length).toBeGreaterThanOrEqual(2);
    expect(doc.querySelectorAll(`a[aria-label="${landingCopy[locale].googlePlay.label}"][href="https://play.google.com/store/apps/details?id=co.tubeforge.autopost"]`).length).toBeGreaterThanOrEqual(2);
    expect(doc.querySelector(`#download svg[role="img"][aria-label="${landingCopy[locale].download.scan}"] path`)).not.toBeNull();
    expect(doc.querySelectorAll('a[href*="ct=autopost_launch_website"]').length).toBeGreaterThan(0);
    expect(doc.querySelector('a[href^="https://www.youtube.com/t/terms"]')).not.toBeNull();
    expect(doc.querySelector('a[href="https://policies.google.com/privacy"]')).not.toBeNull();
    expect(html).toContain('Britikov Group, Inc.');
    expect(html).toContain('1111B S Governors Ave, STE 39182, Dover, DE 19904');
    expect(doc.querySelector('a[href*="/help"]')).not.toBeNull();
    expect(doc.querySelector('a[href$="/status"]')).not.toBeNull();
    expect(doc.querySelector('a[href$="/changelog"]')).not.toBeNull();
    expect(doc.querySelectorAll('[aria-pressed]')).toHaveLength(2);
    expect(doc.querySelector('[aria-pressed="true"]')?.textContent).toBe(landingCopy[locale].pricing.yearly);
    expect(doc.querySelectorAll('#faq details summary').length).toBeGreaterThanOrEqual(6);
    expect(doc.querySelectorAll('img:not([alt])')).toHaveLength(0);
    expect(html).not.toMatch(/[\u2013\u2014]/);
  });

  it.each(['en', 'ru', 'de'] as const)('names every network in words, with no logo drawn by us, and labels every network that is not open yet (%s)', async locale => {
    const page = { locale, messages: await landingMessages(locale, false) };
    const html = renderToStaticMarkup(createElement(AutopostLanding, { page, androidDownload: false }));
    // Brand colours of the logos the page used to draw (YouTube, Instagram, TikTok, Facebook, LinkedIn, Telegram, Bluesky, Discord, Pinterest and others).
    expect(html).not.toMatch(/#FF0000|#FF0033|#E4405F|#25F4EE|#FE2C55|#0866FF|#0A66C2|#26A5E4|#1185FE|#5865F2|#E60023|#6364FF|#06C755|#7360F2|#0077FF|#FF7700|#21759B|#001935|#1AB7EA/i);
    expect(html).not.toMatch(/grayscale|opacity:\s*0\.55/);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.body.textContent).toContain('LinkedIn');
    expect(doc.body.textContent).toContain('Telegram');
    const soon = [...doc.querySelectorAll('[data-soon]')];
    const item = (name: string) => soon.find(li => li.querySelector('span.font-medium')?.textContent === name);
    for (const name of ['TikTok', 'Instagram', 'Pinterest', 'Vimeo', 'VK', 'OK']) {
      expect(item(name)?.getAttribute('data-soon'), name).toBe('closed');
      expect(item(name)?.textContent, name).toContain(landingCopy[locale].networks.soonAwaiting);
    }
    // Network items carry no picture (the section's only svg is the chevron of the limits list).
    expect(doc.querySelectorAll('#networks li svg')).toHaveLength(0);
    expect(doc.querySelectorAll('#networks li').length).toBeGreaterThan(10);
    // The hero figure (the phone and its cards) comes first; the QR code in #download is our own picture.
    expect(doc.querySelector('figure')?.querySelectorAll('svg')).toHaveLength(0);
    for (const li of soon.filter(li => li.getAttribute('data-soon') === 'testing')) expect(li.textContent).toContain(landingCopy[locale].networks.soonTesting);
    expect(doc.querySelector('footer')?.textContent).toContain(independenceNote[locale]);
  });

  it.each(marketLocales)('makes no claim about a network review, approval or partnership and does not mention Snapchat (%s)', async locale => {
    const page = { locale, messages: await landingMessages(locale, false) };
    const html = renderToStaticMarkup(createElement(AutopostLanding, { page, androidDownload: false }));
    // The independence line in the footer says the networks do not endorse us; that is the one allowed mention.
    const text = (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(independenceNote[locale], '');
    const claims = /approv|review|partner|certif|одобр|партн|сертиф|aprova|aprob|parceir|Freigabe|genehmig|validation|мақұлда|серіктес/i;
    expect(text).not.toMatch(claims);
    expect(html).not.toMatch(/snapchat|snap inc/i);
    for (const all of [false, true]) {
      const model = landingModel(locale, landingNetworks(all));
      expect(model.soonText + ' ' + model.faq.map(item => item.answer).join(' ')).not.toMatch(claims);
    }
  });

  it('keeps the metadata in step with the page', () => {
    const metadata = landingMetadata('ru');
    expect(metadata.title).toEqual({ absolute: 'Автопостинг видео в YouTube, Telegram, X и другие сети | Автопостинг видео' });
    expect(metadata.description).toBe('Загрузите видео один раз и опубликуйте его по расписанию в YouTube, Telegram, X, LinkedIn, Bluesky и других сетях. Бесплатно до трёх каналов. Браузер, iPhone и Android.');
  });
});
