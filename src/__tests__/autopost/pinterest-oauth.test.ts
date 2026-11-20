// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {pinterestAuthorizationUrl,exchangePinterestCode} from '@/lib/autopost/social/pinterest-oauth';
// Union of the member OAuth requirements for /user_account, /boards, /media and POST /pins.
const required = ['user_accounts:read','boards:read','boards:write','pins:read','pins:write'];
afterEach(()=>vi.unstubAllGlobals());
it('makes secret access optional and resolves the member using the granted token',async()=>{
 const url=new URL(pinterestAuthorizationUrl('id','state',false));
 const scope=url.searchParams.get('scope')!;
 expect(scope.split(',').sort()).toEqual([...required].sort());
 expect(pinterestAuthorizationUrl('id','state',true)).toContain('write_secret');
 const req=vi.fn().mockResolvedValueOnce(Response.json({access_token:'token',scope,expires_in:60,token_type:'bearer'}))
   .mockResolvedValueOnce(Response.json({id:'123',username:'demo'}));vi.stubGlobal('fetch',req);
 expect(await exchangePinterestCode({clientId:'id',clientSecret:'fixture'},'code')).toMatchObject({remoteId:'123',title:'demo',scope});
 expect(req.mock.calls[0][1].body.get('redirect_uri')).toBe(url.searchParams.get('redirect_uri'));
 expect(req.mock.calls[1][1].headers.Authorization).toBe('Bearer token');
});
it.each(required)('stops before fetching a profile when %s was declined',async missing=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json({access_token:'token',scope:required.filter(s=>s!==missing).join(','),expires_in:60,token_type:'bearer'}));vi.stubGlobal('fetch',req);
 await expect(exchangePinterestCode({clientId:'id',clientSecret:'fixture'},'code')).rejects.toThrow('permissions');
 expect(req).toHaveBeenCalledTimes(1);
});
it.each([false,true])('keeps historical secret-board grants only for the requested mode %s',async allowSecret=>{
 const scope=[...required,'boards:read_secret','pins:write_secret','ads:read'].join(',');
 vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({access_token:'fixture',expires_in:60,scope,token_type:'bearer'}))
   .mockResolvedValueOnce(Response.json({id:'12',username:'demo'})));
 const identity=await exchangePinterestCode({clientId:'id',clientSecret:'secret'},'code',allowSecret);
 expect(identity.scope.includes('pins:write_secret')).toBe(allowSecret);
 expect(identity.scope).not.toContain('ads:read');
});
