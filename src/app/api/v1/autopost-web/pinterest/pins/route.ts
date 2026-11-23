import { createHash,randomBytes } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail,ok,readBody } from '@/lib/autopost/http';
import { findVideo,isFileId,localPathFromUrl,mediaUrl } from '@/lib/autopost/media';
import { studioGrantConfig } from '@/lib/autopost/social/config';
import { PinterestVideo } from '@/lib/autopost/social/pinterest-video';
import { pinterestMediaType, validPinLink } from '@/lib/autopost/social/pinterest-pin-input';
import { sealToken,openToken } from '@/lib/autopost/social/security';

const accountId=z.string().regex(/^pinterest:\d{1,90}$/);
const settings=z.object({board:z.object({id:z.string().regex(/^\d+$/),privacy:z.enum(['PUBLIC','SECRET'])}).strict(),
  title:z.string().min(1).max(100),description:z.string().max(800),
  link:z.string().trim().max(2048).refine(value => !value || validPinLink(value)).transform(value => value || undefined).optional()});
const saved=settings.extend({mediaId:z.string().regex(/^\d+$/)});
const input=z.discriminatedUnion('step',[
  settings.extend({step:z.literal('prepare'),accountId,fileId:z.string().refine(isFileId)}).strict(),
  z.object({step:z.literal('publish'),accountId,ticket:z.string().regex(/^[a-f0-9]{64}$/),confirm:z.literal(true)}).strict(),
]);
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const prefix='autopost-pinterest-pin:';

export async function POST(req:Request) {
  const user=await requireBrowserUser(req);
  if(user instanceof NextResponse) return user;
  const parsed=await readBody(req,input);
  if(!parsed.ok) return parsed.response;
  const body=parsed.data;
  const cfg=studioGrantConfig('pinterest',user.userId);
  if(!cfg) return fail(403,'unavailable','Pinterest test access required');
  const owner={userId:user.userId,provider:'autopost_pinterest',providerAccountId:body.accountId,session_state:cfg.clientId};
  const active=()=>({OR:[{expires_at:null},{expires_at:{gt:Math.floor(Date.now()/1000)}}]});
  const grant=await db.account.findFirst({where:{...owner,...active()},select:{id:true,access_token:true,scope:true}});
  if(!grant?.access_token || !grant.scope?.split(/[ ,]+/).includes('pins:write')) return fail(409,'channel_lost','Reconnect Pinterest');
  const context=user.userId+':pinterest:'+body.accountId;
  let consumed=false;
  try {
    const client=new PinterestVideo(openToken(grant.access_token,context+':access'),grant.scope);
    if(body.step==='prepare') {
      const limit=await rateLimit({identifier:'pinterest-prepare:'+user.userId,limit:10,window:600});
      if(!limit.success)return fail(429,'rate_limited','Try again later');
      const file=await findVideo(user.userId,body.fileId);
      const path=file && localPathFromUrl(mediaUrl(user.userId,body.fileId,'video',file.ext));
      if(!file || !path)return fail(404,'file_missing','Video unavailable');
      const type = pinterestMediaType(file.ext);
      if (!type) return fail(400,'unsupported_pinterest_video','Choose an MP4, MOV or M4V video.');
      await client.checkBoard(body.board);
      const mediaId=await client.upload(await openAsBlob(path,{type}));
      const ticket=randomBytes(32).toString('hex');
      const token=digest(ticket);
      const identifier=prefix+sealToken(JSON.stringify({...settings.parse(body),mediaId}),context+':'+grant.id+':'+token);
      await db.verificationToken.create({data:{identifier,token,expires:new Date(Date.now()+30*60_000)}});
      return ok({status:'processing',ticket});
    }
    const token=digest(body.ticket);
    const row=await db.verificationToken.findUnique({where:{token}});
    if(!row?.identifier.startsWith(prefix) || row.expires<=new Date())return fail(409,'ticket_unavailable','Check the board before preparing another Pin');
    let data:z.infer<typeof saved>;
    try {data=saved.parse(JSON.parse(openToken(row.identifier.slice(prefix.length),context+':'+grant.id+':'+token)));}
    catch{return fail(400,'invalid_ticket','Wrong Pinterest account or request');}
    const pinId=await client.createPinWhenReady(data.mediaId,data.board,data.title,data.description,async()=>{
      if(!await db.account.findFirst({where:{...owner,...active(),id:grant.id,access_token:grant.access_token},select:{id:true}})) throw new Error('channel_lost');
      const used=await db.verificationToken.deleteMany({where:{token,identifier:row.identifier,expires:{gt:new Date()}}});
      if(used.count!==1) throw new Error('ticket_unavailable');
      consumed=true;
    },data.link);
    return pinId ? ok({status:'published',pinId,boardId:data.board.id}) : ok({status:'processing',retryAfterSeconds:15},202);
  }catch(error){
    if(consumed)return fail(502,'unknown_delivery','Check the Pinterest board before retrying');
    if(error instanceof Error && ['ticket_unavailable','channel_lost'].includes(error.message))return fail(409,error.message,'Check the connection and board');
    return fail(502,'provider_error','Could not complete this step with Pinterest');
  }
}
