// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {threadsAuthorizationUrl,exchangeThreadsCode,renewThreadsToken,ThreadsTokenRevoked} from '@/lib/autopost/social/threads-oauth';

afterEach(()=>vi.unstubAllGlobals());
it('uses the Threads app credentials, fixed callback and expiring member token',async()=>{
  const url=new URL(threadsAuthorizationUrl('client','state'));
  expect(url.origin+url.pathname).toBe('https://www.threads.com/oauth/authorize');
  expect(url.searchParams.get('scope')).toBe('threads_basic,threads_content_publish');
  expect(url.searchParams.get('state')).toBe('state');
  const request=vi.fn().mockResolvedValueOnce(Response.json({access_token:'short'}))
    .mockResolvedValueOnce(Response.json({access_token:'long',expires_in:500}))
    .mockResolvedValueOnce(Response.json({id:'123',username:'Demo'}))
    .mockResolvedValueOnce(Response.json({access_token:'app-token'}))
    .mockResolvedValueOnce(Response.json({data:{is_valid:true,app_id:'client',user_id:'123',scopes:['threads_basic','threads_content_publish']}}));
  vi.stubGlobal('fetch',request);
  const result=await exchangeThreadsCode({clientId:'client',clientSecret:'fixture'},'code');
  expect(result).toMatchObject({remoteId:'123',title:'@Demo',scope:'threads_basic threads_content_publish',accessToken:'long',refreshToken:null});
  expect(request.mock.calls[0][1].body.get('redirect_uri')).toBe(url.searchParams.get('redirect_uri'));
  expect(request.mock.calls[4][0].searchParams.get('input_token')).toBe('long');
  expect(request.mock.calls[4][1].headers.Authorization).toBe('Bearer app-token');
  expect(request.mock.calls[2][1].headers.Authorization).toBe('Bearer long');
  expect(request.mock.calls.every(([dest,options])=>dest.hostname==='graph.threads.com' && options.redirect==='error')).toBe(true);
});
it('stops before reading profile when Meta rejects the exchange',async()=>{
  const request=vi.fn().mockResolvedValueOnce(Response.json({access_token:'short'})).mockResolvedValueOnce(new Response(null,{status:400}));
  vi.stubGlobal('fetch',request);
  await expect(exchangeThreadsCode({clientId:'client',clientSecret:'fixture'},'code')).rejects.toThrow('400');
  expect(request).toHaveBeenCalledTimes(2);
});

it.each([
  [{},true], [{app_id:undefined,user_id:undefined},true], [{app_id:'other'},false], [{user_id:'other'},false], [{is_valid:false},false],
  [{expires_at:1},false], [{data_access_expires_at:1},false], [{scopes:[]},false],
])('uses only the effective grant and rejects identity or expiration mismatches',async(change,valid)=>{
  const request=vi.fn();
  for (const result of [{access_token:'short',permissions:['threads_content_publish']},{access_token:'long',expires_in:500},
    {id:'123',username:'Demo'},{access_token:'app-token'},
    {data:{is_valid:true,app_id:'client',user_id:'123',scopes:['threads_basic'],...change as object}}]) {
    request.mockResolvedValueOnce(Response.json(result));
  }
  vi.stubGlobal('fetch',request);
  const exchange=exchangeThreadsCode({clientId:'client',clientSecret:'fixture'},'code');
  if(valid)await expect(exchange).resolves.toMatchObject({scope:'threads_basic'});
  else await expect(exchange).rejects.toThrow();
});

it('distinguishes a revoked user token from a provider outage during renewal',async()=>{
  const request=vi.fn().mockResolvedValueOnce(Response.json({error:{code:190}},{status:400})).mockResolvedValueOnce(new Response(null,{status:503}));
  vi.stubGlobal('fetch',request);
  const renew=()=>renewThreadsToken({clientId:'client',clientSecret:'fixture'},'long');
  await expect(renew()).rejects.toBeInstanceOf(ThreadsTokenRevoked);
  await expect(renew()).rejects.toThrow('503');
  expect(request.mock.calls[0][0].pathname).toBe('/refresh_access_token');
  expect(request.mock.calls[0][0].searchParams.get('grant_type')).toBe('th_refresh_token');
  expect(request.mock.calls[0][1].headers.Authorization).toBe('Bearer long');
});
