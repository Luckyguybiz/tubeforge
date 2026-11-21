// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {GET} from '@/app/api/v1/autopost-web/linkedin/profile/route';
import {sealToken} from '@/lib/autopost/social/security';
import {eligibleRequest} from './eligible-request';
const find=vi.hoisted(()=>vi.fn());
vi.mock('@/server/db',()=>({db:{account:{findFirst:find}}}));
vi.mock('@/server/auth',()=>({auth:async()=>({user:{id:'owner'}})}));
afterEach(()=>{vi.resetAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});
it.each([
  ['member',true,200],['other',true,403],['member',false,403],
])('only returns a name after verifying member %s and current grant %s',async(sub,current,status)=>{
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','owner');
  vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_ID','client');vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_SECRET','fixture');
  vi.stubEnv('AUTH_SECRET','s'.repeat(40));
  const accountId='urn:li:person:member';
  find.mockResolvedValueOnce({id:'grant',scope:'openid profile w_member_social',access_token:sealToken('fixture','owner:linkedin:'+accountId+':access')})
    .mockResolvedValueOnce(current?{id:'grant'}:null);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({sub,name:'Demo Member'})));
  const res=await GET(eligibleRequest('https://tubeforge.co/api/v1/autopost-web/linkedin/profile?accountId='+encodeURIComponent(accountId)));
  expect(res.status).toBe(status);
  if(status===200)expect(await res.json()).toEqual({accountId,name:'Demo Member'});
  else expect(await res.text()).not.toContain('Demo Member');
});
