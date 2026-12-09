// @vitest-environment node
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { GET as mastodon } from '@/app/api/v1/auth/mastodon/callback/route';
import { GET as threads } from '@/app/api/v1/auth/threads/callback/route';
import { POST as disconnectThreads } from '@/app/api/v1/autopost-web/threads/disconnect/route';
import { GET as linkedin } from '@/app/api/v1/auth/linkedin/callback/route';
import { POST as disconnectLinkedIn } from '@/app/api/v1/autopost-web/linkedin/disconnect/route';
import { linkedInDeliveryAccess } from '@/lib/autopost/social/linkedin-delivery-access';
import { eligibleRequest } from './eligible-request';
import { createStudioState } from '@/lib/autopost/studio-connection';
import { openToken } from '@/lib/autopost/social/security';

const session = new AsyncLocalStorage<string>();
vi.mock('@/server/auth', () => ({ auth: async () => ({ user: { id: session.getStore() } }) }));

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('Studio authorization ownership', () => {
  beforeAll(async () => {
    const [cluster] = await db.$queryRaw<{name:string; dir:string}[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(cluster).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
    vi.stubEnv('AUTOPOST_THREADS_CLIENT_ID','threads-client');
    vi.stubEnv('AUTOPOST_THREADS_CLIENT_SECRET','threads-secret');
    vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_ID','fixture');
    vi.stubEnv('AUTOPOST_LINKEDIN_CLIENT_SECRET','test-secret');
    vi.stubEnv('AUTOPOST_MASTODON_CLIENT_ID', 'fixture');
    vi.stubEnv('AUTOPOST_MASTODON_CLIENT_SECRET', 'test-secret');
    vi.stubEnv('AUTH_SECRET', 'z'.repeat(40));
  });
  afterAll(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await db.$disconnect(); });

  it.each(['linkedin','mastodon','threads'] as const)('accepts one owner of a contested %s profile and only rotates that owner’s grant', async platform => {
    const users = await Promise.all([0,1].map(() => db.user.create({data:{email: randomUUID()+'@example.invalid'}})));
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS',users.map(user=>user.id).join(','));
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, options: RequestInit) => {
      const url=String(input);
      const parsed=new URL(url);
      if(parsed.hostname==='graph.threads.com'){
        if(parsed.pathname==='/debug_token') return Response.json({data:{is_valid:true,app_id:'threads-client',user_id:'873',scopes:['threads_basic','threads_content_publish']}});
        if(parsed.searchParams.get('grant_type')==='client_credentials') return Response.json({access_token:'app-fixture'});
        if(parsed.pathname==='/oauth/access_token') return Response.json({access_token:(options.body as URLSearchParams).get('code')});
        if(parsed.pathname==='/access_token') return Response.json({access_token:parsed.searchParams.get('access_token'),expires_in:3600});
        if(parsed.pathname==='/v1.0/me') return Response.json({id:'873',username:'fixture'});
        throw new Error('Unexpected Threads request');
      }
      if (url.endsWith('/accessToken')) return Response.json({access_token:(options.body as URLSearchParams).get('code'),expires_in:3600});
      if (url.endsWith('/introspectToken')) return Response.json({active:true,scope:'openid,profile,w_member_social'});
      if (url.endsWith('/userinfo')) return Response.json({sub:'873',name:'Fixture'});
      if (url.endsWith('/oauth/token')) return Response.json({
        access_token:(options.body as URLSearchParams).get('code'), token_type:'bearer', scope:'profile write:media write:statuses',
      });
      if (url.endsWith('/api/v1/accounts/verify_credentials')) return Response.json({id:'873',acct:'fixture'});
      throw new Error('Unexpected network request');
    }));
    const connect = async (userId: string, code: string) => {
      const state = await createStudioState(userId,platform,'UTC');
      const req = new Request('https://tubeforge.co/api/v1/auth/'+platform+'/callback?'+new URLSearchParams({code,state}));
      const res = await session.run(userId,()=>({mastodon,linkedin,threads}[platform])(req));
      return new URL(res.headers.get('location')!).searchParams;
    };
    // A studio Threads or LinkedIn sign-in becomes a channel (status ok); Mastodon stays a studio grant (authorized).
    const done = platform === 'mastodon' ? 'authorized' : 'ok';
    const results = await Promise.all(users.map(user=>connect(user.id,user.id)));
    expect(results.map(r=>r.get('status')).sort()).toEqual([done,'error'].sort());
    expect(results.find(r=>r.get('status')==='error')?.get('reason')).toBe('channel_taken');
    const winner = users[results.findIndex(r=>r.get('status')===done)].id;
    const where = {provider:'autopost_'+platform,providerAccountId:{linkedin:'urn:li:person:873',threads:'threads:873',mastodon:'mastodon.social:873'}[platform]};
    const stored = async () => {
      const rows = await db.account.findMany({where});
      expect(rows).toHaveLength(1);
      expect(rows[0].userId).toBe(winner);
      return openToken(rows[0].access_token!,winner+':'+platform+':'+where.providerAccountId+':access');
    };
    expect(await stored()).toBe(winner);
    expect((await connect(winner,'rotated')).get('status')).toBe(done);
    expect(await stored()).toBe('rotated');
    if (platform === 'linkedin' || platform === 'threads') {
      const access = platform==='linkedin' ? await linkedInDeliveryAccess(winner,where.providerAccountId) : null;
      await access?.assertCurrent();
      vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS','');
      if (access) await expect(access.assertCurrent()).rejects.toMatchObject({code:'auth'});
      vi.stubEnv('NEXT_PUBLIC_APP_URL','https://tubeforge.co');
      const remove = (userId: string) => session.run(userId, () => ({linkedin:disconnectLinkedIn,threads:disconnectThreads}[platform])(eligibleRequest(
        'https://tubeforge.co/api/v1/autopost-web/'+platform+'/disconnect', { method:'POST', headers:{origin:'https://tubeforge.co'},
          body:JSON.stringify({accountId:where.providerAccountId}) })));
      const other = users.find(user=>user.id!==winner)!;
      expect((await remove(other.id)).status).toBe(200);
      expect(await stored()).toBe('rotated');
      expect((await remove(winner)).status).toBe(200);
      expect(await db.account.count({where})).toBe(0);
      vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS',winner);
      if (access) await expect(access.assertCurrent()).rejects.toMatchObject({code:'auth'});
      expect((await remove(winner)).status).toBe(200);
    }
  });
});
