// @vitest-environment node
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect,it,vi} from 'vitest';
import {db} from '@/server/db';
import {sealToken} from '@/lib/autopost/social/security';
import {eligibleRequest} from './eligible-request';

let owner:string;
vi.mock('@/server/auth',()=>({auth:async()=>({user:{id:owner}})}));
it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('allows one LinkedIn post when two live database requests reach the same confirmation',async()=>{
  const [cluster]=await db.$queryRaw<{name:string;dir:string}[]>`select current_database() as name,current_setting('data_directory') as dir`;
  expect(cluster).toEqual({name:'autopost_dispatch_test',dir:process.env.AUTOPOST_DISPATCH_TEST_DIR});
  const dir=await mkdtemp(join(tmpdir(),'linkedin-post-'));
  try {
    owner=randomUUID();
    vi.stubEnv('AUTH_SECRET','x'.repeat(48));vi.stubEnv('AUTOPOST_MEDIA_DIR',dir);
    vi.stubEnv('NEXT_PUBLIC_APP_URL','https://fixture.invalid');vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS',owner);
    vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_ID','app');vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_SECRET','fixture');
    const {storeVideo}=await import('@/lib/autopost/media');
    const {POST}=await import('@/app/api/v1/autopost-web/linkedin/posts/route');
    const accountId='urn:li:person:tester';
    await db.user.create({data:{id:owner,email:owner+'@example.invalid'}});
    const connect=()=>db.account.create({data:{userId:owner,provider:'autopost_linkedin',providerAccountId:accountId,type:'oauth',session_state:'app',
      scope:'openid profile w_member_social',access_token:sealToken('test',owner+':linkedin:'+accountId+':access')}});
    await connect();
    const bytes=await readFile('public/demo/2d-cats-2.mp4');
    const {fileId}=await storeVideo(owner,new Blob([new Uint8Array(bytes)]).stream());
    const barrier=Promise.withResolvers<void>();
    let polling=0, posts=0;
    const { LinkedInMemberVideo }=await import('@/lib/autopost/social/linkedin-video');
    vi.spyOn(LinkedInMemberVideo.prototype,'upload').mockResolvedValue('urn:li:video:demo');
    vi.spyOn(LinkedInMemberVideo.prototype,'ready').mockImplementation(async()=>{
      if (++polling===2) barrier.resolve();
      await barrier.promise;
      return true;
    });
    vi.stubGlobal('fetch',vi.fn(async(input:string|URL,options:RequestInit)=>{
      expect(String(input)).toBe('https://api.linkedin.com/rest/posts');
      expect(options.method).toBe('POST');
      expect(JSON.parse(String(options.body))).toMatchObject({author:accountId,visibility:'CONNECTIONS',commentary:'Demo'});
      posts++;
      return new Response(null,{status:201,headers:{'x-restli-id':'urn:li:share:123'}});
    }));
    const call=(body:object)=>POST(eligibleRequest('https://fixture.invalid/api/v1/autopost-web/linkedin/posts',{
      method:'POST',headers:{origin:'https://fixture.invalid'},body:JSON.stringify(body)}));
    const prepared=await call({step:'prepare',accountId,fileId,audience:'CONNECTIONS',caption:'Demo'});
    expect(prepared.status).toBe(200);
    const {ticket}=await prepared.json();
    const submit=()=>call({step:'publish',accountId,ticket,confirm:true});
    const responses=await Promise.all([submit(),submit()]);
    expect(responses.map(r=>r.status).sort()).toEqual([200,409]);
    expect(await (responses.find(r=>r.status===200)!).json()).toEqual({status:'published',postId:'urn:li:share:123'});
    expect((await submit()).status).toBe(409);
    const draft=await call({step:'prepare',accountId,fileId,audience:'PUBLIC',caption:'Next'});
    const nextTicket=(await draft.json()).ticket;
    const { POST:disconnect }=await import('@/app/api/v1/autopost-web/linkedin/disconnect/route');
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','');
    expect((await disconnect(eligibleRequest('https://fixture.invalid/api/v1/autopost-web/linkedin/disconnect',{
      method:'POST',headers:{origin:'https://fixture.invalid'},body:JSON.stringify({accountId})}))).status).toBe(200);
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS',owner);
    const confirmOld=()=>call({step:'publish',accountId,ticket:nextTicket,confirm:true});
    expect((await (await confirmOld()).json()).error.code).toBe('unavailable');
    await connect();
    expect((await (await confirmOld()).json()).error.code).toBe('invalid_ticket');
    expect(polling).toBe(2);expect(posts).toBe(1);
  } finally {
    vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();await db.$disconnect();await rm(dir,{recursive:true,force:true});
  }
});
