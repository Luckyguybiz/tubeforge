import {renderToStaticMarkup} from 'react-dom/server';
import {it,expect} from 'vitest';
import {ChannelsPanel} from '@/app/autopost/studio/ChannelsPanel';
import {studioLanguages} from '@/app/autopost/market-locales';

it.each(studioLanguages)('explains the Page requirement next to the available Instagram connection in %s', lang => {
  for (const instagram of [true,false]) {
    const html=renderToStaticMarkup(<ChannelsPanel lang={lang}
      data={{networks:{youtube:true,tiktok:false,instagram},channels:[],posts:[]}}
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
