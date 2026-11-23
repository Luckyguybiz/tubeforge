// @vitest-environment node
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect,it,vi} from 'vitest';
import {db} from '@/server/db';
import {sealToken} from '@/lib/autopost/social/security';
import {eligibleRequest} from './eligible-request';

let owner:string;
vi.mock('@/server/auth',()=>({auth:async()=>({user:{id:owner}})}));
it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR).each(['PUBLIC','SECRET'] as const)('allows one Pinterest post on a %s board when two requests confirm the same ticket',async privacy=>{
  const [cluster]=await db.$queryRaw<{name:string;dir:string}[]>`select current_database() as name,current_setting('data_directory') as dir`;
  expect(cluster).toEqual({name:'autopost_dispatch_test',dir:process.env.AUTOPOST_DISPATCH_TEST_DIR});
  const dir=await mkdtemp(join(tmpdir(),'pinterest-pin-'));
  try {
    owner=randomUUID();
    vi.stubEnv('AUTH_SECRET','x'.repeat(48));vi.stubEnv('AUTOPOST_MEDIA_DIR',dir);
    vi.stubEnv('NEXT_PUBLIC_APP_URL','https://fixture.invalid');vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS',owner);
    vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_ID','app');vi.stubEnv('AUTOPOST_PINTEREST_CLIENT_SECRET','fixture');
    const {storeVideo}=await import('@/lib/autopost/media');
    const {POST}=await import('@/app/api/v1/autopost-web/pinterest/pins/route');
    const accountId='pinterest:42';
    await db.user.create({data:{id:owner,email:owner+'@example.invalid'}});
    const connect=()=>db.account.create({data:{userId:owner,provider:'autopost_pinterest',providerAccountId:accountId,type:'oauth',session_state:'app',
      scope:'boards:read,boards:write,pins:read,pins:write'+(privacy==='SECRET'?',boards:read_secret,pins:write_secret':''),access_token:sealToken('test',owner+':pinterest:'+accountId+':access')}});
    await connect();
    const bytes=Uint8Array.from([0,0,0,24,102,116,121,112,105,115,111,109,0,1,2,3]);
    const {fileId}=await storeVideo(owner,new Blob([bytes]).stream());
    const board={id:'31',name:'Demo',privacy};
    const link = privacy === 'SECRET' ? 'https://tubeforge.co/autopost/demo' : undefined;
    const barrier=Promise.withResolvers<void>();
    let polling=0, posts=0;
    vi.stubGlobal('fetch',vi.fn(async(input:string|URL,options:RequestInit)=>{
      const url=new URL(input);
      if(url.href==='https://api.pinterest.com/v5/boards/31')return Response.json(board);
      if(url.href==='https://api.pinterest.com/v5/media')return Response.json({media_id:'21',media_type:'video',
        upload_url:'https://pinterest-media-upload.s3-accelerate.amazonaws.com/',upload_parameters:{key:'fixture'}});
      if(url.hostname==='pinterest-media-upload.s3-accelerate.amazonaws.com')return new Response(null,{status:204});
      if(url.href==='https://api.pinterest.com/v5/media/21'){
        if(++polling===2)barrier.resolve();
        await barrier.promise;
        return Response.json({media_id:'21',media_type:'video',status:'succeeded'});
      }
      if(url.href==='https://api.pinterest.com/v5/pins' && options.method==='POST'){
        const pin = JSON.parse(String(options.body));
        expect(pin.board_id).toBe(board.id);
        expect(pin.link).toBe(link);
        posts++;return Response.json({id:'100',board_id:'31'});
      }
      throw new Error('Unexpected provider request');
    }));
    const call=(body:object)=>POST(eligibleRequest('https://fixture.invalid/api/v1/autopost-web/pinterest/pins',{
      method:'POST',headers:{origin:'https://fixture.invalid'},body:JSON.stringify(body)}));
    const prepare={step:'prepare',accountId,fileId,board:{id:board.id,privacy:board.privacy},title:'Demo',description:''};
    const invalidLink=await call({...prepare,link:'data:text/plain,no'});
    expect(invalidLink.status).toBe(400);
    const webm=await storeVideo(owner,new Blob([Uint8Array.from([0x1a,0x45,0xdf,0xa3,0x80,0x80,0x80,0x80,0,0,0,0,0,0,0,0])]).stream());
    const unsupported=await call({...prepare,fileId:webm.fileId});
    expect(unsupported.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
    const prepared=await call({...prepare,link});
    expect(prepared.status).toBe(200);
    const {ticket}=await prepared.json();
    expect((await call({step:'publish',accountId,ticket,confirm:true,link:'https://example.com/changed'})).status).toBe(400);
    const submit=()=>call({step:'publish',accountId,ticket,confirm:true});
    const responses=await Promise.all([submit(),submit()]);
    expect(responses.map(r=>r.status).sort()).toEqual([200,409]);
    expect(await (responses.find(r=>r.status===200)!).json()).toEqual({status:'published',pinId:'100',boardId:'31'});
    expect((await submit()).status).toBe(409);
    const draft=await call({step:'prepare',accountId,fileId,board:{id:board.id,privacy:board.privacy},title:'Next',description:''});
    const nextTicket=(await draft.json()).ticket;
    const { POST:disconnect }=await import('@/app/api/v1/autopost-web/pinterest/disconnect/route');
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','');
    expect((await disconnect(eligibleRequest('https://fixture.invalid/api/v1/autopost-web/pinterest/disconnect',{
      method:'POST',headers:{origin:'https://fixture.invalid'},body:JSON.stringify({accountId})}))).status).toBe(200);
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS',owner);
    const confirmOld=()=>call({step:'publish',accountId,ticket:nextTicket,confirm:true});
    expect((await (await confirmOld()).json()).error.code).toBe('channel_lost');
    await connect();
    expect((await (await confirmOld()).json()).error.code).toBe('invalid_ticket');
    expect(polling).toBe(2);expect(posts).toBe(1);
  } finally {
    vi.unstubAllGlobals();vi.unstubAllEnvs();
    if (owner) await db.user.deleteMany({where:{id:owner}});
    await db.$disconnect();await rm(dir,{recursive:true,force:true});
  }
});
