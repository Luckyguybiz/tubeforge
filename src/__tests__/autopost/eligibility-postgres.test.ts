// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { POST } from '@/app/api/v1/autopost-access/route';
import { accountIsEligible, canUseLegacyCode, forgetAccountEligibility, legacyAgeLink, rememberAccountEligibility } from '@/lib/autopost/eligibility-server';

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('legacy signup bridge on PostgreSQL', () => {
  beforeAll(async()=>{
    const [identity]=await db.$queryRaw<{name:string;dir:string}[]>`SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({name:'autopost_dispatch_test',dir:process.env.AUTOPOST_DISPATCH_TEST_DIR});
    vi.stubEnv('AUTH_SECRET', 'local-age-receipt-fixture');
  });
  afterAll(async()=>{vi.unstubAllEnvs();await db.$disconnect()});
  it('remembers a publishing declaration for the correct account and clears it on removal',async()=>{
    const owner=randomUUID(), other=randomUUID();
    expect(await accountIsEligible(owner)).toBe(false);
    await rememberAccountEligibility(owner);
    expect(await accountIsEligible(owner)).toBe(true);
    expect(await accountIsEligible(other)).toBe(false);
    await forgetAccountEligibility(owner);
    expect(await accountIsEligible(owner)).toBe(false);
  });
  it('stores an expiring email-bound confirmation only after an eligible declaration',async()=>{
    const email=randomUUID()+'@example.invalid';
    const ticket=new URL(legacyAgeLink(email,'en')).searchParams.get('ticket');
    const send=(band:number,region?:string)=>POST(new Request('http://localhost/api/v1/autopost-access',{
      method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},body:JSON.stringify({band,region,ticket})}));
    const before=await db.verificationToken.count(), users=await db.user.count();
    expect((await send(12)).status).toBe(403);
    expect(await db.verificationToken.count()).toBe(before);
    expect(await canUseLegacyCode(email)).toBe(false);
    expect((await send(15,'FR')).status).toBe(200);
    expect((await send(15,'FR')).status).toBe(200);
    expect(await canUseLegacyCode(email)).toBe(true);
    expect(await canUseLegacyCode('another-'+email)).toBe(false);
    expect(await db.verificationToken.count()).toBe(before+1);
    expect(await db.user.count()).toBe(users);
    const stored=await db.verificationToken.findMany({where:{identifier:'autopost-online-age-v1'}});
    expect(stored).toHaveLength(1);expect(JSON.stringify(stored)).not.toContain(email);
    expect(stored[0].expires.getTime()).toBeGreaterThan(Date.now());
  });
});
