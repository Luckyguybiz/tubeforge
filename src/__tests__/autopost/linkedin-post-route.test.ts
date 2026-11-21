// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/linkedin/posts/route';
import { eligibleRequest } from './eligible-request';

const m=vi.hoisted(()=>({create:vi.fn(),find:vi.fn(),consume:vi.fn(),publish:vi.fn(),upload:vi.fn(),current:vi.fn()}));
vi.mock('@/server/db',()=>({db:{verificationToken:{create:m.create,findUnique:m.find,deleteMany:m.consume}}}));
vi.mock('@/server/auth',()=>({auth:async()=>({user:{id:'owner'}})}));
vi.mock('@/lib/rate-limit',()=>({rateLimit:async()=>({success:true})}));
vi.mock('@/lib/autopost/media',()=>({isFileId:()=>true,findVideo:async()=>({ext:'mp4',size:75_000}),probeVideoSeconds:async()=>3,mediaUrl:()=>'/asset',localPathFromUrl:()=>__filename}));
vi.mock('@/lib/autopost/social/linkedin-delivery-access',()=>({linkedInDeliveryAccess:async()=>({grantId:'grant',assertCurrent:m.current,client:{upload:m.upload,publishWhenReady:m.publish}})}));
const origin='https://tubeforge.co';
const accountId='urn:li:person:qa';
const call=(data:object)=>POST(eligibleRequest(origin+'/api/v1/autopost-web/linkedin/posts',{method:'POST',headers:{origin},body:JSON.stringify(data)}));
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
it.each([false,true])('seals the audience and consumes the post permission once, lost response %s',async(lost)=>{
  vi.stubEnv('AUTH_SECRET','t'.repeat(40));
  m.upload.mockResolvedValue('urn:li:video:sample');
  const {ticket}=await (await call({step:'prepare',accountId,fileId:'video',audience:'CONNECTIONS',caption:'Hello'})).json();
  m.find.mockResolvedValue(m.create.mock.calls[0][0].data);
  const confirm={step:'publish',accountId,ticket,confirm:true};
  expect((await call({...confirm,accountId:'urn:li:person:other'})).status).toBe(400);
  expect((await call({...confirm,audience:'PUBLIC'})).status).toBe(400);
  expect((await call({...confirm,confirm:false})).status).toBe(400);
  expect(m.publish).not.toHaveBeenCalled();
  m.publish.mockResolvedValueOnce(null);
  expect((await call(confirm)).status).toBe(202);
  expect(m.consume).not.toHaveBeenCalled();
  m.consume.mockResolvedValueOnce({count:1}).mockResolvedValue({count:0});
  m.publish.mockImplementation(async(video,caption,audience,before)=>{
    expect([video,caption,audience]).toEqual(['urn:li:video:sample','Hello','CONNECTIONS']);
    await before();
    if(lost) throw Error('response lost');
    return 'urn:li:share:42';
  });
  const result=await (await call(confirm)).json();
  if(lost) expect(result.error.code).toBe('unknown_delivery');
  else expect(result).toEqual({status:'published',postId:'urn:li:share:42'});
  expect((await call(confirm)).status).toBe(409);
});
