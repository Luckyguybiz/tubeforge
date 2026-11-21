// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {POST} from '@/app/api/v1/autopost-web/threads/posts/route';
import {eligibleRequest} from './eligible-request';
import {sealToken} from '@/lib/autopost/social/security';
const m=vi.hoisted(()=>({account:vi.fn(),create:vi.fn(),read:vi.fn(),consume:vi.fn(),file:vi.fn(),upload:vi.fn(),dispatch:vi.fn(),link:vi.fn()}));
vi.mock('@/server/auth',()=>({auth:async()=>({user:{id:'owner'}})}));
vi.mock('@/server/db',()=>({db:{account:{findFirst:m.account},verificationToken:{create:m.create,findUnique:m.read,deleteMany:m.consume}}}));
vi.mock('@/lib/rate-limit',()=>({rateLimit:async()=>({success:true})}));
vi.mock('@/lib/autopost/media',()=>({findVideo:m.file,isFileId:()=>true,mediaUrl:()=>'/asset',localPathFromUrl:()=>__filename}));
vi.mock('@/lib/autopost/social/threads-video',()=>({ThreadsVideo:class{prepare=m.upload;publishWhenReady=m.dispatch;permalink=m.link;}}));
const origin='https://tubeforge.co',accountId='threads:21';
const call=(body:unknown)=>POST(eligibleRequest(origin+'/api/v1/autopost-web/threads/posts',{method:'POST',headers:{origin},body:JSON.stringify(body)}));
const prep=()=>call({step:'prepare',accountId,fileId:'owned',caption:'Demo'});
beforeEach(()=>{
 vi.resetAllMocks();vi.stubEnv('AUTH_SECRET','q'.repeat(40));vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','owner');
 vi.stubEnv('AUTOPOST_THREADS_CLIENT_ID','app');vi.stubEnv('AUTOPOST_THREADS_CLIENT_SECRET','secret');
 m.account.mockImplementation(async({where})=>({id:'row',scope:'threads_basic threads_content_publish',access_token:sealToken('token','owner:threads:'+where.providerAccountId+':access')}));
 m.file.mockResolvedValue({ext:'mp4'});m.upload.mockResolvedValue('22');
 let row:{token:string;identifier:string;expires:Date}|null=null;
 m.create.mockImplementation(async({data})=>{row=data;});
 m.read.mockImplementation(async({where})=>row?.token===where.token?row:null);
 m.consume.mockImplementation(async()=>{const count=row?1:0;row=null;return {count};});
});
afterEach(()=>vi.unstubAllEnvs());
it('preserves settings across polls and permits only one outbound post for overlapping confirmations',async()=>{
 const {ticket}=await (await prep()).json();
 expect(m.file).toHaveBeenCalledWith('owner','owned');
 expect(m.upload).toHaveBeenCalledWith('/asset','Demo');
 const submit=()=>call({step:'publish',confirm:true,accountId,ticket});
 m.dispatch.mockResolvedValueOnce(null);
 expect((await submit()).status).toBe(202);expect(m.consume).not.toHaveBeenCalled();
 m.link.mockRejectedValueOnce(new Error('permalink not available yet'));
 let posts=0;
 m.dispatch.mockImplementation(async(media,beforePost)=>{
  expect(media).toBe('22');
  await beforePost();posts++;return '88';
 });
 const responses=await Promise.all([submit(),submit()]);
 expect(responses.map(r=>r.status).sort()).toEqual([200,409]);expect(posts).toBe(1);
 expect(await responses.find(r=>r.ok)!.json()).toEqual({status:'published',postId:'88',permalink:null});
});
it('refuses modified settings, another account and retries after a lost publication receipt',async()=>{
 const {ticket}=await (await prep()).json();
 const confirmation={step:'publish',confirm:true,accountId,ticket};
 expect((await call({...confirmation,title:'Changed'})).status).toBe(400);
 expect((await call({...confirmation,accountId:'threads:42'})).status).toBe(400);
 expect(m.dispatch).not.toHaveBeenCalled();
 m.dispatch.mockImplementationOnce(async(_media,claim)=>{await claim();throw new Error('lost response');});
 expect((await (await call(confirmation)).json()).error.code).toBe('unknown_delivery');
 expect((await call(confirmation)).status).toBe(409);expect(m.dispatch).toHaveBeenCalledTimes(1);
});

it('requires recorded publishing permission before sharing the media URL with Threads',async()=>{
 m.account.mockResolvedValue({id:'row',scope:'threads_basic',access_token:'unused'});
 expect((await prep()).status).toBe(409);
 expect(m.upload).not.toHaveBeenCalled();
});
