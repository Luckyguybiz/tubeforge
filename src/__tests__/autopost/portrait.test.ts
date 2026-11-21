// @vitest-environment node
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import type { MobileChannel } from '@/lib/autopost/present';
import { refreshChannelPortraits } from '@/lib/autopost/social/portrait';
const m = vi.hoisted(() => ({after:vi.fn(), profile:vi.fn(), token:vi.fn(), update:vi.fn(), limit:vi.fn()}));
vi.mock('next/server', () => ({after:m.after}));
vi.mock('@/server/db', () => ({db:{channel:{updateMany:m.update}}}));
vi.mock('@/lib/rate-limit', () => ({rateLimit:m.limit}));
vi.mock('@/lib/autopost/social/config', () => ({socialEnabled:()=>true}));
vi.mock('@/lib/autopost/social/oauth-api', () => ({getTikTokProfile:m.profile}));
vi.mock('@/lib/autopost/social/tokens', () => ({socialToken:m.token}));
const portrait = (seconds:number) => 'https://p16.tiktokcdn.com/avatar?x-expires='+Math.floor(Date.now()/1000+seconds);
const channel = (thumbnail:string|null) => ({platform:'tiktok',connection:'ok',id:'tt:owner',thumbnail}) as MobileChannel;
beforeEach(()=>{vi.resetAllMocks();m.token.mockResolvedValue('user-token');m.limit.mockResolvedValue({success:true});});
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
