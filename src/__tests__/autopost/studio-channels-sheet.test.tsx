import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioChannel, StudioData } from '@/app/autopost/studio/studio-api';
import * as studioApi from '@/app/autopost/studio/studio-api';
import { ChannelsSheet } from '@/app/autopost/studio/ChannelsSheet';
import { ChannelRail, ChannelsPanel } from '@/app/autopost/studio/ChannelsPanel';
import { Studio } from '@/app/autopost/studio/Studio';

/** The address bar of the test: push and replace change it, back returns to the previous one. */
const nav = vi.hoisted(() => {
  const state = { query: '', history: [] as string[], push: (url: string) => {}, replace: (url: string) => {}, back: () => {} };
  const queryOf = (url: string) => url.split('?')[1] ?? '';
  state.push = (url: string) => { state.history.push(state.query); state.query = queryOf(url); };
  state.replace = (url: string) => { state.query = queryOf(url); };
  state.back = () => { state.query = state.history.pop() ?? ''; };
  return state;
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: (url: string) => nav.push(url), replace: (url: string) => nav.replace(url), back: () => nav.back() }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/image', () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }));
vi.mock('@/app/autopost/InstallStudio', () => ({ InstallStudio: () => null }));

const channel: StudioChannel = {
  id: 'c1', title: 'Kitchen', platform: 'youtube', thumbnail: null, subscribers: 0, accessEndsAt: null, connection: 'ok',
  available: true, autopostEnabled: true, pausedUntil: null, dailyCap: 2, stockCount: 0, scheduledCount: 0,
  failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null, lastPublishedAt: null,
  createdAt: '2026-11-01T00:00:00Z', rules: { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 40, timezone: 'UTC' },
};
const lost: StudioChannel = { ...channel, id: 'c2', title: 'Reels', platform: 'instagram', connection: 'lost' };
const networks = { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, tiktok: false, instagram: true };
const data: StudioData = { networks, channels: [channel, lost], posts: [] };

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  nav.query = 'lang=ru';
  nav.history = [];
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.localStorage.clear(); });

const openStudio = async (studio: StudioData = data) => {
  vi.spyOn(studioApi, 'studioRequest').mockResolvedValue(studio);
  const view = render(<Studio initialLanguage="ru" />);
  const rerender = () => view.rerender(<Studio initialLanguage="ru" />);
  return { ...view, rerender };
};

describe('channels beside the schedule', () => {
  it('opens a channel from the rail over the schedule and closes back to it', async () => {
    const { rerender } = await openStudio();
    fireEvent.click(await screen.findByRole('button', { name: /^Reels/ }));
    expect(nav.query).toBe('view=channels&lang=ru');
    rerender();
    const sheet = await screen.findByRole('dialog', { name: 'Каналы' });
    // The schedule stays behind the panel with its tabs.
    expect(screen.getByRole('button', { name: 'Расписание' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Публикации');
    expect(within(sheet).getByRole('heading', { name: 'Подключить площадку' })).toBeInTheDocument();
    expect(sheet.querySelector('[data-opened]')?.textContent).toContain('Reels');
    await waitFor(() => expect(document.activeElement?.id).toBe('studio-channel-c2'));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Закрыть' }));
    expect(nav.query).toBe('lang=ru');
    rerender();
    expect(screen.queryByRole('dialog', { name: 'Каналы' })).toBeNull();
  });

  it('closes on Escape and opens the platforms from the header of the rail', async () => {
    const { rerender } = await openStudio();
    fireEvent.click(await screen.findByRole('button', { name: 'Подключить канал' }));
    rerender();
    const sheet = await screen.findByRole('dialog', { name: 'Каналы' });
    await waitFor(() => expect(document.activeElement?.id).toBe('studio-add-channels'));
    act(() => { sheet.dispatchEvent(new Event('cancel', { cancelable: true })); });
    expect(nav.query).toBe('lang=ru');
  });

  it('shows the result of a connection inside the panel and closes without going back to the network', async () => {
    nav.query = 'view=channels&platform=youtube&status=ok&channelId=c1&lang=ru';
    await openStudio();
    const sheet = await screen.findByRole('dialog', { name: 'Каналы' });
    expect(within(sheet).getByRole('status').textContent).toBe('Канал подключён · Kitchen');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Закрыть' }));
    expect(nav.query).toBe('lang=ru');
    expect(nav.history).toEqual([]);
  });

  it('keeps the list of platforms in place of the schedule for an empty account', async () => {
    nav.query = 'view=channels&lang=ru';
    await openStudio({ networks, channels: [], posts: [] });
    expect(await screen.findByRole('heading', { name: 'Подключите первый канал' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('channel rail', () => {
  it('puts channels that need attention first and opens each one in the panel', () => {
    const openChannels = vi.fn();
    const many = [0, 1, 2, 3, 4, 5].map(n => ({ ...channel, id: 'r' + n, title: 'Channel ' + n }));
    render(<ChannelRail channels={[...many, lost]} lang="ru" openChannels={openChannels} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[0].textContent).toBe('RReelsInstagramТребуется подключение');
    expect(screen.queryByText('Channel 4')).toBeNull();
    fireEvent.click(within(rows[1]).getByRole('button'));
    expect(openChannels).toHaveBeenLastCalledWith({ channelId: 'r0' });
    fireEvent.click(screen.getByRole('button', { name: 'Подключить канал' }));
    expect(openChannels).toHaveBeenLastCalledWith({ add: true });
    fireEvent.click(screen.getByRole('button', { name: 'Все каналы · 7' }));
    expect(openChannels).toHaveBeenLastCalledWith();
  });
});

describe('channels panel inside the sheet', () => {
  it('stacks in one column and keeps the Facebook button under its text on a phone', () => {
    const { container } = render(<ChannelsPanel lang="ru" layout="sheet" data={{ ...data, networks: { ...networks, facebook: true } }}
      connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
    expect((container.firstChild as HTMLElement).className).not.toContain('xl:grid-cols');
    expect(screen.getByRole('button', { name: 'Продолжить через Facebook' }).className).toContain('col-start-2');
  });

  it('closes through the close button', () => {
    const onClose = vi.fn();
    render(<ChannelsSheet lang="en" title="Channels" onClose={onClose}><p>Body</p></ChannelsSheet>);
    expect(screen.getByRole('dialog', { name: 'Channels' })).toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
