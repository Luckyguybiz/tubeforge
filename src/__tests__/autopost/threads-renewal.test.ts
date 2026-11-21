// @vitest-environment node
import {beforeEach,expect,it,vi} from 'vitest';
import {renewActiveThreadsProfiles} from '@/lib/autopost/social/threads-renewal';
import {openToken,sealToken} from '@/lib/autopost/social/security';
const m=vi.hoisted(()=>({after:vi.fn(),find:vi.fn(),save:vi.fn(),renew:vi.fn(),limit:vi.fn()}));
vi.mock('next/server',()=>({after:m.after}));
vi.mock('@/server/db',()=>({db:{account:{findFirst:m.find,updateMany:m.save}}}));
vi.mock('@/lib/rate-limit',()=>({rateLimit:m.limit}));
vi.mock('@/lib/autopost/social/config',()=>({studioGrantConfig:()=>({clientId:'app',clientSecret:'fixture'})}));
vi.mock('@/lib/autopost/social/threads-oauth',async load=>({...await load<typeof import('@/lib/autopost/social/threads-oauth')>(),renewThreadsToken:m.renew}));
const now=Math.floor(Date.now()/1000), grant={provider:'autopost_threads',providerAccountId:'threads:42',expires_at:now+86400};
const ctx='owner:threads:threads:42:access';
beforeEach(()=>{vi.resetAllMocks();});
it('never tries renewal for expired, distant or unrelated grants',()=>{
  renewActiveThreadsProfiles('owner',[{...grant,expires_at:now-1},{...grant,expires_at:now+8*86400},{...grant,provider:'other'}]);
  expect(m.after).not.toHaveBeenCalled();
});
it.each(['42','different'])('updates only the same owner, profile and original grant: %s',async(remoteId)=>{
  vi.stubEnv('AUTH_SECRET','a'.repeat(40));
  try{
    const sealed=sealToken('old',ctx);
    m.limit.mockResolvedValue({success:true});
    m.find.mockResolvedValue({id:'row',access_token:sealed});
    m.renew.mockResolvedValue({remoteId,expiresAt:now+30*86400,accessToken:'new',scope:'threads_basic'});
    renewActiveThreadsProfiles('owner',[grant]);
    expect(m.renew).not.toHaveBeenCalled();
    await m.after.mock.calls[0][0]();
    if(remoteId!=='42'){expect(m.save).not.toHaveBeenCalled();return;}
    const update=m.save.mock.calls[0][0];
    expect(update.where).toMatchObject({id:'row',userId:'owner',access_token:sealed,expires_at:grant.expires_at});
    expect(openToken(update.data.access_token,ctx)).toBe('new');
    expect(update.data.scope).toBe('threads_basic');
  }finally{vi.unstubAllEnvs();}
});
