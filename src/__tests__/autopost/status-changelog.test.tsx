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
import { summarizeHealth, NETWORK_LATE_LIMIT, QUEUE_LATE_LIMIT, QUEUE_STUCK_LIMIT } from '@/app/autopost/status-copy/health';
import { changelog, changelogPath, statusCopy, statusPath } from '@/app/autopost/status-copy';
import { studioLanguages } from '@/app/autopost/market-locales';

const dash = /[–—]/;
const html = async (el: Promise<React.ReactElement>) => new DOMParser().parseFromString(renderToStaticMarkup(await el), 'text/html');
const item = (id: 'youtube' | 'telegram' | 'tiktok' | 'mastodon' | 'instagram', name: string, review = false) => ({ id, name, web: true, app: true, review });
const networks = {
  live: [item('youtube', 'YouTube'), item('telegram', 'Telegram'), item('mastodon', 'Mastodon')],
  update: [], soon: [item('instagram', 'Instagram', true), item('tiktok', 'TikTok', true)], web: [], phone: [], appUpdateLive: true,
};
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
    expect(doc.body.textContent).not.toMatch(/\{(time|name|names)\}/);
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
