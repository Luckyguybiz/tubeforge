import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { StudioChannel } from '@/app/autopost/studio/studio-api';
import { ChannelRail, ChannelsPanel } from '@/app/autopost/studio/ChannelsPanel';
import { studioLanguages } from '@/app/autopost/market-locales';

const channel: StudioChannel = {
  id: 'ig-1', title: 'Demo', platform: 'instagram', thumbnail: null, subscribers: 0, accessEndsAt: null, connection: 'ok',
  available: true, autopostEnabled: true, pausedUntil: null, dailyCap: 2, stockCount: 0, scheduledCount: 0,
  failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null, lastPublishedAt: null,
  createdAt: '2026-11-01T00:00:00Z', rules: { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 40, timezone: 'UTC' },
};
const panel = (lang: (typeof studioLanguages)[number], refresh = () => {}) => render(<ChannelsPanel lang={lang}
  data={{ networks: { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, tiktok: true, instagram: true }, channels: [channel], posts: [] }}
  connect={() => {}} opening={null} create={() => {}} refresh={refresh} onRulesSaved={() => {}} />);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.localStorage.clear(); });
const confirmInDialog = async () => {
  await act(async () => { fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' })); });
};

it('asks first and sends nothing when the creator cancels', () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const confirm = vi.spyOn(window, 'confirm');
  panel('en');
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Demo' }));
  const dialog = screen.getByRole('alertdialog');
  expect(within(dialog).getByRole('heading').textContent).toBe('Disconnect “Demo” from the studio?');
  expect(dialog.textContent).toContain('Posts already published stay on Instagram');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(confirm).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('disconnects the channel and refreshes the studio', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ disconnected: true }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const refresh = vi.fn();
  panel('en', refresh);
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Demo' }));
  expect(fetch).not.toHaveBeenCalled();
  await confirmInDialog();
  expect(fetch.mock.calls[0][0]).toMatch(/\/channels\/ig-1\/disconnect$/);
  expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  expect(refresh).toHaveBeenCalled();
});

it('explains an upload in progress instead of failing silently', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'upload_in_progress', message: 'x' } }), { status: 409 })));
  panel('en');
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Demo' }));
  await confirmInDialog();
  expect(screen.getByRole('alert').textContent).toBe('A video is uploading right now. Try again in a few minutes.');
});

it.each(studioLanguages)('offers disconnection in %s', lang => {
  vi.stubGlobal('fetch', vi.fn());
  panel(lang);
  expect(screen.getAllByRole('button').some(b => (b.getAttribute('aria-label') ?? '').endsWith(' Demo') && b.textContent!.length > 0)).toBe(true);
});

it.each(studioLanguages)('asks in its own dialog with a heading and a cancel button in %s', lang => {
  vi.stubGlobal('fetch', vi.fn());
  panel(lang);
  const open = screen.getAllByRole('button').find(b => (b.getAttribute('aria-label') ?? '').endsWith(' Demo'))!;
  fireEvent.click(open);
  const dialog = screen.getByRole('alertdialog');
  expect(within(dialog).getByRole('heading').textContent).toMatch(/Demo.*\?$/);
  expect(within(dialog).getAllByRole('button')).toHaveLength(2);
  expect(dialog.textContent).not.toMatch(/[\u2013\u2014]/);
});

it('shows a Threads channel whose token Threads rejected as Reconnect required and reconnects it through the studio', async () => {
  const connect = vi.fn();
  const threads = { ...channel, id: 'threads:42', title: '@demo', platform: 'threads' as const, connection: 'lost' as const };
  render(<ChannelsPanel lang="en"
    data={{ networks: { youtube: true, bluesky: false, threads: true, linkedin: false, pinterest: false, facebook: false, tiktok: true, instagram: true }, channels: [threads], posts: [] }}
    connect={connect} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
  expect(screen.getByText('@demo')).toBeTruthy();
  expect(screen.getByText('Reconnect required')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Add video/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
  expect(connect).toHaveBeenCalledWith('threads');
});

it('keeps TikTok web sign-in closed until TikTok approves it and points to the phone app instead', () => {
  const connect = vi.fn();
  const tiktok = { ...channel, id: 'tt:1', title: 'Clips', platform: 'tiktok' as const, connection: 'lost' as const };
  render(<ChannelsPanel lang="ru"
    data={{ networks: { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, tiktok: true, instagram: true }, tiktokWebConnect: false, channels: [tiktok], posts: [] }}
    connect={connect} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
  expect(screen.getByText('Требуется подключение')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Подключить заново/ })).toBeNull();
  const text = 'TikTok на сайте заработает, когда TikTok одобрит наш веб-доступ. Подключить TikTok можно уже сейчас в приложении на телефоне.';
  expect(screen.getAllByText(text)).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'Скачать в App Store' }).getAttribute('href')).toBe('https://apps.apple.com/app/id6835879670');
  expect(screen.queryByRole('button', { name: /TikTok/ })).toBeNull();
  expect(connect).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Отключить Clips' })).toBeTruthy();
});

it('lists the first three channels in the rail and links to all of them', () => {
  const openChannels = vi.fn();
  const many = [0, 1, 2, 3].map(n => ({ ...channel, id: 'c' + n, title: 'Channel ' + n }));
  render(<ChannelRail channels={many} lang="ru" openChannels={openChannels} />);
  expect(screen.queryByText('Channel 3')).toBeNull();
  const all = screen.getByRole('button', { name: 'Все каналы · 4' });
  fireEvent.click(all);
  expect(openChannels).toHaveBeenCalledOnce();
});

const mastodonPanel = (lang: (typeof studioLanguages)[number], refresh = () => {}) => render(<ChannelsPanel lang={lang}
  data={{ networks: { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, tiktok: true, instagram: true }, channels: [], posts: [],
    mastodon: { canConnect: false, accountIds: ['mastodon.social:42'] } }}
  connect={() => {}} opening={null} create={() => {}} refresh={refresh} onRulesSaved={() => {}} />);

/** The panel asks mastodon.social for the name of the account when the list opens; without a name the number stays. */
const mastodonFetch = (name: string | null = null) => vi.fn(async (...[url]: [string, RequestInit?]) => /\/mastodon\/profile$/.test(url)
  ? new Response(JSON.stringify(name ? { acct: name } : { error: { code: 'provider_error', message: 'No name' } }), { status: name ? 200 : 502 })
  : new Response(JSON.stringify({ disconnected: true }), { status: 200 }));
const disconnects = (fetch: ReturnType<typeof mastodonFetch>) => fetch.mock.calls.filter(call => /\/mastodon\/disconnect$/.test(call[0]));

it('asks before it disconnects a Mastodon account and says what the studio can no longer do', async () => {
  const fetch = mastodonFetch();
  vi.stubGlobal('fetch', fetch);
  const refresh = vi.fn();
  mastodonPanel('en', refresh);
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect mastodon.social:42' }));
  const dialog = screen.getByRole('alertdialog');
  expect(within(dialog).getByRole('heading').textContent).toBe('Disconnect this mastodon.social account from the studio?');
  expect(dialog.textContent).toContain('The studio will no longer be able to cancel scheduled posts.');
  expect(disconnects(fetch)).toHaveLength(0);
  await confirmInDialog();
  expect(disconnects(fetch)).toHaveLength(1);
  expect(JSON.parse(String(disconnects(fetch)[0][1]?.body))).toEqual({ accountId: 'mastodon.social:42' });
  await waitFor(() => expect(refresh).toHaveBeenCalled());
});

it('keeps the Mastodon account when the creator cancels', () => {
  const fetch = mastodonFetch();
  vi.stubGlobal('fetch', fetch);
  mastodonPanel('en');
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect mastodon.social:42' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(disconnects(fetch)).toHaveLength(0);
});

it('shows the name of the Mastodon account once mastodon.social answers, and its number until then', async () => {
  const fetch = mastodonFetch('clip_maker');
  vi.stubGlobal('fetch', fetch);
  mastodonPanel('en');
  expect(screen.getByText('mastodon.social · #42')).toBeTruthy();
  expect(await screen.findByText('@clip_maker@mastodon.social')).toBeTruthy();
  expect(screen.queryByText('mastodon.social · #42')).toBeNull();
  expect(screen.getByRole('button', { name: 'Disconnect @clip_maker@mastodon.social' })).toBeTruthy();
  const asked = fetch.mock.calls.filter(call => /\/mastodon\/profile$/.test(call[0]));
  expect(asked).toHaveLength(1);
  expect(asked[0][1]?.method).toBe('POST');
  expect(JSON.parse(String(asked[0][1]?.body))).toEqual({ accountId: 'mastodon.social:42' });
});

it('keeps the number when mastodon.social gives no name', async () => {
  const fetch = mastodonFetch();
  vi.stubGlobal('fetch', fetch);
  mastodonPanel('en');
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  await act(async () => {});
  expect(screen.getByText('mastodon.social · #42')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Disconnect mastodon.social:42' })).toBeTruthy();
});

it('forgets the cancellation receipts kept in the browser once the Mastodon account is disconnected', async () => {
  const key = 'autopost.mastodon.scheduled.mastodon.social:42';
  const other = 'autopost.mastodon.scheduled.mastodon.social:43';
  window.localStorage.setItem(key, JSON.stringify([{ scheduledId: '7', scheduledAt: '2035-01-10T10:00:00Z', cancelTicket: 'grant' }]));
  window.localStorage.setItem(other, '[]');
  vi.stubGlobal('fetch', mastodonFetch());
  const refresh = vi.fn();
  mastodonPanel('en', refresh);
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect mastodon.social:42' }));
  expect(window.localStorage.getItem(key)).not.toBeNull();
  await confirmInDialog();
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(window.localStorage.getItem(key)).toBeNull();
  expect(window.localStorage.getItem(other)).toBe('[]');
});

it.each(studioLanguages)('asks about Mastodon with a question and a consequence in %s', lang => {
  vi.stubGlobal('fetch', vi.fn());
  mastodonPanel(lang);
  fireEvent.click(screen.getAllByRole('button').find(b => (b.getAttribute('aria-label') ?? '').endsWith(' mastodon.social:42'))!);
  const dialog = screen.getByRole('alertdialog');
  expect(within(dialog).getByRole('heading').textContent).toMatch(/mastodon\.social.*\?$/);
  expect(dialog.querySelector('#studio-confirm-body')!.textContent!.length).toBeGreaterThan(40);
  expect(dialog.textContent).not.toMatch(/[\u2013\u2014]/);
});
