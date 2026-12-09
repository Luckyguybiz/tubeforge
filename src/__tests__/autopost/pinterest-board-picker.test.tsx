import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {ChannelsPanel} from '@/app/autopost/studio/ChannelsPanel';
import * as api from '@/app/autopost/studio/studio-api';

afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('keeps secret access optional and clears the previous account’s selection when profiles switch',async()=>{
 const request=vi.spyOn(api,'studioRequest')
   .mockResolvedValueOnce({boards:[],nextBookmark:'next+/='})
   .mockResolvedValueOnce({boards:[{id:'12',name:'Trips',privacy:'SECRET'}],nextBookmark:null})
   .mockResolvedValueOnce({boards:[],nextBookmark:null});
 const connect=vi.fn();
 const panel=(id:string)=><ChannelsPanel lang="en" refresh={vi.fn()} onRulesSaved={vi.fn()} create={vi.fn()} connect={connect} opening={null}
   data={{channels:[],posts:[],networks:{youtube:true,bluesky:false,threads:false,linkedin:false,facebook:false,tiktok:false,instagram:false},pinterest:{canConnect:true,accountIds:[id]}}}/>;
 const {rerender}=render(panel('pinterest:1'));
 const choice=screen.getByRole('checkbox',{name:'Include secret boards'});
 expect(choice).not.toBeChecked();fireEvent.click(choice);
 const section=screen.getByRole('region',{name:'Pinterest'});
 fireEvent.click(section.querySelector('button')!);expect(connect).toHaveBeenCalledWith('pinterest',true);
 fireEvent.click(screen.getByRole('button',{name:'Choose a board'}));
 fireEvent.click(await screen.findByRole('button',{name:'More boards'}));
 expect(await screen.findByRole('option',{name:'Trips · Secret'})).toBeVisible();
 fireEvent.change(screen.getByRole('combobox',{name:'Board'}),{target:{value:'12'}});
 expect(screen.getByRole('combobox',{name:'Board'})).toHaveValue('12');
 expect(new URL('https://fixture.invalid'+request.mock.calls[1][0]).searchParams.get('bookmark')).toBe('next+/=');
 rerender(panel('pinterest:2'));
 expect(screen.queryByRole('option',{name:'Trips · Secret'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Choose a board'}));
 expect(await screen.findByText('No available boards')).toBeVisible();
 expect(new URL('https://fixture.invalid'+request.mock.calls[2][0]).searchParams.get('accountId')).toBe('pinterest:2');
});
