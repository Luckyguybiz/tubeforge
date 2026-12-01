import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { clientIp, fail, ok, readBody } from '@/lib/autopost/http';

const patterns = { threads:/^threads:\d{1,90}$/, linkedin:/^urn:li:person:[\w-]{1,200}$/, pinterest:/^pinterest:\d{1,90}$/, vimeo:/^vimeo:\d{1,90}$/ };

export async function disconnectStudioGrant(req: Request, platform: keyof typeof patterns) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, z.object({accountId:z.string().regex(patterns[platform])}).strict());
  if (!body.ok) return body.response;
  const owner = { userId:user.userId, provider:'autopost_'+platform, providerAccountId:body.data.accountId };
  const grant = await db.account.findFirst({where:owner, select:{id:true,access_token:true}});
  if (grant) {
    const removed = await db.$transaction(async tx => {
      const result = await tx.account.deleteMany({where:{...owner,id:grant.id,access_token:grant.access_token}});
      if (result.count) await tx.auditLog.create({data:{userId:user.userId, action:'autopost.'+platform+'.disconnect', target:body.data.accountId,
        ipAddress:clientIp(req), userAgent:req.headers.get('user-agent')?.slice(0,200) ?? null}});
      return result;
    });
    if (!removed.count && await db.account.findFirst({where:owner,select:{id:true}})) {
      return fail(409,'connection_changed','The profile was reconnected. Check the current connection.');
    }
  }
  return ok({disconnected:true});
}
