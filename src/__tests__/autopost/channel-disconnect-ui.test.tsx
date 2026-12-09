import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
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

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('asks first and sends nothing when the creator cancels', () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  panel('en');
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Demo' }));
  expect(confirm.mock.calls[0][0]).toContain('Posts already published stay on Instagram');
  expect(fetch).not.toHaveBeenCalled();
});

it('disconnects the channel and refreshes the studio', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ disconnected: true }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const refresh = vi.fn();
  panel('en', refresh);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Disconnect Demo' })); });
  expect(fetch.mock.calls[0][0]).toMatch(/\/channels\/ig-1\/disconnect$/);
  expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  expect(refresh).toHaveBeenCalled();
});

it('explains an upload in progress instead of failing silently', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'upload_in_progress', message: 'x' } }), { status: 409 })));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  panel('en');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Disconnect Demo' })); });
  expect(screen.getByRole('alert').textContent).toBe('A video is uploading right now. Try again in a few minutes.');
});

it.each(studioLanguages)('offers disconnection in %s', lang => {
  vi.stubGlobal('fetch', vi.fn());
  panel(lang);
  expect(screen.getAllByRole('button').some(b => (b.getAttribute('aria-label') ?? '').endsWith(' Demo') && b.textContent!.length > 0)).toBe(true);
});
