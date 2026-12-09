import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect} from 'vitest';
import {ChannelsPanel} from '@/app/autopost/studio/ChannelsPanel';

function facebookRow(facebook: boolean) {
  const html=renderToStaticMarkup(<ChannelsPanel lang="en"
    data={{networks:{youtube:true,bluesky:false,threads:false,linkedin: false, pinterest: false,instagram:true,tiktok:false,facebook},channels:[],posts:[]}}
    connect={() => {}} opening={null} create={() => {}} refresh={() => {}} onRulesSaved={() => {}} />);
  const doc=new DOMParser().parseFromString(html,'text/html');
  return Array.from(doc.querySelectorAll('li')).find(el=>el.querySelector('h3')?.textContent==='Facebook');
}

it('offers the branded Continue with Facebook button before the first Page is connected', () => {
  const button=facebookRow(true)!.querySelector('button')!;
  expect(button.textContent).toBe('Continue with Facebook');
  expect(button.className).toContain('bg-[#1877F2]');
  expect(button.querySelector('svg')).not.toBeNull();
});

it('keeps Facebook locked where it is not available yet', () => {
  expect(facebookRow(false)!.querySelector('button')).toBeNull();
});
