import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelsPanel } from '@/app/autopost/studio/ChannelsPanel';
import { EmptySchedule } from '@/app/autopost/studio/EmptySchedule';
import { Composer } from '@/app/autopost/studio/Composer';
import type { StudioChannel, StudioData } from '@/app/autopost/studio/studio-api';
import * as studioApi from '@/app/autopost/studio/studio-api';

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
afterEach(() => vi.restoreAllMocks());

describe('browser publishing workspace', () => {
  it('keeps a video and its settings available to retry when storage is temporarily full', async () => {
    const file = new File(['fixture'], 'coast.mp4', { type: 'video/mp4' });
    const upload = vi.spyOn(studioApi, 'uploadStudioVideo')
      .mockRejectedValueOnce(new studioApi.StudioError('storage_full', 'fixture'))
      .mockResolvedValueOnce({ fileId: 'retried-file' });
    const create = vi.spyOn(studioApi, 'studioRequest').mockResolvedValue({ post: { id: 'saved' } });
    const onScheduled = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{ file, channelId: channel.id }} onScheduled={onScheduled} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Visibility' }), { target: { value: 'private' } });
    fireEvent.change(screen.getByRole('combobox', { name: /made for kids/ }), { target: { value: 'no' } });
    fireEvent.click(screen.getByRole('checkbox'));
    const submit = screen.getByRole('button', { name: 'Schedule video' });
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough space on the server');
    expect(screen.getByLabelText('Title')).toHaveValue('coast');
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await waitFor(() => expect(onScheduled).toHaveBeenCalledWith({ id: 'saved' }));
    expect(upload.mock.calls.map(call => call[0])).toEqual([file, file]);
  });
  it('offers only approved networks and opens the channel-specific composer', () => {
    const create = vi.fn(); const connect = vi.fn();
    render(<ChannelsPanel onRulesSaved={vi.fn()} lang="en" data={data} create={create} connect={connect} opening={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add video' }));
    expect(create).toHaveBeenCalledWith(channel.id);
    expect(screen.getByText('Connected channels · 1')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'YouTube, Add another' }));
    expect(connect).toHaveBeenCalledWith('youtube');
    expect(screen.queryByRole('button', { name: 'Connect TikTok' })).toBeNull();
  });
  it('distinguishes first connections from adding a second channel and leaves unavailable networks inactive', () => {
    const connect = vi.fn();
    const second = { ...channel, id: 'test-yt-2', title: 'Scenic Routes' };
    const lost = { ...channel, id: 'test-yt-3', title: 'Old channel', connection: 'lost' as const };
    render(<ChannelsPanel onRulesSaved={vi.fn()} lang="en" data={{ ...data, channels: [channel, second, lost],
      networks: { youtube: true, instagram: true, tiktok: false } }} create={vi.fn()} connect={connect} opening={null} />);
    expect(screen.getByText('Connected channels · 2')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Connect Instagram' }));
    expect(connect).toHaveBeenCalledWith('instagram');
    expect(screen.queryByRole('button', { name: /TikTok/ })).toBeNull();
  });
  it('gives an empty account a first connection action', () => {
    render(<ChannelsPanel onRulesSaved={vi.fn()} lang="ru" data={{ ...data, channels: [] }} create={vi.fn()} connect={vi.fn()} opening="youtube" />);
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
  it('points to the first missing requirement and keeps manual time when switching modes', () => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{
      file: new File(['video'], 'short.mp4'), channelId: channel.id, day: '2027-01-04',
    }} onScheduled={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Visibility' }));
    expect(screen.getByRole('combobox', { name: 'Visibility' })).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Visibility'), { target: { value: 'private' } });
    fireEvent.change(screen.getByRole('combobox', { name: /made for kids/ }), { target: { value: 'no' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish time' }));
    expect(screen.getByLabelText('Publish time')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Publish time'), { target: { value: '12:45' } });
    const mode = screen.getByRole('combobox', { name: 'Publishing time' });
    fireEvent.change(mode, { target: { value: 'auto' } });
    fireEvent.change(mode, { target: { value: 'manual' } });
    expect(screen.getByLabelText('Publish time')).toHaveValue('12:45');
    fireEvent.click(screen.getByRole('button', { name: 'Publishing confirmation' }));
    expect(screen.getByRole('checkbox')).toHaveFocus();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Schedule video' })).toBeEnabled();
  });

  it('retains an edited draft on Escape until its owner explicitly discards it', () => {
    const close = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{}} onScheduled={vi.fn()} onClose={close} />);
    const editor = screen.getByRole('dialog', { name: 'New video' });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'First draft' } });
    fireEvent(editor, new Event('cancel', { bubbles: false, cancelable: true }));
    const warning = screen.getByRole('dialog', { name: 'Discard this draft?' });
    fireEvent.click(within(warning).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Title')).toHaveValue('First draft');
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('closes an untouched editor without prompting', () => {
    const close = vi.fn();
    render(<Composer lang="en" channels={[channel]} initial={{ channelId: channel.id }} onScheduled={vi.fn()} onClose={close} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: 'Discard this draft?' })).toBeNull();
  });
});
