import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { generateApiKey } from '@/lib/api-keys';
import { rateLimit } from '@/lib/rate-limit';
import { AppleRegistrationRequired, resolveAppleUser } from '@/lib/autopost/apple-account';
import { appleClient } from '@/lib/autopost/apple-identity';
import { ageGateEnabled, isEligibleReceipt } from '@/lib/autopost/eligibility-server';
import { clientIp, fail, ok, readBody } from '@/lib/autopost/http';
import { withRuRequest } from '@/lib/ru-data/context';
import { russiaPreflight, ruUnavailableResponse } from '@/lib/ru-data/gate';
import { isRuDataUnavailable } from '@/lib/ru-data/store';

export const runtime = 'nodejs';
const slot = 'autopost:apple:native';
const bodySchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('start'), access: z.string().max(180).optional() }),
  z.object({ step: z.literal('finish'), nonce: z.string().regex(/^[a-f0-9]{64}$/), code: z.string().min(1).max(4096),
    identity: z.string().min(1).max(16384), device: z.string().trim().max(60).optional() }),
]);
const digest = (nonce: string) => createHash('sha256').update(nonce).digest('hex');

export async function POST(req: Request) {
  return withRuRequest(req, () => signInWithApple(req));
}

async function signInWithApple(req: Request) {
  const client = appleClient('ios');
  if (!client) return fail(503, 'unavailable', 'Apple sign-in is unavailable');
  const parsed = await readBody(req, bodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const limit = await rateLimit({ identifier: 'mobile:apple:' + body.step + ':' + clientIp(req), limit: 20, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  if (body.step === 'start') {
    // Without the age gate a missing or stale receipt only means nothing is remembered; a new account is still created.
    const declared = body.access !== undefined && isEligibleReceipt(body.access);
    if (body.access !== undefined && !declared && ageGateEnabled()) return fail(403, 'age_confirmation_required', 'Confirm online access first');
    const nonce = randomBytes(32).toString('hex');
    await db.verificationToken.deleteMany({ where: { identifier: { in: [slot, slot+':returning'] }, expires: { lt: new Date() } } });
    await db.verificationToken.create({ data: { identifier: declared ? slot : slot+':returning', token: digest(nonce), expires: new Date(Date.now()+5*60000) } });
    return ok({ nonce });
  }
  if (!(await russiaPreflight(req))) return ruUnavailableResponse(req);
  const token = digest(body.nonce);
  const challenge = await db.verificationToken.findUnique({ where: { token } });
  if (!challenge || ![slot,slot+':returning'].includes(challenge.identifier)) return fail(400, 'apple_restart', 'Start Apple sign-in again');
  const consumed = await db.verificationToken.deleteMany({ where: { identifier: challenge.identifier, token, expires: { gt: new Date() } } });
  if (consumed.count !== 1) return fail(400, 'apple_restart', 'Start Apple sign-in again');
  let user;
  try {
    const declared = challenge.identifier === slot;
    user = await resolveAppleUser(client, body.nonce, body.identity, body.code, true, declared || !ageGateEnabled(), declared);
  } catch (err) {
    if (isRuDataUnavailable(err)) return ruUnavailableResponse(req);
    if (err instanceof AppleRegistrationRequired) return fail(403, 'apple_registration_required', 'Confirm online access to create an account');
    return fail(401, 'apple_auth_failed', 'Apple sign-in could not be completed');
  }
  if (!user) return fail(409, 'use_email_login', 'Sign in with your email to access your existing account');
  const key = await generateApiKey(user.id, 'Auto Post Scheduler · ' + (body.device || 'iOS'));
  const result = ok({ apiKey: key.fullKey, user });
  result.headers.set('Cache-Control','no-store');
  return result;
}
