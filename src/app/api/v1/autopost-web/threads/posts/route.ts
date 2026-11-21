import { createHash,randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail,ok,readBody } from '@/lib/autopost/http';
import { findVideo,isFileId,mediaUrl } from '@/lib/autopost/media';
import { studioGrantConfig } from '@/lib/autopost/social/config';
import { ThreadsVideo } from '@/lib/autopost/social/threads-video';
import { sealToken,openToken } from '@/lib/autopost/social/security';

const accountId=z.string().regex(/^threads:\d{1,90}$/);
const settings=z.object({caption:z.string().refine(s=>Array.from(s).length<=500)});
const saved=z.object({containerId:z.string().regex(/^\d{1,90}$/)});
const input=z.discriminatedUnion('step',[
  settings.extend({step:z.literal('prepare'),accountId,fileId:z.string().refine(isFileId)}).strict(),
  z.object({step:z.literal('publish'),accountId,ticket:z.string().regex(/^[a-f0-9]{64}$/),confirm:z.literal(true)}).strict(),
]);
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const prefix='autopost-threads-video:';

export async function POST(req:Request) {
  const user=await requireBrowserUser(req);
  if(user instanceof NextResponse) return user;
  const parsed=await readBody(req,input);
  if(!parsed.ok) return parsed.response;
  const body=parsed.data;
  const cfg=studioGrantConfig('threads',user.userId);
  if(!cfg) return fail(403,'unavailable','Threads test access required');
  const owner={userId:user.userId,provider:'autopost_threads',providerAccountId:body.accountId,session_state:cfg.clientId};
  const active=()=>({OR:[{expires_at:null},{expires_at:{gt:Math.floor(Date.now()/1000)}}]});
  const grant=await db.account.findFirst({where:{...owner,...active()},select:{id:true,access_token:true,scope:true}});
  if(!grant?.access_token || !grant.scope?.split(/[ ,]+/).includes('threads_content_publish')) return fail(409,'channel_lost','Reconnect Threads');
  const context=user.userId+':threads:'+body.accountId;
  let consumed=false;
  try {
    const client=new ThreadsVideo(openToken(grant.access_token,context+':access'));
    if(body.step==='prepare') {
      const limit=await rateLimit({identifier:'threads-prepare:'+user.userId,limit:10,window:600});
      if(!limit.success)return fail(429,'rate_limited','Try again later');
      const file=await findVideo(user.userId,body.fileId);
      if(!file)return fail(404,'file_missing','Video unavailable');
      const containerId=await client.prepare(mediaUrl(user.userId,body.fileId,'video',file.ext),body.caption);
      const ticket=randomBytes(32).toString('hex');
      const token=digest(ticket);
      const identifier=prefix+sealToken(JSON.stringify({containerId}),context+':'+grant.id+':'+token);
      await db.verificationToken.create({data:{identifier,token,expires:new Date(Date.now()+30*60_000)}});
      return ok({status:'processing',ticket});
    }
    const token=digest(body.ticket);
    const row=await db.verificationToken.findUnique({where:{token}});
    if(!row?.identifier.startsWith(prefix) || row.expires<=new Date())return fail(409,'ticket_unavailable','Check your Threads profile before posting again');
    let data:z.infer<typeof saved>;
    try {data=saved.parse(JSON.parse(openToken(row.identifier.slice(prefix.length),context+':'+grant.id+':'+token)));}
    catch{return fail(400,'invalid_ticket','Wrong Threads profile or request');}
    const postId=await client.publishWhenReady(data.containerId,async()=>{
      if(!await db.account.findFirst({where:{...owner,...active(),id:grant.id,access_token:grant.access_token},select:{id:true}})) throw new Error('channel_lost');
      const used=await db.verificationToken.deleteMany({where:{token,identifier:row.identifier,expires:{gt:new Date()}}});
      if(used.count!==1) throw new Error('ticket_unavailable');
      consumed=true;
    });
    if (!postId) return ok({status:'processing',retryAfterSeconds:15},202);
    const permalink = await client.permalink(postId).catch(() => null);
    return ok({status:'published',postId,permalink});
  }catch(error){
    if(consumed)return fail(502,'unknown_delivery','Check your Threads profile before retrying');
    if(error instanceof Error && ['ticket_unavailable','channel_lost'].includes(error.message))return fail(409,error.message,'Check the connection and Threads profile');
    return fail(502,'provider_error','Could not complete this step with Threads');
  }
}
