import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { StudioChannel } from '@/app/autopost/studio/studio-api';
import { ChannelsPanel } from '@/app/autopost/studio/ChannelsPanel';
import { studioLanguages } from '@/app/autopost/market-locales';

const channel: StudioChannel = {
  id: 'ig-1', title: 'Demo', platform: 'instagram', thumbnail: null, subscribers: 0, connection: 'ok',
  available: true, autopostEnabled: true, pausedUntil: null, dailyCap: 2, stockCount: 0, scheduledCount: 0,
  failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null, lastPublishedAt: null,
  createdAt: '2026-11-01T00:00:00Z', rules: { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 40, timezone: 'UTC' },
};
const panel = (lang: (typeof studioLanguages)[number], refresh = () => {}) => render(<ChannelsPanel lang={lang}
  data={{ networks: { youtube: true, bluesky: false, facebook: false, tiktok: true, instagram: true }, channels: [channel], posts: [] }}
  connect={() => {}} opening={null} create={() => {}} refresh={refresh} onRulesSaved={() => {}} />);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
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

it('says a Threads profile needs reconnecting when Threads rejects its token', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'reconnect', message: 'Reconnect this Threads profile' } }), { status: 409 })));
  await act(async () => { render(<ChannelsPanel lang="en"
    data={{ networks: { youtube: true, bluesky: false, facebook: false, tiktok: true, instagram: true }, channels: [channel], posts: [],
      threads: { canConnect: true, profiles: [{ id: 'threads:42', expired: false, canPublish: true }] } }}
    connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />); });
  expect(await screen.findByText('Reconnect required')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reconnect' })).toBeTruthy();
});
