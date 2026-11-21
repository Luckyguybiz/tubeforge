import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemberVideoComposer } from '@/app/autopost/studio/MemberVideoComposer';
import * as api from '@/app/autopost/studio/studio-api';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it.each([false,true])('shows the confirmed post or asks the member to check after a lost response: %s',async lost=>{
  const upload=vi.spyOn(api,'uploadStudioVideo').mockResolvedValue({fileId:'owned-video'});
  const send=vi.spyOn(api,'studioRequest').mockResolvedValueOnce({ticket:'receipt'}).mockResolvedValueOnce({status:'processing'});
  if(lost) send.mockRejectedValueOnce(new TypeError('response lost'));
  else send.mockResolvedValueOnce({status:'published',postId:'urn:li:share:123'});
  render(<MemberVideoComposer platform="linkedin" accountId="urn:li:person:owner" lang="en"/>);
  fireEvent.click(screen.getByText('Post a video'));
  fireEvent.change(screen.getByLabelText('Video'),{target:{files:[new File([new Uint8Array(75_000)],'v.mp4',{type:'video/mp4'})]}});
  fireEvent.submit(screen.getByRole('button',{name:'Prepare video'}).closest('form')!);
  const confirm=await screen.findByRole('button',{name:'Confirm publication'});
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({step:'prepare',audience:'CONNECTIONS',fileId:'owned-video'});
  fireEvent.click(confirm);
  await screen.findByText(/processing/);
  fireEvent.click(confirm);
  if(lost) expect(await screen.findByRole('alert')).toHaveTextContent('Check your LinkedIn profile');
  else expect(await screen.findByRole('link',{name:'Open published post'})).toHaveAttribute('href','https://www.linkedin.com/feed/update/urn:li:share:123/');
  expect(screen.queryByRole('button',{name:'Confirm publication'})).toBeNull();
  expect(upload).toHaveBeenCalledTimes(1);
});

it('prepares for the selected Threads profile and requires confirmation before showing a post receipt',async()=>{
  const upload=vi.spyOn(api,'uploadStudioVideo').mockResolvedValue({fileId:'owned-video'});
  const send=vi.spyOn(api,'studioRequest').mockResolvedValueOnce({ticket:'receipt'})
    .mockResolvedValueOnce({status:'processing'}).mockResolvedValueOnce({status:'published',postId:'123456',permalink:'https://www.threads.com/@demo/post/abc'});
  render(<MemberVideoComposer platform="threads" accountId="threads:31" lang="en"/>);
  fireEvent.click(screen.getByText('Post a video'));
  fireEvent.change(screen.getByLabelText('Video'),{target:{files:[new File(['v'],'v.mp4',{type:'video/mp4'})]}});
  const caption=screen.getByLabelText('Post text');
  const form=screen.getByRole('button',{name:'Prepare video'}).closest('form')!;
  fireEvent.change(caption,{target:{value:'😀'.repeat(501)}});
  fireEvent.submit(form);expect(upload).not.toHaveBeenCalled();
  fireEvent.change(caption,{target:{value:'😀'.repeat(500)}});
  fireEvent.submit(form);
  const confirm=await screen.findByRole('button',{name:'Confirm publication'});
  expect(send.mock.calls[0][0]).toBe('/threads/posts');
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({step:'prepare',accountId:'threads:31',fileId:'owned-video',caption:'😀'.repeat(500)});
  fireEvent.click(confirm);await screen.findByText(/processing/);
  fireEvent.click(confirm);await screen.findByText('Published · #123456');
  expect(screen.getByRole('link',{name:'Open published post'})).toHaveAttribute('href','https://www.threads.com/@demo/post/abc');
  expect(upload).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button',{name:'Confirm publication'})).toBeNull();
});

it('retains the selected Threads video when the media volume is full',async()=>{
  const file=new File(['clip'],'clip.mp4',{type:'video/mp4'});
  const upload=vi.spyOn(api,'uploadStudioVideo').mockRejectedValueOnce(new api.StudioError('storage_full','test')).mockResolvedValueOnce({fileId:'owned-video'});
  const send=vi.spyOn(api,'studioRequest').mockResolvedValue({ticket:'receipt'});
  render(<MemberVideoComposer platform="threads" accountId="threads:31" lang="en"/>);
  fireEvent.click(screen.getByText('Post a video'));
  fireEvent.change(screen.getByLabelText('Video'),{target:{files:[file]}});
  const form=screen.getByRole('button',{name:'Prepare video'}).closest('form')!;
  fireEvent.submit(form);
  await screen.findByText(/Not enough space on the server/);
  expect(send).not.toHaveBeenCalled();
  fireEvent.submit(form);
  await screen.findByRole('button',{name:'Confirm publication'});
  expect(upload.mock.calls.map(([source])=>source)).toEqual([file,file]);
});
