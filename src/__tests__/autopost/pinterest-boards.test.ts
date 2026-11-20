// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/v1/autopost-web/pinterest/boards/route';
import { sealToken } from '@/lib/autopost/social/security';
import { eligibleRequest } from './eligible-request';

const m = vi.hoisted(()=>({session:vi.fn(), grant:vi.fn()}));
vi.mock('@/server/auth',()=>({auth:m.session}));
vi.mock('@/server/db',()=>({db:{account:{findFirst:m.grant}}}));
const accountId='pinterest:23';
const call=(bookmark='')=>GET(eligibleRequest('https://tubeforge.co/api/v1/autopost-web/pinterest/boards?'+new URLSearchParams({accountId,bookmark})));
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET','q'.repeat(40));
  vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_ID','client');
  vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_SECRET','fixture');
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','owner');
  m.session.mockResolvedValue({user:{id:'owner'}});
  m.grant.mockResolvedValue({scope:'boards:read',access_token:sealToken('token','owner:pinterest:'+accountId+':access')});
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('uses the owner grant, preserves the cursor, and returns an empty final page',async()=>{
  const req=vi.fn().mockResolvedValue(Response.json({items:[],bookmark:null}));vi.stubGlobal('fetch',req);
  const res=await call('a+/=');
  expect(res.status).toBe(200);expect(await res.json()).toEqual({boards:[],nextBookmark:null});
  expect(res.headers.get('Cache-Control')).toBe('no-store');
  expect(m.grant.mock.calls[0][0].where).toMatchObject({userId:'owner',provider:'autopost_pinterest',providerAccountId:accountId,session_state:'client',OR:[{expires_at:null},{expires_at:{gt:expect.any(Number)}}]});
  expect(new URL(req.mock.calls[0][0]).searchParams.get('bookmark')).toBe('a+/=');
});
it('makes no provider request without the selected account grant',async()=>{
  m.grant.mockResolvedValue(null);
  const req=vi.fn();vi.stubGlobal('fetch',req);
  expect((await call()).status).toBe(409);
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','');
  expect((await call()).status).toBe(403);
  expect(req).not.toHaveBeenCalled();
});
it.each([[401,409],[403,409],[429,429],[503,502]])('maps Pinterest %s to studio %s',async(provider,expected)=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status:provider})));
  expect((await call()).status).toBe(expected);
});
