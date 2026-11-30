import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';

const patterns = { threads:/^threads:\d{1,90}$/, linkedin:/^urn:li:person:[\w-]{1,200}$/, pinterest:/^pinterest:\d{1,90}$/, telegram:/^telegram:-100\d{1,16}$/ };

export async function disconnectStudioGrant(req: Request, platform: keyof typeof patterns) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, z.object({accountId:z.string().regex(patterns[platform])}).strict());
  if (!body.ok) return body.response;
  const owner = { userId:user.userId, provider:'autopost_'+platform, providerAccountId:body.data.accountId };
  const grant = await db.account.findFirst({where:owner, select:{id:true,access_token:true}});
  if (grant) {
    const removed = await db.account.deleteMany({where:{...owner,id:grant.id,access_token:grant.access_token}});
    if (!removed.count && await db.account.findFirst({where:owner,select:{id:true}})) {
      return fail(409,'connection_changed','The profile was reconnected. Check the current connection.');
    }
  }
  return ok({disconnected:true});
}
