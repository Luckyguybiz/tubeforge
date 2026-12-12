import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServiceHealth } from '@/app/autopost/status-copy/health';

const health = vi.hoisted(() => ({ value: null as unknown as ServiceHealth }));
vi.mock('@/app/autopost/status-copy/health', async importOriginal => ({
  ...(await importOriginal<typeof import('@/app/autopost/status-copy/health')>()),
  serviceHealth: async () => health.value,
}));

import StatusPage from '@/app/autopost/[language]/status/page';
import ChangelogPage from '@/app/autopost/[language]/changelog/page';
import { deliveryNote, deliveryTold, lateWhere, stuckWhere, summarizeHealth, DELIVERY_PERCENT_FROM, PHONE_APP_REF, NETWORK_LATE_LIMIT, QUEUE_LATE_LIMIT, QUEUE_STUCK_LIMIT } from '@/app/autopost/status-copy/health';
import { changelog, changelogPath, statusCopy, statusPath } from '@/app/autopost/status-copy';
import { marketLang, studioLanguages } from '@/app/autopost/market-locales';
import { AUTOPOST_REF } from '@/lib/autopost/service';

const dash = /[–—]/;
const html = async (el: Promise<React.ReactElement>) => new DOMParser().parseFromString(renderToStaticMarkup(await el), 'text/html');
const item = (id: 'youtube' | 'telegram' | 'tiktok' | 'mastodon' | 'instagram', name: string, review = false) => ({ id, name, web: true, app: true, review });
const networks = {
  live: [item('youtube', 'YouTube'), item('telegram', 'Telegram'), item('mastodon', 'Mastodon')],
  update: [], soon: [item('instagram', 'Instagram', true), item('tiktok', 'TikTok', true)], web: [], phone: [], appUpdateLive: true,
};
/** Posts that went out and posts that failed, for the last day and the last week. */
const counts = (dayDone: number, dayFailed: number, weekDone = dayDone, weekFailed = dayFailed) =>
  ({ day: { done: dayDone, failed: dayFailed }, week: { done: weekDone, failed: weekFailed } });
const studioOnly = { ...networks, live: [...networks.live.slice(0, 2), { ...item('mastodon', 'Mastodon'), app: false }] };
const placeholder = /\{(time|name|names|period|result|share|count)\}/;
const base = { now: new Date('2026-12-09T17:30:00Z'), databaseOk: true, lateTotal: 0, stuckTotal: 0, lateByPlatform: {}, reachable: { youtube: true, telegram: true }, tiktokWebOpen: false, networks };

describe('service health', () => {
  it('is operational with no late posts and every API answering', () => {
    const h = summarizeHealth(base);
    expect([h.site, h.queue, ...h.networks.map(n => n.state)]).toEqual(Array(5).fill('operational'));
    expect(h.waiting).toEqual(['Instagram', 'TikTok']);
    expect(h.tiktokWebPending).toBe(false);
  });

  it('marks a network whose API does not answer as down and keeps self hosted networks without a probe operational', () => {
    const h = summarizeHealth({ ...base, reachable: { youtube: true, telegram: false } });
    expect(h.networks.map(n => [n.id, n.state])).toEqual([['youtube', 'operational'], ['telegram', 'down'], ['mastodon', 'operational']]);
  });

  it('needs several late posts before it calls the queue or a network delayed', () => {
    expect(summarizeHealth({ ...base, lateTotal: QUEUE_LATE_LIMIT - 1 }).queue).toBe('operational');
    expect(summarizeHealth({ ...base, lateTotal: QUEUE_LATE_LIMIT }).queue).toBe('delayed');
    expect(summarizeHealth({ ...base, stuckTotal: QUEUE_STUCK_LIMIT }).queue).toBe('delayed');
    const h = summarizeHealth({ ...base, lateByPlatform: { YOUTUBE: NETWORK_LATE_LIMIT, TELEGRAM: NETWORK_LATE_LIMIT - 1 } });
    expect(h.networks.find(n => n.id === 'youtube')?.state).toBe('delayed');
    expect(h.networks.find(n => n.id === 'telegram')?.state).toBe('operational');
  });

  it('reports the site and the queue down when the database fails', () => {
    const h = summarizeHealth({ ...base, databaseOk: false });
    expect([h.site, h.queue]).toEqual(['down', 'down']);
  });

  it('flags the TikTok web sign-in only while TikTok is public and the web access is closed', () => {
    const live = { ...networks, live: [...networks.live, item('tiktok', 'TikTok', true)], soon: [] };
    expect(summarizeHealth({ ...base, networks: live }).tiktokWebPending).toBe(true);
    expect(summarizeHealth({ ...base, networks: live, tiktokWebOpen: true }).tiktokWebPending).toBe(false);
  });
});

describe('what counts as late and stuck', () => {
  const now = new Date('2026-12-09T17:30:00Z');

  it('leaves the reserve of the phone app out of the late posts', () => {
    // The processor never takes a post without a time that the phone app owns: it waits for a slot on purpose.
    expect(PHONE_APP_REF).toBe(AUTOPOST_REF);
    const before = { lt: new Date('2026-12-09T17:10:00Z') };
    expect(lateWhere(now)).toEqual({ status: 'QUEUED', OR: [
      { scheduledAt: before },
      { scheduledAt: null, createdAt: before, OR: [{ consumerRef: null }, { consumerRef: { not: 'autopost-app' } }] },
    ] });
  });

  it('does not call a post YouTube has accepted stuck: its confirmation may take a day', () => {
    expect(stuckWhere(now)).toEqual({ status: 'UPLOADING', youtubeVideoId: null, startedAt: { lt: new Date('2026-12-09T16:30:00Z') } });
  });
});

describe('publishing results', () => {
  it('uses words below the sample threshold and a share rounded down from it', () => {
    // Nothing published is not the same as nothing failed.
    expect(deliveryNote({ done: 0, failed: 0 })).toEqual({ kind: 'none' });
    expect(deliveryNote({ done: 1, failed: 0 })).toEqual({ kind: 'clean' });
    expect(deliveryNote({ done: DELIVERY_PERCENT_FROM - 1, failed: 0 })).toEqual({ kind: 'clean' });
    expect(deliveryNote({ done: 1, failed: 1 })).toEqual({ kind: 'some' });
    expect(deliveryNote({ done: DELIVERY_PERCENT_FROM - 2, failed: 1 })).toEqual({ kind: 'some' });
    expect(deliveryNote({ done: DELIVERY_PERCENT_FROM, failed: 0 })).toEqual({ kind: 'share', share: 1 });
    expect(deliveryNote({ done: DELIVERY_PERCENT_FROM - 1, failed: 1 })).toEqual({ kind: 'share', share: 0.99 });
    // 9999 of 10000 is 99.99 %: it must not read as 100 % while a post failed.
    expect(deliveryNote({ done: 9999, failed: 1 })).toEqual({ kind: 'share', share: 0.999 });
  });

  it('gives every network of the queue its own results and the queue the total of all platforms', () => {
    const h = summarizeHealth({ ...base, delivered: { YOUTUBE: counts(2, 0, 150, 3), TELEGRAM: counts(1, 1), TIKTOK: counts(0, 0, 4, 0) } });
    const of = (id: string) => h.networks.find(n => n.id === id)?.delivery;
    expect(of('youtube')).toEqual({ day: { kind: 'clean' }, week: { kind: 'share', share: 0.98 } });
    expect(of('telegram')).toEqual({ day: { kind: 'some' }, week: { kind: 'some' } });
    expect(of('mastodon')).toEqual({ day: { kind: 'none' }, week: { kind: 'none' } });
    // TikTok is closed to the public here, its posts still belong to the queue: 155 of 159 in the week.
    expect(h.delivery).toEqual({ day: { kind: 'some' }, week: { kind: 'share', share: 0.974 } });
  });

  it('says nothing about a network that does not publish through the queue, or while the database is down', () => {
    const h = summarizeHealth({ ...base, networks: studioOnly, delivered: { MASTODON: counts(5, 5) } });
    expect(h.networks.find(n => n.id === 'mastodon')?.delivery).toBeNull();
    expect(h.networks.find(n => n.id === 'youtube')?.delivery).toEqual({ day: { kind: 'none' }, week: { kind: 'none' } });
    const down = summarizeHealth({ ...base, databaseOk: false, delivered: { YOUTUBE: counts(200, 0) } });
    expect(down.delivery).toBeNull();
    expect(down.networks.map(n => n.delivery)).toEqual([null, null, null]);
  });

  it('tells a failure or a share anywhere, and a quiet period only for the queue as a whole', () => {
    for (const whole of [true, false]) {
      expect(deliveryTold({ kind: 'none' }, whole)).toBe(false);
      expect(deliveryTold({ kind: 'some' }, whole)).toBe(true);
      expect(deliveryTold({ kind: 'share', share: 1 }, whole)).toBe(true);
    }
    expect(deliveryTold({ kind: 'clean' }, true)).toBe(true);
    // Under one network the same words would show which networks are in use.
    expect(deliveryTold({ kind: 'clean' }, false)).toBe(false);
  });
});

describe('status page', () => {
  beforeEach(() => { health.value = summarizeHealth(base); });

  it.each(studioLanguages)('shows every component in %s', async lang => {
    const doc = await html(StatusPage({ params: Promise.resolve({ language: lang }) }));
    expect(doc.querySelector('h1')?.textContent).toBe(statusCopy[lang].statusTitle);
    expect(doc.querySelector('[role="status"]')?.getAttribute('data-overall')).toBe('operational');
    expect(doc.querySelector('[role="status"]')?.textContent).toContain(statusCopy[lang].allOk);
    expect(doc.querySelector('[role="status"]')?.textContent).toContain('17:30');
    for (const id of ['youtube', 'telegram', 'mastodon']) expect(doc.querySelector(`[data-network="${id}"]`), id).not.toBeNull();
    expect(doc.querySelector(`a[href="${changelogPath(lang)}"]`)).not.toBeNull();
    expect(doc.body.textContent).toContain('Instagram');
    expect(doc.body.textContent).toContain('Britikov Group, Inc.');
    expect(doc.body.textContent).not.toMatch(dash);
    expect(doc.body.textContent).not.toMatch(placeholder);
  });

  it.each(studioLanguages)('names the closed networks without a review or approval claim and shows no network logo in %s', async lang => {
    const claims = /approv|review|partner|certif|одобр|провер|партн|aprova|aprob|revis|analis|parceir|Freigabe|prüft|genehmig|valid|examin|approuv/i;
    for (const text of [statusCopy[lang].tiktokWeb, statusCopy[lang].tiktokPending, statusCopy[lang].closedGuide, statusCopy[lang].reviewWaiting]) {
      expect(text).not.toMatch(claims);
      expect(text).not.toMatch(dash);
    }
    const live = { ...networks, live: [...networks.live, item('tiktok', 'TikTok')], soon: [item('instagram', 'Instagram', true)] };
    health.value = summarizeHealth({ ...base, networks: live });
    const doc = await html(StatusPage({ params: Promise.resolve({ language: lang }) }));
    expect(doc.body.textContent).toContain(statusCopy[lang].reviewWaiting.replace('{names}', 'Instagram'));
    expect(doc.body.textContent).toContain(statusCopy[lang].tiktokWeb);
    // Every network is named in words with the first letter on a neutral tile; we never draw a network's logo.
    expect(doc.querySelectorAll('[data-network] svg')).toHaveLength(0);
    expect(doc.querySelector('[data-network="youtube"]')?.textContent).toContain('YouTube');
  });

  it('explains a network that does not answer and the late queue', async () => {
    health.value = summarizeHealth({ ...base, lateTotal: QUEUE_LATE_LIMIT, reachable: { youtube: false, telegram: true } });
    const doc = await html(StatusPage({ params: Promise.resolve({ language: 'en' }) }));
    expect(doc.querySelector('[role="status"]')?.getAttribute('data-overall')).toBe('down');
    expect(doc.querySelector('[role="status"]')?.textContent).toContain(statusCopy.en.someIssues);
    expect(doc.querySelector('[data-network="youtube"]')?.textContent).toContain('The YouTube API does not respond to us right now.');
    expect(doc.querySelector('[data-component="queue"]')?.textContent).toContain(statusCopy.en.details.queueDelayed);
  });
});

describe('status page publishing results', () => {
  const page = async (lang: (typeof studioLanguages)[number]) => html(StatusPage({ params: Promise.resolve({ language: lang }) }));
  const line = (lang: (typeof studioLanguages)[number], period: 'day' | 'week', result: string) => {
    const c = statusCopy[lang].delivery;
    return c.line.replace('{period}', c[period]).replace('{result}', result);
  };

  it.each(studioLanguages)('uses words and keeps the volumes private for a small sample in %s', async lang => {
    health.value = summarizeHealth({ ...base, delivered: { YOUTUBE: counts(7, 0, 31, 2) } });
    const doc = await page(lang);
    const c = statusCopy[lang].delivery;
    const expected = line(lang, 'day', c.clean) + ' · ' + line(lang, 'week', c.some);
    const row = doc.querySelector('[data-network="youtube"] [data-delivery]');
    expect(row?.getAttribute('data-delivery')).toBe('clean some');
    // The whole text of the line is the two periods in words: the 7, 31 and 2 behind them are not on the page.
    expect(row?.textContent).toBe(expected);
    expect(doc.querySelector('[data-component="queue"] [data-delivery]')?.textContent).toBe(expected);
    // Nothing was published to Telegram: "no failed posts" there would be a claim without data.
    expect(doc.querySelector('[data-network="telegram"] [data-delivery]')).toBeNull();
    expect(doc.querySelector('[data-delivery-note]')?.textContent).toBe(c.note.replace('{count}', String(DELIVERY_PERCENT_FROM)));
    expect(doc.body.textContent).not.toMatch(dash);
    expect(doc.body.textContent).not.toMatch(placeholder);
  });

  it.each(studioLanguages)('shows a share once the period has enough posts in %s', async lang => {
    health.value = summarizeHealth({ ...base, delivered: { YOUTUBE: counts(120, 1, 900, 9) } });
    const doc = await page(lang);
    const c = statusCopy[lang].delivery;
    const percent = (share: number) => new Intl.NumberFormat(marketLang(lang), { style: 'percent', maximumFractionDigits: 1 }).format(share);
    const row = doc.querySelector('[data-network="youtube"] [data-delivery]');
    expect(row?.getAttribute('data-delivery')).toBe('share share');
    // 120 of 121 is 99.17 %, 900 of 909 is 99.01 %: both rounded down to a tenth.
    expect(row?.textContent).toBe(line(lang, 'day', c.share.replace('{share}', percent(0.991))) + ' · ' + line(lang, 'week', c.share.replace('{share}', percent(0.99))));
    expect(doc.body.textContent).not.toMatch(dash);
    expect(doc.body.textContent).not.toMatch(placeholder);
  });

  it('reads naturally in English and in Russian', async () => {
    health.value = summarizeHealth({ ...base, delivered: { YOUTUBE: counts(120, 1, 300, 1), TELEGRAM: counts(1, 0, 4, 1) } });
    const en = await page('en'), ru = await page('ru');
    const text = (doc: Document, id: string) => doc.querySelector(`[data-network="${id}"] [data-delivery]`)?.textContent;
    expect(text(en, 'youtube')).toBe('Last 24 hours: 99.1% of posts went out · Last 7 days: 99.6% of posts went out');
    expect(text(en, 'telegram')).toBe('Last 24 hours: no failed posts · Last 7 days: some posts failed');
    expect(text(en, 'mastodon')).toBeUndefined();
    expect(text(ru, 'youtube')).toMatch(/^За 24 часа: вышло 99,1\s%\sпубликаций · За 7 дней: вышло 99,6\s%\sпубликаций$/);
    expect(text(ru, 'telegram')).toBe('За 24 часа: сбоев публикации не было · За 7 дней: часть публикаций не вышла');
    expect(text(ru, 'mastodon')).toBeUndefined();
  });

  it.each(studioLanguages)('keeps a quiet week to one line under the queue in %s', async lang => {
    health.value = summarizeHealth({ ...base, delivered: { YOUTUBE: counts(1, 0, 3, 0), TELEGRAM: counts(0, 0, 2, 0) } });
    const doc = await page(lang);
    // A week without a failed post covers its last day: one period is enough.
    expect(doc.querySelector('[data-component="queue"] [data-delivery]')?.textContent).toBe(line(lang, 'week', statusCopy[lang].delivery.clean));
    expect(doc.querySelectorAll('[data-network] [data-delivery]')).toHaveLength(0);
    expect(doc.querySelector('[data-delivery-note]')).not.toBeNull();
    expect(doc.body.textContent).not.toMatch(dash);
    expect(doc.body.textContent).not.toMatch(placeholder);
  });

  it('says nothing at all while nothing was published', async () => {
    health.value = summarizeHealth(base);
    const doc = await page('en');
    expect(doc.querySelectorAll('[data-delivery]')).toHaveLength(0);
    expect(doc.querySelector('[data-delivery-note]')).toBeNull();
  });

  it('drops the day from the line when the day had no posts', async () => {
    health.value = summarizeHealth({ ...base, delivered: { TELEGRAM: counts(0, 0, 4, 1) } });
    const doc = await page('en');
    expect(doc.querySelector('[data-network="telegram"] [data-delivery]')?.textContent).toBe('Last 7 days: some posts failed');
    expect(doc.querySelector('[data-component="queue"] [data-delivery]')?.textContent).toBe('Last 7 days: some posts failed');
  });

  it('leaves the results out for a network without queue data and when the database is down', async () => {
    health.value = summarizeHealth({ ...base, networks: studioOnly, delivered: { YOUTUBE: counts(1, 1), MASTODON: counts(1, 1) } });
    let doc = await page('en');
    expect(doc.querySelector('[data-network="mastodon"] [data-delivery]')).toBeNull();
    expect(doc.querySelector('[data-network="youtube"] [data-delivery]')).not.toBeNull();
    health.value = summarizeHealth({ ...base, databaseOk: false });
    doc = await page('en');
    expect(doc.querySelectorAll('[data-delivery]')).toHaveLength(0);
    expect(doc.querySelector('[data-delivery-note]')).toBeNull();
  });
});

describe('changelog', () => {
  it('keeps entries newest first with the same number of items in every language', () => {
    const dates = changelog.map(entry => entry.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    for (const entry of changelog) for (const lang of studioLanguages) {
      expect(entry.items[lang].length, entry.date + ' ' + lang).toBe(entry.items.en.length);
      for (const text of entry.items[lang]) expect(text, entry.date + ' ' + lang).not.toMatch(dash);
    }
  });

  it.each(studioLanguages)('renders every release in %s', async lang => {
    const doc = await html(ChangelogPage({ params: Promise.resolve({ language: lang }) }));
    expect(doc.querySelector('h1')?.textContent).toBe(statusCopy[lang].changelogTitle);
    expect(doc.querySelectorAll('time')).toHaveLength(changelog.length);
    expect(doc.querySelector('time')?.getAttribute('dateTime')).toBe(changelog[0].date);
    expect(doc.querySelector(`a[href="${statusPath(lang)}"]`)).not.toBeNull();
    expect(doc.body.textContent).not.toMatch(dash);
  });
});
