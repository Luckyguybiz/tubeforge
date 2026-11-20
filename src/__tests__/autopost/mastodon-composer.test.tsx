import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MastodonComposer } from '@/app/autopost/studio/MastodonComposer';
import * as api from '@/app/autopost/studio/studio-api';

afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('requires a separate confirmation and reuses the ticket until the provider accepts the time',async()=>{
  const upload=vi.spyOn(api,'uploadStudioVideo').mockResolvedValue({fileId:'owned-file'});
  const send=vi.spyOn(api,'studioRequest').mockResolvedValueOnce({ticket:'ticket'})
    .mockResolvedValueOnce({status:'processing'}).mockResolvedValueOnce({status:'scheduled',scheduledAt:'2035-01-10T10:00:00Z',scheduledId:'24',cancelTicket:'grant'})
    .mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({status:'cancelled'});
  render(<MastodonComposer accountId="mastodon.social:42" lang="en" />);
  fireEvent.click(screen.getByText('Schedule a video'));
  const file=new File(['clip'],'clip.mp4',{type:'video/mp4'});
  fireEvent.change(screen.getByLabelText('Video',{exact:true}),{target:{files:[file]}});
  fireEvent.change(screen.getByLabelText(/Local time/),{target:{value:'2035-01-10T10:00'}});
  fireEvent.submit(screen.getByRole('button',{name:'Prepare video'}).closest('form')!);
  const confirm=await screen.findByRole('button',{name:'Confirm schedule'});
  expect(upload).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({step:'prepare',accountId:'mastodon.social:42',visibility:'private'});
  fireEvent.click(confirm);
  await screen.findByText(/Processing\. Check again/);
  fireEvent.click(confirm);
  await screen.findByText(/Scheduled · .*#24/);
  const cancel = screen.getByRole('button', {name:'Cancel scheduled video'});
  fireEvent.click(cancel);
  await screen.findByRole('alert');
  expect(screen.queryByText('Schedule cancelled')).toBeNull();
  fireEvent.click(cancel);
  await screen.findByText('Schedule cancelled');
  expect(screen.queryByRole('button', {name:'Cancel scheduled video'})).toBeNull();
  expect(JSON.parse(String(send.mock.calls[4][1]?.body))).toEqual({step:'cancel', accountId:'mastodon.social:42', cancelTicket:'grant', confirm:true});
  expect(send.mock.calls[1][1]?.body).toBe(send.mock.calls[2][1]?.body);
});
