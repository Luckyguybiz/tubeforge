// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {threadsAuthorizationUrl,exchangeThreadsCode} from '@/lib/autopost/social/threads-oauth';

afterEach(()=>vi.unstubAllGlobals());
it('uses the Threads app credentials, fixed callback and expiring member token',async()=>{
  const url=new URL(threadsAuthorizationUrl('client','state'));
  expect(url.origin+url.pathname).toBe('https://www.threads.com/oauth/authorize');
  expect(url.searchParams.get('scope')).toBe('threads_basic,threads_content_publish');
  expect(url.searchParams.get('state')).toBe('state');
  const request=vi.fn().mockResolvedValueOnce(Response.json({access_token:'short'}))
    .mockResolvedValueOnce(Response.json({access_token:'long',expires_in:500}))
    .mockResolvedValueOnce(Response.json({id:'123',username:'Demo'}));
  vi.stubGlobal('fetch',request);
  const result=await exchangeThreadsCode({clientId:'client',clientSecret:'fixture'},'code');
  expect(result).toMatchObject({remoteId:'123',title:'Demo',scope:'',accessToken:'long',refreshToken:null});
  expect(request.mock.calls[0][1].body.get('redirect_uri')).toBe(url.searchParams.get('redirect_uri'));
  expect(request.mock.calls[2][1].headers.Authorization).toBe('Bearer long');
  expect(request.mock.calls.every(([dest,options])=>dest.hostname==='graph.threads.com' && options.redirect==='error')).toBe(true);
});
it('stops before reading profile when Meta rejects the exchange',async()=>{
  const request=vi.fn().mockResolvedValueOnce(Response.json({access_token:'short'})).mockResolvedValueOnce(new Response(null,{status:400}));
  vi.stubGlobal('fetch',request);
  await expect(exchangeThreadsCode({clientId:'client',clientSecret:'fixture'},'code')).rejects.toThrow('400');
  expect(request).toHaveBeenCalledTimes(2);
});
