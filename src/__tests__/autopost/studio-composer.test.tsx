import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelsPanel } from '@/app/autopost/studio/ChannelsPanel';
import { EmptySchedule } from '@/app/autopost/studio/EmptySchedule';
import { Composer } from '@/app/autopost/studio/Composer';
import type { StudioChannel, StudioData } from '@/app/autopost/studio/studio-api';

const channel: StudioChannel = {
  id: 'test-yt', title: 'One Minute Kitchen', platform: 'youtube', thumbnail: null, subscribers: 0,
  connection: 'ok', available: true, autopostEnabled: true, pausedUntil: null, dailyCap: 2, stockCount: 0,
  scheduledCount: 2, failedCount: 0, quotaWaiting: 0, published7d: 0, nextPublishAt: null,
  lastPublishedAt: null, createdAt: '2026-11-01T10:00:00.000Z',
  rules: { slotTimes: [], weekdays: [], postsPerDay: 2, minGapMinutes: 40, timezone: 'UTC' },
};
const data: StudioData = { networks: { youtube: true, instagram: false, tiktok: false }, channels: [channel], posts: [] };

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  HTMLDialogElement.prototype.close = function() { this.open = false; };
  URL.createObjectURL = vi.fn(() => 'blob:qa-video');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe('browser publishing workspace', () => {
  it('offers only approved networks and opens the channel-specific composer', () => {
    const create = vi.fn(); const connect = vi.fn();
    render(<ChannelsPanel lang="en" data={data} create={create} connect={connect} opening={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add video' }));
    expect(create).toHaveBeenCalledWith(channel.id);
    fireEvent.click(screen.getByRole('button', { name: 'Connect YouTube' }));
    expect(connect).toHaveBeenCalledWith('youtube');
    expect(screen.queryByRole('button', { name: 'Connect TikTok' })).toBeNull();
  });
  it('gives an empty account a first connection action', () => {
    render(<ChannelsPanel lang="ru" data={{ ...data, channels: [] }} create={vi.fn()} connect={vi.fn()} opening="youtube" />);
    expect(screen.getByRole('heading', { name: 'Подключите первый канал' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Открываем YouTube' })).toBeDisabled();
    expect(screen.queryByRole('heading', { name: 'Мои каналы' })).toBeNull();
  });
  it('opens a draft for a single valid video and explains a rejected selection', () => {
    const create = vi.fn();
    render(<EmptySchedule lang="en" create={create} />);
    const picker = screen.getByLabelText('Choose video');
    fireEvent.change(picker, { target: { files: [new File(['text'], 'a.txt')] } });
    expect(screen.getByRole('alert')).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    const video = new File(['video'], 'lake.mp4', { type: 'video/mp4' });
    fireEvent.change(picker, { target: { files: [video] } });
    expect(create).toHaveBeenCalledWith(video);
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('prepares the selected channel, file and calendar day but still needs explicit publishing settings', () => {
    const file = new File(['media'], 'a short walk.mp4', { type: 'video/mp4' });
    render(<Composer lang="en" channels={[channel]} initial={{ channelId: channel.id, file, day: '2026-12-03' }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Channel' })).toHaveValue(channel.id);
    expect(screen.getByLabelText('Publish date')).toHaveValue('2026-12-03');
    expect(screen.getByLabelText('Title')).toHaveValue('a short walk');
    expect(screen.getByRole('combobox', { name: 'Visibility' })).toHaveValue('');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Schedule video' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Walk by the lake' } });
    expect(within(screen.getByRole('figure')).getByText('Walk by the lake')).toBeVisible();
    expect(within(screen.getByRole('figure')).getByText(channel.title)).toBeVisible();
  });
});
