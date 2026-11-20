// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/mastodon/schedule/route';
import { sealToken } from '@/lib/autopost/social/security';
import { eligibleRequest } from './eligible-request';

const m=vi.hoisted(()=>({find:vi.fn(),file:vi.fn(),upload:vi.fn(),ready:vi.fn(),schedule:vi.fn(),cancel:vi.fn()}));
vi.mock('@/server/db',()=>({db:{account:{findFirst:m.find}}}));
vi.mock('@/server/auth',()=>({auth:async()=>({user:{id:'owner'}})}));
vi.mock('@/lib/rate-limit',()=>({rateLimit:async()=>({success:true})}));
vi.mock('@/lib/autopost/media',()=>({findVideo:m.file,isFileId:()=>true,mediaUrl:()=>'/asset',localPathFromUrl:()=>__filename}));
vi.mock('@/lib/autopost/social/mastodon',()=>({MastodonClient:class {upload=m.upload; ready=m.ready; schedule=m.schedule; cancelScheduled=m.cancel;}}));
const origin='https://tubeforge.co';
const accountId='mastodon.social:12';
const when=new Date(Date.now()+3600_000).toISOString();
const prepare={step:'prepare',accountId,fileId:'fixture',when,visibility:'private',caption:'Demo',description:'Video'};
const call=(body:unknown)=>POST(eligibleRequest(origin+'/api/v1/autopost-web/mastodon/schedule',{method:'POST',headers:{origin},body:JSON.stringify(body)}));

beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','owner');
  vi.stubEnv('AUTH_SECRET','t'.repeat(40));
  vi.stubEnv('AUTOPOST_MASTODON_CLIENT_ID','client');
  vi.stubEnv('AUTOPOST_MASTODON_CLIENT_SECRET','secret');
  m.find.mockImplementation(async({where})=>({session_state:'client',access_token:sealToken('fixture','owner:mastodon:'+where.providerAccountId+':access')}));
  m.file.mockResolvedValue({ext:'mp4',size:1});
  m.upload.mockResolvedValue('321');
  m.schedule.mockResolvedValue({scheduledId:'54',scheduledAt:when});
});
afterEach(()=>vi.unstubAllEnvs());

it('prepares an owned video, waits for processing and sends its sealed settings with a stable retry key',async()=>{
  const res=await call(prepare);
  expect(res.status).toBe(200);
  expect(m.file).toHaveBeenCalledWith('owner','fixture');
  const {ticket}=await res.json();
  const confirm={step:'schedule',accountId,ticket,confirm:true};
  m.ready.mockResolvedValueOnce(false).mockResolvedValue(true);
  expect((await call(confirm)).status).toBe(202);
  expect(m.schedule).not.toHaveBeenCalled();
  expect(await (await call(confirm)).json()).toMatchObject({status:'scheduled',scheduledId:'54'});
  await call(confirm);
  expect(m.schedule.mock.calls[0]).toEqual(m.schedule.mock.calls[1]);
  expect(m.schedule.mock.calls[0].slice(0,3)).toEqual(['321','Demo','private']);
});
it('rejects another account, changed settings and absent confirmation before scheduling',async()=>{
  const {ticket}=await (await call(prepare)).json();
  const body={step:'schedule',accountId,ticket,confirm:true};
  for(const changed of [{accountId:'mastodon.social:99'},{visibility:'public'},{confirm:false}]) {
    expect((await call({...body,...changed})).status).toBe(400);
  }
  expect(m.ready).not.toHaveBeenCalled();
  expect(m.schedule).not.toHaveBeenCalled();
});
it('does not upload when the file cannot be found for this owner',async()=>{
  m.file.mockResolvedValue(null);
  expect((await call(prepare)).status).toBe(404);
  expect(m.upload).not.toHaveBeenCalled();
});

it('allows cancellation only with a scheduling receipt for the same account', async () => {
  const {ticket} = await (await call(prepare)).json();
  m.ready.mockResolvedValue(true);
  const {cancelTicket} = await (await call({ step:'schedule', accountId, ticket, confirm:true })).json();
  const body = { step:'cancel', accountId, cancelTicket, confirm:true };
  for (const change of [{accountId:'mastodon.social:99'}, {cancelTicket:'54'}, {scheduledId:'55'}, {confirm:false}]) {
    expect((await call({...body, ...change})).status).toBe(400);
  }
  expect(m.cancel).not.toHaveBeenCalled();
  m.cancel.mockRejectedValueOnce(new Error('not found'));
  expect((await call(body)).status).toBe(502);
  expect(await (await call(body)).json()).toMatchObject({status:'cancelled', scheduledId:'54'});
  expect(m.cancel).toHaveBeenCalledWith('54');
});
