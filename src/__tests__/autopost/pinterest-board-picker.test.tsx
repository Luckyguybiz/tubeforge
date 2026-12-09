import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PinterestBoardField } from '@/app/autopost/studio/PinterestBoardField';
import * as api from '@/app/autopost/studio/studio-api';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('lists only public boards, pages through them and starts over for another profile', async () => {
  const request = vi.spyOn(api, 'studioRequest')
    .mockResolvedValueOnce({ boards: [{ id: '11', name: 'Recipes', privacy: 'PUBLIC' }, { id: '12', name: 'Drafts', privacy: 'SECRET' }], nextBookmark: 'next+/=' })
    .mockResolvedValueOnce({ boards: [{ id: '13', name: 'Trips', privacy: 'PUBLIC' }], nextBookmark: null })
    .mockResolvedValueOnce({ boards: [], nextBookmark: null });
  const change = vi.fn();
  const field = (id: string, value = '') => <PinterestBoardField accountId={id} lang="en" value={value} onChange={change} className="" />;
  const { rerender } = render(field('pinterest:1'));
  expect(await screen.findByRole('option', { name: 'Recipes' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Drafts' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'More boards' }));
  expect(await screen.findByRole('option', { name: 'Trips' })).toBeInTheDocument();
  expect(new URL('https://fixture.invalid' + request.mock.calls[1][0]).searchParams.get('bookmark')).toBe('next+/=');
  fireEvent.change(screen.getByRole('combobox', { name: 'Board' }), { target: { value: '13' } });
  expect(change).toHaveBeenCalledWith('13');
  rerender(field('pinterest:2'));
  expect(await screen.findByText('No public boards. Create a board on Pinterest.')).toBeVisible();
  expect(screen.queryByRole('option', { name: 'Trips' })).toBeNull();
  expect(new URL('https://fixture.invalid' + request.mock.calls[2][0]).searchParams.get('accountId')).toBe('pinterest:2');
});

it('picks the only public board and asks to reconnect a lost profile', async () => {
  vi.spyOn(api, 'studioRequest').mockResolvedValueOnce({ boards: [{ id: '21', name: 'Only', privacy: 'PUBLIC' }], nextBookmark: null });
  const change = vi.fn();
  render(<PinterestBoardField accountId="pinterest:3" lang="ru" value="" onChange={change} className="" />);
  await waitFor(() => expect(change).toHaveBeenCalledWith('21'));
  cleanup();
  vi.spyOn(api, 'studioRequest').mockRejectedValueOnce(new api.StudioError('channel_lost', 'Reconnect'));
  render(<PinterestBoardField accountId="pinterest:4" lang="ru" value="" onChange={vi.fn()} className="" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Подключите профиль Pinterest заново.');
  expect(screen.queryByRole('button', { name: 'Повторить' })).toBeNull();
});
