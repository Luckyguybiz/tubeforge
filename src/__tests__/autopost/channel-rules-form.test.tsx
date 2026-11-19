import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChannelSchedule } from '@/app/autopost/studio/ChannelSchedule';
import type { StudioChannel } from '@/app/autopost/studio/studio-api';

const rules = { slotTimes: ['09:30'], weekdays: [0], postsPerDay: 1, minGapMinutes: 30, timezone:'UTC' };
const channel = { id:'ch', title:'Test channel', platform:'youtube', rules } as StudioChannel;
const mockFetch = vi.fn();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.stubGlobal('fetch', mockFetch); mockFetch.mockReset();
});
afterEach(() => {cleanup(); vi.unstubAllGlobals();});

it('keeps the original settings until confirmed and blocks an empty week and duplicate time', async () => {
  const saved = vi.fn();
  render(<ChannelSchedule channel={channel} lang="en" close={vi.fn()} saved={saved} />);
  const save = screen.getByRole('button',{name:'Save schedule'});
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Monday'}));
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('at least one publishing day');
  fireEvent.click(screen.getByRole('button',{name:'Friday'}));
  fireEvent.click(screen.getByRole('button',{name:'Add time'}));
  fireEvent.change(screen.getByLabelText('Publishing times 2'),{target:{value:'09:30'}});
  fireEvent.click(save);
  expect(screen.getByRole('alert')).toHaveTextContent('different time');
  expect(mockFetch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Publishing times 2'),{target:{value:'18:30'}});
  const planned = { ...rules, weekdays:[4], slotTimes:['09:30','18:30'] };
  mockFetch.mockResolvedValueOnce(Response.json({ rules:planned, pausedUntil:null }));
  fireEvent.click(save);
  await waitFor(() => expect(saved).toHaveBeenCalledWith({rules:planned,pausedUntil:null}));
  const [url, options] = mockFetch.mock.calls[0];
  expect(url).toBe('/api/v1/autopost-web/channels/ch/rules');
  expect(JSON.parse(options.body)).toEqual({rules:planned,expected:rules});
});

it('loads current rules after a conflict and leaves the dialog open for another edit', async () => {
  const saved = vi.fn();
  render(<ChannelSchedule channel={channel} lang="ru" close={vi.fn()} saved={saved} />);
  fireEvent.click(screen.getByRole('button',{name:'Среда'}));
  mockFetch.mockResolvedValueOnce(Response.json({error:{code:'rules_changed',message:'changed'}},{status:409}));
  fireEvent.click(screen.getByRole('button',{name:'Сохранить расписание'}));
  const load = await screen.findByRole('button',{name:'Загрузить текущее расписание'});
  expect(screen.getByRole('button',{name:'Среда'})).toBeDisabled();
  mockFetch.mockResolvedValueOnce(Response.json({rules:{...rules,weekdays:[5],timezone:'Asia/Almaty'},pausedUntil:null}));
  fireEvent.click(load);
  await waitFor(()=>expect(screen.getByRole('button',{name:'Суббота'})).toHaveAttribute('aria-pressed','true'));
  expect(screen.getByLabelText('Часовой пояс канала')).toHaveValue('Asia/Almaty');
  expect(screen.getByRole('button',{name:'Сохранить расписание'})).toBeDisabled();
  expect(saved).not.toHaveBeenCalled();
});

it('previews a pause in the channel zone, sends only that change and uses the server readback', async () => {
  const saved = vi.fn();
  render(<ChannelSchedule channel={{ ...channel, pausedUntil: null }} lang="en" close={vi.fn()} saved={saved} />);
  const started = Date.now();
  fireEvent.change(screen.getByLabelText('Publishing pause'), { target: { value: '3' } });
  expect(screen.getByRole('status')).toHaveTextContent('next available slots');
  expect(mockFetch).not.toHaveBeenCalled();
  const serverState = { rules, pausedUntil: new Date(started + 3 * 86400000).toISOString() };
  mockFetch.mockResolvedValueOnce(Response.json(serverState));
  fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(serverState));
  const body = JSON.parse(mockFetch.mock.calls[0][1].body);
  expect(body).toEqual({ pause: { until: expect.any(String), expected: null } });
  expect(Date.parse(body.pause.until)).toBeGreaterThanOrEqual(started + 3 * 86400000);
});

it('reloads a concurrent phone pause and resumes only the pause shown to the author', async () => {
  const first = new Date(Date.now() + 86400000).toISOString();
  const later = new Date(Date.now() + 7 * 86400000).toISOString();
  const saved = vi.fn();
  render(<ChannelSchedule channel={{ ...channel, pausedUntil: first }} lang="ru" close={vi.fn()} saved={saved} />);
  const picker = screen.getByLabelText('Пауза публикаций');
  fireEvent.change(picker, { target: { value: 'resume' } });
  mockFetch.mockResolvedValueOnce(Response.json({ error: { code: 'pause_changed', message: 'changed' } }, { status: 409 }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить расписание' }));
  mockFetch.mockResolvedValueOnce(Response.json({ rules, pausedUntil: later }));
  fireEvent.click(await screen.findByRole('button', { name: 'Загрузить текущее расписание' }));
  await waitFor(() => expect(picker).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Сохранить расписание' })).toBeDisabled();
  fireEvent.change(picker, { target: { value: 'resume' } });
  mockFetch.mockResolvedValueOnce(Response.json({ rules, pausedUntil: null }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить расписание' }));
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ rules, pausedUntil: null }));
  expect(JSON.parse(mockFetch.mock.lastCall![1].body)).toEqual({ pause: { until: null, expected: later } });
});
