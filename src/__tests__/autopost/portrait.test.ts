// @vitest-environment node
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import type { MobileChannel } from '@/lib/autopost/present';
import { refreshChannelPortraits } from '@/lib/autopost/social/portrait';
const m = vi.hoisted(() => ({after:vi.fn(), profile:vi.fn(), token:vi.fn(), update:vi.fn(), limit:vi.fn(), grant:vi.fn(), threads:vi.fn(), threadsOpen:vi.fn()}));
vi.mock('next/server', () => ({after:m.after}));
vi.mock('@/server/db', () => ({db:{channel:{updateMany:m.update}}}));
vi.mock('@/lib/rate-limit', () => ({rateLimit:m.limit}));
vi.mock('@/lib/autopost/social/config', () => ({socialEnabled:()=>true, socialConfig:()=>({graphVersion:'v27.0'}), studioGrantConfig:m.threadsOpen}));
vi.mock('@/lib/autopost/social/grant-delivery', () => ({grantAccess:m.threads}));
vi.mock('@/lib/autopost/social/oauth-api', () => ({getTikTokProfile:m.profile}));
vi.mock('@/lib/autopost/social/tokens', () => ({socialToken:m.token, socialGrant:m.grant}));
const portrait = (seconds:number) => 'https://p16.tiktokcdn.com/avatar?x-expires='+Math.floor(Date.now()/1000+seconds);
const channel = (thumbnail:string|null) => ({platform:'tiktok',connection:'ok',id:'tt:owner',thumbnail}) as MobileChannel;
beforeEach(()=>{vi.resetAllMocks();m.token.mockResolvedValue('user-token');m.limit.mockResolvedValue({success:true});m.threadsOpen.mockReturnValue({clientId:'c'});});
afterEach(()=>vi.unstubAllGlobals());
afterEach(()=>vi.restoreAllMocks());
it('leaves valid portraits, empty channels and disconnected profiles alone',()=>{
  refreshChannelPortraits('u',[channel(portrait(7200)),channel(null),{...channel(portrait(-60)),connection:'lost'}]);
  expect(m.after).not.toHaveBeenCalled();
});
it('refreshes after the response and only replaces the same portrait for the same owner',async()=>{
  const old=portrait(-60), fresh=portrait(7200);
  m.profile.mockResolvedValue({avatar_url:fresh});m.update.mockResolvedValue({count:0});
  refreshChannelPortraits('u',[channel(old)]);
  expect(m.token).not.toHaveBeenCalled();
  await m.after.mock.calls[0][0]();
  expect(m.profile).toHaveBeenCalledWith('user-token','owner');
  expect(m.update).toHaveBeenCalledExactlyOnceWith({where:{id:'tt:owner',userId:'u',platform:'TIKTOK',thumbnail:old},data:{thumbnail:fresh}});
});
it('preserves the existing record on provider failure and throttles retries',async()=>{
  m.profile.mockRejectedValue(new Error('provider unavailable'));
  m.limit.mockResolvedValueOnce({success:true}).mockResolvedValueOnce({success:false});
  refreshChannelPortraits('u',[channel(portrait(-60))]);
  const run=m.after.mock.calls[0][0];await run();await run();
  expect(m.profile).toHaveBeenCalledTimes(1);expect(m.update).not.toHaveBeenCalled();
});

const meta = (seconds:number) => 'https://scontent.cdninstagram.com/v/p.jpg?_nc_ht=x&oe='+Math.floor(Date.now()/1000+seconds).toString(16).toUpperCase();
it('renews expired Instagram and Threads pictures from the Meta CDN through each account token',async()=>{
  const ig={platform:'instagram',connection:'ok',id:'ig:178',thumbnail:meta(-60)} as MobileChannel;
  const th={platform:'threads',connection:'ok',id:'threads:31',thumbnail:meta(3600)} as MobileChannel;
  const fresh=[meta(5*86400),meta(6*86400)];
  m.grant.mockResolvedValue({token:'ig-token',login:'instagram'});
  m.threads.mockResolvedValue({token:'th-token'});
  m.update.mockResolvedValue({count:1});
  const request=vi.fn(async(url:URL)=>url.hostname==='graph.instagram.com'
    ? Response.json({user_id:'178',profile_picture_url:fresh[0]}) : Response.json({id:'31',threads_profile_picture_url:fresh[1]}));
  vi.stubGlobal('fetch',request);
  refreshChannelPortraits('u',[ig,th,{...th,id:'threads:32',thumbnail:meta(7*86400)}]);
  await m.after.mock.calls[0][0]();
  expect(request.mock.calls.map(([url])=>String(url))).toEqual([
    'https://graph.instagram.com/v27.0/me?fields=user_id%2Cprofile_picture_url',
    'https://graph.threads.com/v1.0/me?fields=id%2Cthreads_profile_picture_url',
  ]);
  expect(m.update.mock.calls.map(([call])=>call)).toEqual([
    {where:{id:'ig:178',userId:'u',platform:'INSTAGRAM',thumbnail:ig.thumbnail},data:{thumbnail:fresh[0]}},
    {where:{id:'threads:31',userId:'u',platform:'THREADS',thumbnail:th.thumbnail},data:{thumbnail:fresh[1]}},
  ]);
});
it('keeps the picture when Meta answers for another account',async()=>{
  m.grant.mockResolvedValue({token:'page-token',login:'facebook'});
  const request=vi.fn(async(_url:URL)=>Response.json({id:'999',profile_picture_url:meta(86400*5)}));
  vi.stubGlobal('fetch',request);
  refreshChannelPortraits('u',[{platform:'instagram',connection:'ok',id:'ig:178',thumbnail:meta(-1)} as MobileChannel]);
  await m.after.mock.calls[0][0]();
  expect(String(request.mock.calls[0][0])).toBe('https://graph.facebook.com/v27.0/178?fields=id%2Cprofile_picture_url');
  expect(m.update).not.toHaveBeenCalled();
});
it('renews an expiring LinkedIn picture (e= on media.licdn.com) from the member userinfo, only for the same member',async()=>{
  const licdn=(seconds:number)=>'https://media.licdn.com/dms/image/v2/p/profile-displayphoto-shrink_100_100/0?e='+Math.floor(Date.now()/1000+seconds)+'&v=beta&t=x';
  const li={platform:'linkedin',connection:'ok',id:'urn:li:person:Ab1',thumbnail:licdn(3600)} as MobileChannel;
  const other={...li,id:'urn:li:person:Zz9'};
  const fresh=licdn(30*86400);
  m.threads.mockResolvedValue({token:'li-token'});
  m.update.mockResolvedValue({count:1});
  const request=vi.fn(async(_url:string,init:RequestInit)=>{
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer li-token');
    return Response.json({sub:'Ab1',picture:fresh});
  });
  vi.stubGlobal('fetch',request);
  // Another host with e= is not a LinkedIn expiry.
  refreshChannelPortraits('u',[li,other,{...li,id:'urn:li:person:Cc3',thumbnail:'https://example.com/p.jpg?e=1'}]);
  await m.after.mock.calls[0][0]();
  expect(request.mock.calls.map(([url])=>url)).toEqual(['https://api.linkedin.com/v2/userinfo','https://api.linkedin.com/v2/userinfo']);
  expect(m.threads.mock.calls.map(([,platform,id])=>[platform,id])).toEqual([['linkedin','urn:li:person:Ab1'],['linkedin','urn:li:person:Zz9']]);
  expect(m.update.mock.calls.map(([call])=>call)).toEqual([
    {where:{id:'urn:li:person:Ab1',userId:'u',platform:'LINKEDIN',thumbnail:li.thumbnail},data:{thumbnail:fresh}},
  ]);
});
