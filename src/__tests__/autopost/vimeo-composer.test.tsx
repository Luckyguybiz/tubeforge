import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as api from '@/app/autopost/studio/studio-api';
import { VimeoComposer } from '@/app/autopost/studio/VimeoComposer';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function prepare() {
  const upload = vi.spyOn(api, 'uploadStudioVideo').mockResolvedValue({ fileId: 'owned' });
  const send = vi.spyOn(api, 'studioRequest').mockResolvedValueOnce({ status: 'ready', ticket: 'single-use' });
  render(<VimeoComposer accountId="vimeo:7" lang="en" />);
  fireEvent.click(screen.getByText('Publish a video'));
  const input = screen.getByLabelText('Video');
  expect(input).toHaveAttribute('accept', '.mp4,.mov,.m4v');
  expect(screen.getByLabelText('Title')).toHaveAttribute('maxlength', '128');
  expect(screen.getByLabelText('Description')).toHaveAttribute('maxlength', '5000');
  expect(screen.getByLabelText('Who can watch')).toHaveValue('anybody');
  const form = screen.getByRole('button', { name: 'Prepare video' }).closest('form')!;
  fireEvent.change(input, { target: { files: [new File(['v'], 'clip.webm', { type: 'video/webm' })] } });
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Launch' } });
  fireEvent.submit(form);
  await screen.findByText('Choose an MP4, MOV or M4V video up to 2 GB.');
  expect(upload).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { files: [new File(['v'], 'clip.mp4', { type: 'video/mp4' })] } });
  fireEvent.submit(form);
  const confirm = await screen.findByRole('button', { name: 'Publish to Vimeo' });
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({ step: 'prepare', accountId: 'vimeo:7', fileId: 'owned', title: 'Launch', description: '', privacy: 'anybody' });
  expect(screen.getByText('Review before publishing')).toBeVisible();
  expect(screen.getByText('Launch').parentElement).toHaveTextContent('Launch · Anyone');
  expect(screen.getByLabelText('Title')).toBeDisabled();
  return { upload, send, confirm };
}

it('confirms before publishing, explains missing upload approval and links only to vimeo.com', async () => {
  const { upload, send, confirm } = await prepare();
  send.mockRejectedValueOnce(new api.StudioError('vimeo_upload_unapproved', 'pending'))
    .mockResolvedValueOnce({ status: 'processing', videoId: '9', link: 'https://vimeo.com/9' });
  fireEvent.click(confirm);
  await screen.findByText(/Vimeo has not approved uploads for this app yet/);
  fireEvent.click(screen.getByRole('button', { name: 'Publish to Vimeo' }));
  expect(await screen.findByRole('link', { name: 'Open on Vimeo' })).toHaveAttribute('href', 'https://vimeo.com/9');
  expect(send.mock.calls[1][1]?.body).toBe(send.mock.calls[2][1]?.body);
  expect(JSON.parse(String(send.mock.calls[2][1]?.body))).toEqual({ step: 'publish', confirm: true, accountId: 'vimeo:7', ticket: 'single-use' });
  expect(upload).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Publish to Vimeo' })).toBeNull();
});

it('stops offering a retry after a lost response', async () => {
  const { send, confirm } = await prepare();
  send.mockRejectedValueOnce(new TypeError('connection lost'));
  fireEvent.click(confirm);
  expect(await screen.findByRole('alert')).toHaveTextContent('Check your Vimeo videos');
  expect(screen.queryByRole('button', { name: 'Publish to Vimeo' })).toBeNull();
});

it('does not link to an unexpected host', async () => {
  const { send, confirm } = await prepare();
  send.mockResolvedValueOnce({ status: 'processing', link: 'https://vimeo.com.evil.test/9' });
  fireEvent.click(confirm);
  expect(await screen.findByRole('alert')).toHaveTextContent('Check your Vimeo videos');
  expect(screen.getByRole('link', { name: 'Open on Vimeo' })).toHaveAttribute('href', 'https://vimeo.com/manage/videos');
});
