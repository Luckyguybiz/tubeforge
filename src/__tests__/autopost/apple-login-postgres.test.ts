// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { accountIsEligible, onlineReceipt } from '@/lib/autopost/eligibility-server';
import { POST as native } from '@/app/api/v1/mobile/auth/apple/route';
import { POST as android } from '@/app/api/v1/mobile/auth/apple/browser/route';
import { appleBrowserCallback } from '@/lib/autopost/apple-browser';
import { appleIdentity, exchangeAppleCode } from '@/lib/autopost/apple-identity';

vi.mock('@/lib/rate-limit', () => ({rateLimit:async()=>({success:true})}));
vi.mock('@/lib/autopost/apple-identity',async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/apple-identity')>(), appleIdentity:vi.fn(),exchangeAppleCode:vi.fn(),
}));

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('Apple login on temporary PostgreSQL',()=>{
  beforeAll(async()=>{
    const [identity]=await db.$queryRaw<{name:string;dir:string}[]>`SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({name:'autopost_dispatch_test',dir:process.env.AUTOPOST_DISPATCH_TEST_DIR});
    vi.stubEnv('AUTH_SECRET','local-apple-qa');
    vi.stubEnv('AUTOPOST_APPLE_WEB_CLIENT_ID','co.tubeforge.autopost.web');
    vi.stubEnv('AUTOPOST_APPLE_IOS_CLIENT_ID','co.tubeforge.autopost');
  });
  afterAll(async()=>{vi.unstubAllEnvs();await db.$disconnect();});
  const post=(body:unknown)=>new Request('http://localhost/api/v1/mobile/auth/apple',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  it('keeps the same owner across native and browser login with an Apple relay address',async()=>{
    vi.stubEnv('AUTOPOST_AGE_GATE','true');
    const sub=randomUUID(), email=sub+'@privaterelay.appleid.com';
    vi.mocked(appleIdentity).mockResolvedValue({sub,email});
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    expect((await native(post({step:'start',access:''}))).status).toBe(403);
    const {nonce}=await (await native(post({step:'start',access:onlineReceipt()}))).json();
    const finish={step:'finish',nonce,identity:'example',code:'local'};
    const first=await native(post(finish));
    expect(first.status).toBe(200);
    const account=await first.json();
    expect(account.user.email).toBe(email);
    expect(account.apiKey).toMatch(/^tf_/);
    expect((await native(post(finish))).status).toBe(400);
    vi.mocked(appleIdentity).mockResolvedValue({sub,email:undefined});
    const verifier='12'.repeat(32);
    const challenge=createHash('sha256').update(verifier).digest('hex');
    const {url}=await (await android(post({step:'start',challenge}))).json();
    const authUrl=new URL(url);
    expect(authUrl.hostname).toBe('appleid.apple.com');
    const cb=await appleBrowserCallback(new URLSearchParams({state:authUrl.searchParams.get('state')!,code:'local-web',id_token:'fixture-web-id'}));
    const ret=new URL(cb.headers.get('location')!);
    expect(ret.protocol).toBe('autopost:');
    const redeem={step:'finish',grant:ret.searchParams.get('grant'),verifier};
    expect((await android(post({...redeem,verifier:'98'.repeat(32)}))).status).toBe(401);
    const second=await android(post(redeem));
    expect(second.status).toBe(200);
    expect((await second.json()).user.id).toBe(account.user.id);
    expect((await android(post(redeem))).status).toBe(401);
    expect(await db.user.count({where:{email}})).toBe(1);
  });
  it('allows ordinary sign-in but asks for registration before creating a new Apple account when the gate is on',async()=>{
    vi.stubEnv('AUTOPOST_AGE_GATE','true');
    const sub=randomUUID(),email=sub+'@example.invalid';
    vi.mocked(appleIdentity).mockResolvedValue({sub,email});
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    const challenge=await native(post({step:'start'}));
    expect(challenge.status).toBe(200);
    const {nonce}=await challenge.json();
    const finish=await native(post({step:'finish',nonce,identity:'example',code:'local'}));
    expect(finish.status).toBe(403);
    expect((await finish.json()).error.code).toBe('apple_registration_required');
    expect(await db.user.count({where:{email}})).toBe(0);
  });
  it('creates a new account on the phone without an age receipt when the gate is off',async()=>{
    vi.stubEnv('AUTOPOST_AGE_GATE','false');
    const sub=randomUUID(),email=sub+'@example.invalid';
    vi.mocked(appleIdentity).mockResolvedValue({sub,email});
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    const challenge=await native(post({step:'start'}));
    expect(challenge.status).toBe(200);
    const {nonce}=await challenge.json();
    const finish=await native(post({step:'finish',nonce,identity:'example',code:'local'}));
    expect(finish.status).toBe(200);
    const account=await finish.json();
    expect(account.user.email).toBe(email);
    expect(account.apiKey).toMatch(/^tf_/);
    expect(await db.user.count({where:{email}})).toBe(1);
    expect(await db.account.count({where:{userId:account.user.id,provider:{in:['apple','autopost_apple_ios']}}})).toBe(2);
    // No declaration was made, so none is stored; a returning sign-in keeps the same account.
    expect(await accountIsEligible(account.user.id)).toBe(false);
    const again=await (await native(post({step:'start'}))).json();
    const second=await native(post({step:'finish',nonce:again.nonce,identity:'example',code:'local'}));
    expect((await second.json()).user.id).toBe(account.user.id);
    // The device key of the new account reaches the app API.
    expect(await db.apiKey.count({where:{userId:account.user.id,revokedAt:null}})).toBe(2);
  });
  it('accepts a receipt from an older app and ignores a stale one when the gate is off',async()=>{
    vi.stubEnv('AUTOPOST_AGE_GATE','false');
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    const signUp=async(access:string)=>{
      const sub=randomUUID();
      vi.mocked(appleIdentity).mockResolvedValue({sub,email:sub+'@example.invalid'});
      const start=await native(post({step:'start',access}));
      expect(start.status).toBe(200);
      const finish=await native(post({step:'finish',nonce:(await start.json()).nonce,identity:'example',code:'local'}));
      expect(finish.status).toBe(200);
      return (await finish.json()).user.id as string;
    };
    expect(await accountIsEligible(await signUp(onlineReceipt()))).toBe(true);
    expect(await accountIsEligible(await signUp(''))).toBe(false);
  });
  it('creates a new account through the browser flow without an age receipt when the gate is off',async()=>{
    vi.stubEnv('AUTOPOST_AGE_GATE','false');
    const sub=randomUUID(),email=sub+'@example.invalid';
    vi.mocked(appleIdentity).mockResolvedValue({sub,email});
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    const verifier='34'.repeat(32);
    const challenge=createHash('sha256').update(verifier).digest('hex');
    const start=await android(post({step:'start',challenge,access:'stale'}));
    expect(start.status).toBe(200);
    const authUrl=new URL((await start.json()).url);
    const cb=await appleBrowserCallback(new URLSearchParams({state:authUrl.searchParams.get('state')!,code:'local-web',id_token:'fixture-web-id'}));
    const ret=new URL(cb.headers.get('location')!);
    expect(ret.searchParams.get('error')).toBeNull();
    const redeemed=await android(post({step:'finish',grant:ret.searchParams.get('grant'),verifier}));
    expect(redeemed.status).toBe(200);
    const result=await redeemed.json();
    expect(result.user.email).toBe(email);
    expect(result.apiKey).toMatch(/^tf_/);
    expect(await accountIsEligible(result.user.id)).toBe(false);
  });
  it('sends a new browser Apple identity back to registration when the gate is on',async()=>{
    vi.stubEnv('AUTOPOST_AGE_GATE','true');
    const sub=randomUUID(),email=sub+'@example.invalid';
    vi.mocked(appleIdentity).mockResolvedValue({sub,email});
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    const challenge=createHash('sha256').update('56'.repeat(32)).digest('hex');
    expect((await android(post({step:'start',challenge,access:'stale'}))).status).toBe(403);
    const authUrl=new URL((await (await android(post({step:'start',challenge}))).json()).url);
    const cb=await appleBrowserCallback(new URLSearchParams({state:authUrl.searchParams.get('state')!,code:'local-web',id_token:'fixture-web-id'}));
    expect(new URL(cb.headers.get('location')!).searchParams.get('error')).toBe('apple_registration_required');
    expect(await db.user.count({where:{email}})).toBe(0);
  });
  it('links Apple to an existing account whose email is verified and signs in again without the email form',async()=>{
    vi.stubEnv('AUTOPOST_AGE_GATE','false');
    const sub=randomUUID(),email=sub+'@example.invalid';
    const owner=await db.user.create({data:{email,emailVerified:new Date()}});
    vi.mocked(appleIdentity).mockResolvedValue({sub,email});
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    for(let round=0;round<2;round++){
      const {nonce}=await (await native(post({step:'start'}))).json();
      const res=await native(post({step:'finish',nonce,identity:'example',code:'local'}));
      expect(res.status).toBe(200);
      expect((await res.json()).user.id).toBe(owner.id);
    }
    // Apple may leave the email out on later sign-ins; the link alone is enough then.
    vi.mocked(appleIdentity).mockResolvedValue({sub,email:undefined});
    const {nonce}=await (await native(post({step:'start'}))).json();
    const again=await native(post({step:'finish',nonce,identity:'example',code:'local'}));
    expect((await again.json()).user.id).toBe(owner.id);
    expect(await db.user.count({where:{email}})).toBe(1);
    expect(await db.account.count({where:{userId:owner.id,provider:'apple',providerAccountId:sub}})).toBe(1);
  });
  it('preserves an existing unverified email account when no Apple link exists',async()=>{
    const sub=randomUUID(),email=sub+'@example.invalid';
    await db.user.create({data:{email}});
    vi.mocked(appleIdentity).mockResolvedValue({sub,email});
    vi.mocked(exchangeAppleCode).mockResolvedValue({idToken:'fixture-id',refreshToken:'fixture-refresh'});
    const {nonce}=await (await native(post({step:'start',access:onlineReceipt()}))).json();
    expect((await native(post({step:'finish',nonce,identity:'example',code:'local'}))).status).toBe(409);
    expect(await db.account.count({where:{provider:'apple',providerAccountId:sub}})).toBe(0);
  });
});
