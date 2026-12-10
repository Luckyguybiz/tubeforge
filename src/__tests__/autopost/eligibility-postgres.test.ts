// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { POST } from '@/app/api/v1/autopost-access/route';
import { POST as verify } from '@/app/api/v1/mobile/auth/verify/route';
import { accountIsEligible, canUseLegacyCode, forgetAccountEligibility, legacyAgeLink, rememberAccountEligibility } from '@/lib/autopost/eligibility-server';
import { issueCode } from '@/lib/email-code';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';

// Without a database of its own the suite below is skipped, but its imports still load, and '@/lib/env'
// refuses to load without the production variables. Placeholders are set only for variables that are
// missing, so a run with the real environment is unchanged.
vi.hoisted(() => {
  const placeholders: Record<string, string> = {
    AUTH_SECRET: 'skipped-suite-placeholder',
    AUTH_GOOGLE_ID: 'skipped-suite-placeholder',
    AUTH_GOOGLE_SECRET: 'skipped-suite-placeholder',
    DATABASE_URL: 'postgresql://placeholder:placeholder@localhost:5432/placeholder',
    STRIPE_SECRET_KEY: 'sk_test_placeholder',
    STRIPE_WEBHOOK_SECRET: 'whsec_placeholder',
    STRIPE_PRICE_PRO: 'price_placeholder_pro',
    STRIPE_PRICE_STUDIO: 'price_placeholder_studio',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  };
  for (const [name, value] of Object.entries(placeholders)) process.env[name] ??= value;
});

const session = vi.hoisted(() => vi.fn());
vi.mock('@/server/auth', () => ({ auth: session }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('legacy signup bridge on PostgreSQL', () => {
  beforeAll(async()=>{
    const [identity]=await db.$queryRaw<{name:string;dir:string}[]>`SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({name:'autopost_dispatch_test',dir:process.env.AUTOPOST_DISPATCH_TEST_DIR});
    vi.stubEnv('AUTH_SECRET', 'local-age-receipt-fixture');
  });
  afterAll(async()=>{vi.unstubAllEnvs();await db.$disconnect()});
  const signIn = async (email: string) => verify(new Request('http://localhost/api/v1/mobile/auth/verify', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code: await issueCode(email) }) }));
  const studio = () => requireBrowserUser(new Request('https://tubeforge.co/api/v1/autopost-web/connect', {
    method: 'POST', headers: { origin: 'https://tubeforge.co' } }));
  it('creates a new account from an email code and lets it use the studio when the gate is off', async () => {
    vi.stubEnv('AUTOPOST_AGE_GATE', 'false');
    const email = randomUUID() + '@example.invalid';
    const response = await signIn(email);
    expect(response.status).toBe(200);
    const { user, apiKey } = await response.json();
    expect(apiKey).toMatch(/^tf_/);
    expect(await db.user.count({ where: { email } })).toBe(1);
    expect(await accountIsEligible(user.id)).toBe(false);
    session.mockResolvedValue({ user: { id: user.id } });
    expect(await studio()).toEqual({ userId: user.id });
  });
  it('keeps the age step for a new email account and the studio when the gate is on', async () => {
    vi.stubEnv('AUTOPOST_AGE_GATE', 'true');
    const email = randomUUID() + '@example.invalid';
    const response = await signIn(email);
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe('age_confirmation_required');
    expect(await db.user.count({ where: { email } })).toBe(0);
    const owner = await db.user.create({ data: { email } });
    session.mockResolvedValue({ user: { id: owner.id } });
    expect(await studio()).toHaveProperty('status', 403);
    await rememberAccountEligibility(owner.id);
    expect(await studio()).toEqual({ userId: owner.id });
    vi.stubEnv('AUTOPOST_AGE_GATE', 'false');
  });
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
