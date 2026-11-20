// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {pinterestAuthorizationUrl,exchangePinterestCode} from '@/lib/autopost/social/pinterest-oauth';
afterEach(()=>vi.unstubAllGlobals());
it('makes secret access optional and resolves the member using the granted token',async()=>{
 const url=new URL(pinterestAuthorizationUrl('id','state',false));
 const scope=url.searchParams.get('scope')!;
 expect(scope).not.toContain('_secret');
 expect(pinterestAuthorizationUrl('id','state',true)).toContain('write_secret');
 const req=vi.fn().mockResolvedValueOnce(Response.json({access_token:'token',scope,expires_in:60,token_type:'bearer'}))
   .mockResolvedValueOnce(Response.json({id:'123',username:'demo'}));vi.stubGlobal('fetch',req);
 expect(await exchangePinterestCode({clientId:'id',clientSecret:'fixture'},'code')).toMatchObject({remoteId:'123',title:'demo',scope});
 expect(req.mock.calls[0][1].body.get('redirect_uri')).toBe(url.searchParams.get('redirect_uri'));
 expect(req.mock.calls[1][1].headers.Authorization).toBe('Bearer token');
});
it('stops before fetching a profile when posting permission was declined',async()=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json({access_token:'token',scope:'user_accounts:read',expires_in:60,token_type:'bearer'}));vi.stubGlobal('fetch',req);
 await expect(exchangePinterestCode({clientId:'id',clientSecret:'fixture'},'code')).rejects.toThrow('permissions');
 expect(req).toHaveBeenCalledTimes(1);
});
