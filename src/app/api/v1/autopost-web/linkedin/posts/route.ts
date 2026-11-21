import { createHash, randomBytes } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { findVideo, isFileId, probeVideoSeconds, localPathFromUrl, mediaUrl } from '@/lib/autopost/media';
import { linkedInDeliveryAccess } from '@/lib/autopost/social/linkedin-delivery-access';
import { SocialApiError } from '@/lib/autopost/social/api';
import { sealToken, openToken } from '@/lib/autopost/social/security';

import { fitsLinkedInFile, fitsLinkedInDuration } from '@/lib/autopost/social/linkedin-media-limits';

const accountId = z.string().max(160).regex(/^urn:li:person:[\w-]+$/);
const settings = z.object({ caption:z.string().max(3000), audience:z.enum(['CONNECTIONS','PUBLIC']) });
const saved = settings.extend({video:z.string().regex(/^urn:li:video:[\w-]+$/)});
const input = z.discriminatedUnion('step', [
  settings.extend({step:z.literal('prepare'), accountId, fileId:z.string().refine(isFileId)}).strict(),
  z.object({step:z.literal('publish'), accountId, ticket:z.string().regex(/^[a-f0-9]{64}$/), confirm:z.literal(true)}).strict(),
]);
const prefix = 'autopost-linkedin-post:';
const digest = (value:string) => createHash('sha256').update(value).digest('hex');

export async function POST(req:Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = await readBody(req,input);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  let consumed = false;
  try {
    const access = await linkedInDeliveryAccess(user.userId,body.accountId);
    const context = [prefix,user.userId,body.accountId,access.grantId].join(':');
    if (body.step === 'prepare') {
      const limit = await rateLimit({identifier:'linkedin-prepare:'+user.userId,limit:10,window:600});
      if (!limit.success) return fail(429,'rate_limited','Try again later');
      const file = await findVideo(user.userId,body.fileId);
      const path = file && localPathFromUrl(mediaUrl(user.userId,body.fileId,'video',file.ext));
      if (!file || !path) return fail(404,'file_missing','Video unavailable');
      if (!fitsLinkedInFile(file.ext,file.size) || !fitsLinkedInDuration(await probeVideoSeconds(path))) {
        return fail(400,'linkedin_video_spec','Choose an MP4 between 75 KB and 500 MB lasting 3 seconds to 30 minutes');
      }
      const video = await access.client.upload(await openAsBlob(path));
      const ticket = randomBytes(32).toString('hex');
      const token = digest(ticket);
      const identifier = prefix + sealToken(JSON.stringify({...settings.parse(body),video}),context+':'+token);
      await db.verificationToken.create({data:{identifier,token,expires:new Date(Date.now()+60*60_000)}});
      return ok({status:'processing',ticket});
    }
    const token = digest(body.ticket);
    const row = await db.verificationToken.findUnique({where:{token}});
    if (!row?.identifier.startsWith(prefix) || row.expires <= new Date()) return fail(409,'ticket_unavailable','Check your LinkedIn profile');
    let post:z.infer<typeof saved>;
    try { post=saved.parse(JSON.parse(openToken(row.identifier.slice(prefix.length),context+':'+token))); }
    catch { return fail(400,'invalid_ticket','Invalid publication ticket'); }
    const postId = await access.client.publishWhenReady(post.video,post.caption,post.audience,async()=>{
      await access.assertCurrent();
      const used = await db.verificationToken.deleteMany({where:{token,identifier:row.identifier,expires:{gt:new Date()}}});
      if (used.count !== 1) throw new Error('ticket_unavailable');
      consumed=true;
    });
    return postId ? ok({status:'published',postId}) : ok({status:'processing',retryAfterSeconds:60},202);
  } catch (error) {
    if (consumed) return fail(502,'unknown_delivery','Check your LinkedIn profile before posting again');
    if (error instanceof SocialApiError && error.code==='auth') return fail(403,'unavailable','LinkedIn access unavailable');
    if (error instanceof Error && error.message==='ticket_unavailable') return fail(409,'ticket_unavailable','Check your LinkedIn profile');
    return fail(502,'provider_error','Could not confirm this step with LinkedIn');
  }
}
