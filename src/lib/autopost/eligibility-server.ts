import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '@/server/db';

export const APPLE_ENROLLMENT_COOKIE = 'tf-autopost-apple-enrollment';
export const APPLE_ENROLLMENT_PATH = '/api/auth/callback/apple';
export const AGE_COOKIE = 'tf-publishing-access';
export const AGE_TTL = 12 * 60 * 60;
const SLOT = 'autopost-online-age-v1';

/**
 * AUTOPOST_AGE_GATE=true brings back the age question before a new account (web, Apple and email code).
 * Off by default: the minimum age (13 and the regional minimum) is part of the Terms of Use, and a new
 * account is created at sign-in. A receipt sent by an older app is still checked and remembered;
 * /api/v1/autopost-access keeps working for those apps and for links in earlier emails.
 */
export const ageGateEnabled = () => process.env.AUTOPOST_AGE_GATE === 'true';

function signature(value: string) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('Authentication signing key is unavailable');
  return createHmac('sha256', secret).update(SLOT + ':' + value).digest('base64url');
}
function sign(kind: 'email' | 'online', subject: string, lifetime: number) {
  const body = [kind, subject, String(Math.floor(Date.now()/1000) + lifetime)].join('.');
  return body + '.' + signature(body);
}
function read(token: string | null | undefined, kind: 'email' | 'online') {
  if (!token || token.length > 180) return null;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== kind || !/^\d{10}$/.test(parts[2]) || Number(parts[2]) <= Date.now()/1000) return null;
  const expected = Buffer.from(signature(parts.slice(0,3).join('.')));
  const actual = Buffer.from(parts[3]);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? parts[1] : null;
}
export const onlineReceipt = () => sign('online', 'eligible', AGE_TTL);
export const isEligibleReceipt = (value?: string | null) => read(value,'online') === 'eligible';
export function browserReceipt(req: Request) {
  const cookie = req.headers.get('cookie')?.split(';').map(c=>c.trim()).find(c=>c.startsWith(AGE_COOKIE+'='));
  return isEligibleReceipt(cookie?.slice(AGE_COOKIE.length+1));
}
const emailId = (email: string) => signature('mail:' + email.trim().toLowerCase());
const markerKey = (hash: string) => ({ identifier: SLOT, token: SLOT+':'+hash });

export function legacyAgeLink(email: string, locale: string) {
  const url = new URL('/autopost/access', 'https://tubeforge.co');
  url.searchParams.set('ticket', sign('email', emailId(email), 15*60));
  url.searchParams.set('lang', locale);
  return url.href;
}
export async function acceptLegacyTicket(ticket: string) {
  const hash = read(ticket,'email');
  if (!hash || !/^[A-Za-z0-9_-]{43}$/.test(hash)) return false;
  const key = markerKey(hash);
  const expires = new Date(Number(ticket.split('.')[2])*1000);
  await db.verificationToken.deleteMany({ where: {identifier: SLOT, expires: {lt:new Date()}} });
  await db.verificationToken.upsert({ where: { identifier_token: key }, create: { ...key, expires }, update: { expires } });
  return true;
}
export async function canUseLegacyCode(email: string) {
  // Returning users are signing in to accounts created under the earlier eligibility terms.
  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return true;
  const row = await db.verificationToken.findUnique({ where: { identifier_token: markerKey(emailId(email)) }, select: { expires: true } });
  return !!row && row.expires.getTime() > Date.now();
}

// Keep only the declaration for this account, never the age entered in the UI.
const ACCOUNT_SLOT = 'autopost-publishing-eligibility-v1';
const accountMarker = (userId: string) => ACCOUNT_SLOT + ':' + signature('user:' + userId);
export async function accountIsEligible(userId: string) {
  const row = await db.verificationToken.findUnique({ where:{ token:accountMarker(userId) }, select:{ expires:true } });
  return Boolean(row && row.expires > new Date());
}
export async function rememberAccountEligibility(userId: string) {
  const token = accountMarker(userId);
  const expires = new Date(Date.now() + 365 * 24 * 3600 * 1000);
  await db.verificationToken.upsert({where:{token},create:{identifier:ACCOUNT_SLOT,token,expires},update:{expires}});
}
export async function forgetAccountEligibility(userId: string) {
  await db.verificationToken.deleteMany({ where: { identifier:ACCOUNT_SLOT, token:accountMarker(userId) } });
}
