import { db } from '@/server/db';
import { SocialApiError } from './api';
import { studioGrantConfig } from './config';
import { linkedInMemberProfile } from './linkedin-oauth';
import { LinkedInMemberVideo } from './linkedin-video';
import { openToken } from './security';

export async function linkedInDeliveryAccess(userId: string, accountId: string) {
  const config = studioGrantConfig('linkedin',userId);
  if (!config) throw new SocialApiError('auth');
  const where = { userId, provider:'autopost_linkedin', providerAccountId:accountId,
    session_state:config.clientId };
  const active = () => ({ OR:[{expires_at:null},{expires_at:{gt:Math.floor(Date.now()/1000)}}] });
  const row = await db.account.findFirst({ where:{...where,...active()}, select:{id:true,access_token:true,scope:true} });
  if (!row?.access_token || !row.scope?.split(/[ ,]+/).includes('w_member_social')) throw new SocialApiError('auth');
  const token = openToken(row.access_token,userId+':linkedin:'+accountId+':access');
  return {
    grantId:row.id,
    async memberName() {
      const profile = await linkedInMemberProfile(token);
      if ('urn:li:person:' + profile.sub !== accountId) throw new SocialApiError('auth');
      return profile.name;
    },
    client:new LinkedInMemberVideo(token,accountId),
    async assertCurrent() {
      if (!studioGrantConfig('linkedin',userId) || !await db.account.findFirst({
        where:{...where,...active(),id:row.id,access_token:row.access_token,scope:row.scope},select:{id:true},
      })) throw new SocialApiError('auth');
    },
  };
}
