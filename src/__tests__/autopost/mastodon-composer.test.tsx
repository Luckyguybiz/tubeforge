import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MastodonComposer } from '@/app/autopost/studio/MastodonComposer';
import * as api from '@/app/autopost/studio/studio-api';

afterEach(()=>{cleanup();vi.restoreAllMocks();window.localStorage.clear();});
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

const key='autopost.mastodon.scheduled.mastodon.social:42';
const later={scheduledId:'24',scheduledAt:'2035-01-10T10:00:00Z',cancelTicket:'grant'};
async function scheduleOne(){
  fireEvent.click(screen.getByText('Schedule a video'));
  fireEvent.change(screen.getByLabelText('Video',{exact:true}),{target:{files:[new File(['clip'],'clip.mp4',{type:'video/mp4'})]}});
  fireEvent.change(screen.getByLabelText(/Local time/),{target:{value:'2035-01-10T10:00'}});
  fireEvent.submit(screen.getByRole('button',{name:'Prepare video'}).closest('form')!);
  fireEvent.click(await screen.findByRole('button',{name:'Confirm schedule'}));
  await screen.findByText(/Scheduled · .*#24/);
}
it('keeps the receipt in this browser, so a scheduled video can be cancelled after a reload',async()=>{
  vi.spyOn(api,'uploadStudioVideo').mockResolvedValue({fileId:'owned-file'});
  const send=vi.spyOn(api,'studioRequest').mockResolvedValueOnce({ticket:'ticket'}).mockResolvedValueOnce({status:'scheduled',...later})
    .mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({status:'cancelled'});
  const first=render(<MastodonComposer accountId="mastodon.social:42" lang="en" />);
  await scheduleOne();
  expect(JSON.parse(window.localStorage.getItem(key)!)).toEqual([later]);
  // The receipt on screen has its own button, so the list does not repeat the video.
  expect(screen.queryByRole('list')).toBeNull();
  expect(screen.getAllByRole('button',{name:'Cancel scheduled video'})).toHaveLength(1);
  first.unmount();
  render(<MastodonComposer accountId="mastodon.social:42" lang="en" />);
  const line=await screen.findByText(/ · #24$/);
  expect(screen.getByText('Scheduled')).toBeTruthy();
  expect(screen.getByText(/kept in this browser/)).toBeTruthy();
  const cancel=screen.getByRole('button',{name:'Cancel scheduled video'});
  expect(line.id).not.toBe('');
  expect(cancel.getAttribute('aria-describedby')).toBe(line.id);
  fireEvent.click(cancel);
  expect((await screen.findByRole('alert')).textContent).toBe('Cancellation unconfirmed. Check your Mastodon schedule.');
  expect(JSON.parse(window.localStorage.getItem(key)!)).toEqual([later]);
  fireEvent.click(screen.getByRole('button',{name:'Cancel scheduled video'}));
  await screen.findByText(/^Schedule cancelled · /);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button',{name:'Cancel scheduled video'})).toBeNull();
  expect(window.localStorage.getItem(key)).toBeNull();
  expect(JSON.parse(String(send.mock.calls[3][1]?.body))).toEqual({step:'cancel',accountId:'mastodon.social:42',cancelTicket:'grant',confirm:true});
});
it('moves the scheduled video to the list when the creator starts again',async()=>{
  vi.spyOn(api,'uploadStudioVideo').mockResolvedValue({fileId:'owned-file'});
  vi.spyOn(api,'studioRequest').mockResolvedValueOnce({ticket:'ticket'}).mockResolvedValueOnce({status:'scheduled',...later});
  render(<MastodonComposer accountId="mastodon.social:42" lang="en" />);
  await scheduleOne();
  fireEvent.click(screen.getByRole('button',{name:'Start again'}));
  expect(screen.getByRole('button',{name:'Prepare video'})).toBeTruthy();
  expect(within(screen.getByRole('list')).getByText(/ · #24$/)).toBeTruthy();
  expect(screen.getAllByRole('button',{name:'Cancel scheduled video'})).toHaveLength(1);
  expect(JSON.parse(window.localStorage.getItem(key)!)).toEqual([later]);
});
it('lists only videos that are still to go out and drops a receipt this profile cannot open',async()=>{
  window.localStorage.setItem(key,JSON.stringify([{...later,scheduledId:'5',scheduledAt:'2020-01-01T00:00:00Z'},later,{...later,scheduledId:'x'}]));
  const send=vi.spyOn(api,'studioRequest').mockRejectedValueOnce(new api.StudioError('invalid_ticket','Invalid cancellation receipt'));
  render(<MastodonComposer accountId="mastodon.social:42" lang="en" />);
  await screen.findByText(/ · #24$/);
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Cancel scheduled video'}));
  expect((await screen.findByRole('alert')).textContent).toBe('Cancellation unconfirmed. Check your Mastodon schedule.');
  expect(screen.queryByRole('list')).toBeNull();
  expect(window.localStorage.getItem(key)).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
});
it('keeps the list of one account apart from another',async()=>{
  window.localStorage.setItem(key,JSON.stringify([later]));
  render(<MastodonComposer accountId="mastodon.social:43" lang="en" />);
  await Promise.resolve();
  expect(screen.queryByRole('list')).toBeNull();
});
it.each(['en','ru','es','pt-br','de','fr'] as const)('says in %s where the list is kept, without long dashes',async lang=>{
  window.localStorage.setItem(key,JSON.stringify([later]));
  const {container}=render(<MastodonComposer accountId="mastodon.social:42" lang={lang} />);
  await screen.findByText(/ · #24$/);
  const hint=container.querySelector('section p:last-of-type')!.textContent!;
  expect(hint).toContain('mastodon.social');
  expect(hint.length).toBeGreaterThan(60);
  expect(container.textContent).not.toMatch(/[\u2013\u2014]/);
});
