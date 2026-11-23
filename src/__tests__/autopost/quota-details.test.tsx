import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PostDetails } from '@/app/autopost/studio/PostDetails';
import { studioLanguages, type StudioLanguage } from '@/app/autopost/market-locales';
import type { MobilePost } from '@/lib/autopost/present';

const when = '2026-12-01T15:45:00Z';
const post: MobilePost = {
  id: 'post', channelId: 'channel', title: 'Scheduled clip', description: '', status: 'scheduled',
  publishAt: when, publishedAt: null, youtubeVideoId: null, youtubeUrl: null, platformUrl: null,
  visibility: 'private', slotReason: 'quota_moved', error: {code: 'quota', message: 'HTTP 403 quotaExceeded', attempts: 1, retrying: true},
  uploadProgress: null, durationSec: 4, thumbnailUrl: null, fromApp: true, createdAt: when,
};
function view(lang: StudioLanguage, changes: Partial<MobilePost> = {}) {
  const html = renderToStaticMarkup(<PostDetails lang={lang} post={{...post, ...changes}} channel="Demo" status="Status"
    canPublish onClose={() => {}} onChanged={() => {}} onRefresh={() => {}} />);
  return new DOMParser().parseFromString(html,'text/html');
}
it.each(studioLanguages)('describes the quota wait, missing slot, and final failure separately in %s', lang => {
  const scheduled = view(lang);
  const unscheduled = view(lang, {status:'ready',publishAt:null});
  const failed = view(lang, {status:'failed',error:{...post.error!, retrying:false}});
  const messages = [scheduled,unscheduled,failed].map(doc => doc.querySelector('[role="status"]')?.textContent);
  expect(new Set(messages).size).toBe(3);
  for (const message of messages) {
    expect(message).toContain('YouTube');
    expect(message).not.toContain('quotaExceeded');
  }
  expect(scheduled.querySelector('time')?.getAttribute('datetime')).toBe(when);
  expect(unscheduled.querySelector('time')).toBeNull();
  expect(failed.querySelector('time')).toBeNull();
});

it.each(studioLanguages)('offers a channel reconnection action for expired access in %s', lang => {
  const doc = view(lang, {status:'failed', slotReason:null, error:{code:'auth',message:'Social API auth',retrying:false,attempts:1}});
  const notice = doc.querySelector('[role="status"]');
  expect(notice?.textContent?.trim()).toBeTruthy();
  expect(doc.body.textContent).not.toContain('Social API auth');
  expect(notice?.querySelector('a')?.getAttribute('href')).toBe('/autopost/studio?view=channels&lang='+lang);
});
