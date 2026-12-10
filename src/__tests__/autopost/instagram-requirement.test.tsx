import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect} from 'vitest';
import type { StudioChannel } from '@/app/autopost/studio/studio-api';
import {ChannelsPanel} from '@/app/autopost/studio/ChannelsPanel';
import {studioLanguages} from '@/app/autopost/market-locales';

it.each(studioLanguages)('explains the Page requirement of the Facebook Login fallback next to the Instagram connection in %s', lang => {
  for (const instagram of [true,false]) {
    const html=renderToStaticMarkup(<ChannelsPanel lang={lang}
      data={{instagramLogin:'facebook',networks:{youtube:true,bluesky:false,threads:false,linkedin: false, pinterest: false,facebook:false,tiktok:false,instagram},channels:[],posts:[]}}
      connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
    const doc=new DOMParser().parseFromString(html,'text/html');
    const row=Array.from(doc.querySelectorAll('li')).find(el=>el.querySelector('h3')?.textContent==='Instagram');
    expect(row).toBeDefined();
    expect(row!.textContent!.includes('Facebook')).toBe(instagram);
    if (instagram) {
      const button=row!.querySelector('button')!;
      expect(doc.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toContain('Facebook');
    }
  }
});

it.each(['ok','lost'] as const)('keeps the prerequisite visible for an existing %s Instagram channel', connection => {
  const channel: StudioChannel = {
    id:'ig-fixture', title:'Demo', platform:'instagram', thumbnail:null, subscribers:0, accessEndsAt:null, connection,
    available:true, autopostEnabled:true, pausedUntil:null, dailyCap:2, stockCount:0, scheduledCount:0,
    failedCount:0, quotaWaiting:0, published7d:0, nextPublishAt:null, lastPublishedAt:null,
    createdAt:'2026-11-01T00:00:00Z', rules:{slotTimes:[],weekdays:[],postsPerDay:2,minGapMinutes:40,timezone:'UTC'},
  };
  const html=renderToStaticMarkup(<ChannelsPanel lang="en"
    data={{instagramLogin:'facebook',networks:{youtube:true,bluesky:false,threads:false,linkedin: false, pinterest: false,facebook:false,tiktok:false,instagram:true},channels:[channel],posts:[]}}
    connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
  const doc=new DOMParser().parseFromString(html,'text/html');
  expect(doc.querySelectorAll('#studio-instagram-requirement')).toHaveLength(1);
  expect(doc.querySelectorAll('button[aria-describedby="studio-instagram-requirement"]')).toHaveLength(connection==='lost' ? 2 : 1);
});

it.each(studioLanguages)('shows the direct Instagram requirement in %s', lang => {
  const html = renderToStaticMarkup(<ChannelsPanel lang={lang}
    data={{ instagramLogin: 'instagram', networks: { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, instagram: true, tiktok: false }, channels: [], posts: [] }}
    connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
  const hint = new DOMParser().parseFromString(html, 'text/html').getElementById('studio-instagram-requirement');
  expect(hint?.textContent).toContain('Instagram');
  expect(hint?.textContent).not.toContain('Facebook');
});

it.each(studioLanguages)('asks only for a professional account while the sign-in mode is not known yet in %s', lang => {
  const html = renderToStaticMarkup(<ChannelsPanel lang={lang}
    data={{ networks: { youtube: true, bluesky: false, threads: false, linkedin: false, pinterest: false, facebook: false, instagram: true, tiktok: false }, channels: [], posts: [] }}
    connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
  const hint = new DOMParser().parseFromString(html, 'text/html').getElementById('studio-instagram-requirement');
  expect(hint?.textContent).not.toContain('Facebook');
});
