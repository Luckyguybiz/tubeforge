import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as api from '@/app/autopost/studio/studio-api';
import { PinterestComposer } from '@/app/autopost/studio/PinterestComposer';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('checks the Pinterest container and destination before transferring the selected video', async () => {
  const upload = vi.spyOn(api, 'uploadStudioVideo').mockResolvedValue({fileId:'owned'});
  const send = vi.spyOn(api, 'studioRequest').mockResolvedValue({ticket:'prepared'});
  render(<PinterestComposer accountId="pinterest:7" board={{id:'21',privacy:'SECRET',name:'Demo'}} visibilityLabel="Secret" lang="en" onBusy={()=>{}} />);
  const input = screen.getByLabelText('Video');
  const destination = screen.getByLabelText('Destination link (optional)');
  expect(input).toHaveAttribute('accept', '.mp4,.mov,.m4v');
  const form = screen.getByRole('button',{name:'Prepare video'}).closest('form')!;
  fireEvent.change(screen.getByLabelText('Pin title'),{target:{value:'Video schedule'}});
  fireEvent.change(input,{target:{files:[new File(['v'],'clip.webm',{type:'video/webm'})]}});
  fireEvent.submit(form);
  await screen.findByText('Choose an MP4, MOV or M4V video.');
  fireEvent.change(input,{target:{files:[new File(['v'],'clip.M4V',{type:'video/x-m4v'})]}});
  fireEvent.change(destination,{target:{value:'mailto:test@example.com'}});
  fireEvent.submit(form);
  await screen.findByText('Use an http:// or https:// website link.');
  expect(upload).not.toHaveBeenCalled();
  fireEvent.change(destination,{target:{value:'https://tubeforge.co/autopost/demo'}});
  fireEvent.submit(form);
  await screen.findByRole('button',{name:'Publish Pin'});
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({board:{id:'21',privacy:'SECRET'},link:'https://tubeforge.co/autopost/demo'});
  expect(destination).toBeDisabled();
});
async function prepare() {
  const upload=vi.spyOn(api,'uploadStudioVideo').mockResolvedValue({fileId:'owned'});
  const send=vi.spyOn(api,'studioRequest').mockResolvedValueOnce({ticket:'single-use'});
  render(<PinterestComposer accountId="pinterest:7" board={{id:'21',privacy:'SECRET',name:'Trips'}} visibilityLabel="Secret" lang="en" onBusy={()=>{}} />);
  expect(screen.getByText('Trips · Secret')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Video'),{target:{files:[new File(['v'],'clip.mp4',{type:'video/mp4'})]}});
  fireEvent.change(screen.getByLabelText('Pin title'),{target:{value:'Hello'}});
  fireEvent.submit(screen.getByRole('button',{name:'Prepare video'}).closest('form')!);
  const confirm=await screen.findByRole('button',{name:'Publish Pin'});
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({fileId:'owned',board:{id:'21',privacy:'SECRET'},title:'Hello'});
  return {upload,send,confirm};
}
it('only links to a Pin confirmed on the selected board and reuses the prepared video',async()=>{
  const {upload,send,confirm}=await prepare();
  send.mockResolvedValueOnce({status:'processing'}).mockResolvedValueOnce({status:'published',boardId:'21',pinId:'34'});
  fireEvent.click(confirm);await screen.findByText('Processing video. Check again.');
  fireEvent.click(confirm);expect(await screen.findByRole('link',{name:'Open published Pin'})).toHaveAttribute('href','https://www.pinterest.com/pin/34/');
  expect(upload).toHaveBeenCalledTimes(1);expect(send.mock.calls[1][1]?.body).toBe(send.mock.calls[2][1]?.body);
});
it('asks for a board check after a lost response and removes the submit action',async()=>{
  const {send,confirm}=await prepare();send.mockRejectedValueOnce(new TypeError('connection lost'));
  fireEvent.click(confirm);expect(await screen.findByRole('alert')).toHaveTextContent('Check your board');
  expect(screen.queryByRole('button',{name:'Publish Pin'})).toBeNull();
});

it('retries preparation with the uploaded source and replaces it only after the server reports it missing', async () => {
  const upload = vi.spyOn(api,'uploadStudioVideo').mockResolvedValueOnce({fileId:'original'}).mockResolvedValueOnce({fileId:'replacement'});
  const send = vi.spyOn(api,'studioRequest').mockRejectedValueOnce(new TypeError('offline'))
    .mockRejectedValueOnce(new api.StudioError('file_missing','missing')).mockResolvedValueOnce({ticket:'prepared'});
  render(<PinterestComposer accountId="pinterest:7" board={{id:'21',privacy:'SECRET',name:'Trips'}} visibilityLabel="Secret" lang="en" onBusy={()=>{}} />);
  fireEvent.change(screen.getByLabelText('Video'),{target:{files:[new File(['v'],'clip.mp4',{type:'video/mp4'})]}});
  fireEvent.change(screen.getByLabelText('Pin title'),{target:{value:'Hello'}});
  const form = screen.getByRole('button',{name:'Prepare video'}).closest('form')!;
  for (let attempt = 0; attempt < 2; attempt++) {
    fireEvent.submit(form);
    await screen.findByText('Could not prepare the video. Try again.');
  }
  fireEvent.submit(form);
  await screen.findByRole('button',{name:'Publish Pin'});
  expect(upload).toHaveBeenCalledTimes(2);
  expect(send.mock.calls.map(([,init]) => JSON.parse(String(init?.body)).fileId)).toEqual(['original','original','replacement']);
});
