import { after } from 'next/server';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { studioGrantConfig } from './config';
import { openToken, sealToken } from './security';
import { renewThreadsToken, ThreadsTokenRevoked } from './threads-oauth';

type Grant = { provider:string; providerAccountId:string; expires_at:number|null };
export function renewActiveThreadsProfiles(userId:string,grants:Grant[]) {
  const client = studioGrantConfig('threads',userId);
  if (!client) return;
  const now = Math.floor(Date.now()/1000);
  const due = grants.filter(g=>g.provider==='autopost_threads' && g.expires_at!==null && g.expires_at>now && g.expires_at<=now+7*86400);
  if (!due.length) return;
  after(async()=>{
    for (const grant of due) {
      try {
        const owner = {userId,provider:grant.provider,providerAccountId:grant.providerAccountId,session_state:client.clientId};
        const limit = await rateLimit({identifier:'threads-renew:'+userId+':'+grant.providerAccountId,limit:1,window:3600});
        if (!limit.success) continue;
        const row = await db.account.findFirst({where:{...owner,expires_at:grant.expires_at},select:{id:true,access_token:true}});
        if (!row?.access_token || grant.expires_at! <= Date.now()/1000) continue;
        const context = userId+':threads:'+grant.providerAccountId+':access';
        const current = {...owner,id:row.id,access_token:row.access_token,expires_at:grant.expires_at};
        let renewed;
        try { renewed = await renewThreadsToken(client,openToken(row.access_token,context)); }
        catch (error) {
          if (error instanceof ThreadsTokenRevoked) await db.account.updateMany({where:current,data:{expires_at:now,scope:''}});
          continue;
        }
        if ('threads:'+renewed.remoteId!==grant.providerAccountId || !renewed.expiresAt) continue;
        await db.account.updateMany({where:current,
          data:{access_token:sealToken(renewed.accessToken,context),expires_at:renewed.expiresAt,scope:renewed.scope}});
      } catch {
        // An unsuccessful renewal must not erase a still-valid grant.
      }
    }
  });
}
