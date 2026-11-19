// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ageAnswer, ageStatus } from '@/lib/autopost/online-age';
import { POST } from '@/app/api/v1/autopost-access/route';
import { browserReceipt, canUseLegacyCode, isEligibleReceipt, legacyAgeLink } from '@/lib/autopost/eligibility-server';

const db=vi.hoisted(()=>({ user:{findUnique:vi.fn()}, verificationToken:{upsert:vi.fn(),findUnique:vi.fn(),deleteMany:vi.fn()} }));
vi.mock('@/server/db',()=>({db}));
beforeEach(()=>{vi.stubEnv('AUTH_SECRET','fixture-secret');vi.resetAllMocks()});
afterEach(()=>vi.unstubAllEnvs());
const request=(body:unknown, origin='https://tubeforge.co')=>new Request('https://tubeforge.co/api/v1/autopost-access',
  {method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});

describe('age declaration for online publishing',()=>{
  it.each([
    ['12','OTHER','blocked'],['13','','region'],['13','OTHER','allowed'],['13','ES','blocked'],['14','ES','allowed'],
    ['14','FR','blocked'],['15','FR','allowed'],['15','DE','blocked'],['16','DE','allowed'],['15','AU','blocked'],
    ['44','','allowed'],['1e2','OTHER','invalid'],['-1','','invalid'],['200','','invalid'],
  ])('applies the online boundary to %s, %s', (n,region,result)=>expect(ageStatus(ageAnswer(n,region))).toBe(result));

  it('sends no age or region in the receipt and rejects insufficient, missing or malformed declarations',async()=>{
    for(const answer of [{band:12},{band:15,region:'AU'},{band:14},{band:99},{}]){
      const res=await POST(request(answer));
      expect(res.status).toBeGreaterThanOrEqual(400);expect(res.headers.get('set-cookie')).toBeNull();
    }
    expect(db.verificationToken.upsert).not.toHaveBeenCalled();
    const res=await POST(request(ageAnswer('32','DE')));
    expect(res.status).toBe(200);
    const cookie=res.headers.get('set-cookie')!.split(';')[0];
    expect(browserReceipt(new Request('https://tubeforge.co',{headers:{cookie}}))).toBe(true);
    expect((await res.json())).toEqual({ok:true});
    const mobile=await POST(request({band:16,mobile:true}));
    const { token }=await mobile.json(); expect(isEligibleReceipt(token)).toBe(true);expect(isEligibleReceipt(token+'x')).toBe(false);
    expect(mobile.headers.get('set-cookie')).toBeNull();
    expect((await POST(request({band:16},'https://other.invalid'))).status).toBe(403);
  });
  it('links a legacy confirmation to the requesting address without putting the address in the URL',async()=>{
    const link=new URL(legacyAgeLink('case@example.invalid','fr')),ticket=link.searchParams.get('ticket');
    expect(link.href).not.toContain('example.invalid');
    expect((await POST(request({band:16,ticket:ticket+'x'}))).status).toBe(410);
    expect(db.verificationToken.upsert).not.toHaveBeenCalled();
    expect((await POST(request({band:12,ticket}))).status).toBe(403);
    expect((await POST(request({band:16,ticket}))).status).toBe(200);
    const key=db.verificationToken.upsert.mock.calls[0][0].where;
    db.verificationToken.findUnique.mockImplementation(async({where})=>JSON.stringify(where)===JSON.stringify(key)?{expires:new Date(Date.now()+3000)}:null);
    expect(await canUseLegacyCode('case@example.invalid')).toBe(true);
    expect(await canUseLegacyCode('another@example.invalid')).toBe(false);
    db.verificationToken.findUnique.mockResolvedValue({expires:new Date(Date.now()-1000)});
    expect(await canUseLegacyCode('case@example.invalid')).toBe(false);
  });
});
