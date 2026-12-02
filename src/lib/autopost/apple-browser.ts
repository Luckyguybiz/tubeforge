import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { appleCallback, appleClient } from './apple-identity';
import { AppleRegistrationRequired, resolveAppleUser } from './apple-account';
import { ageGateEnabled } from './eligibility-server';
import { generateApiKey } from '@/lib/api-keys';

export const appleStatePrefix = 'apsapple.';
const startSlot = 'autopost:apple:start:';
const finishSlot = 'autopost:apple:finish:';
const digest = (text: string) => createHash('sha256').update(text).digest('hex');

export async function startAppleBrowserLogin(challenge: string, allowSignup: boolean) {
  const client = appleClient('web');
  if (!client) throw new Error('Apple web login unavailable');
  const state = appleStatePrefix + randomBytes(32).toString('hex');
  await db.verificationToken.deleteMany({ where: { identifier: { startsWith: 'autopost:apple:' }, expires: { lt: new Date() } } });
  await db.verificationToken.create({ data: { identifier: startSlot + (allowSignup ? '' : 'returning:') + challenge, token: digest(state), expires: new Date(Date.now() + 10*60000) } });
  const url = new URL('https://appleid.apple.com/auth/authorize');
  url.search = new URLSearchParams({ client_id: client, redirect_uri: appleCallback, scope: 'email', response_mode: 'form_post',
    response_type: 'code id_token', nonce: digest('nonce:' + state), state }).toString();
  return url.href;
}

function backToApp(params: Record<string,string>) {
  const url = new URL('autopost://apple-login');
  url.search = new URLSearchParams(params).toString();
  const response = NextResponse.redirect(url, 303);
  response.headers.set('Cache-Control','no-store');
  response.headers.set('Referrer-Policy','no-referrer');
  return response;
}

export async function appleBrowserCallback(form: URLSearchParams) {
  const state = form.get('state') || '';
  if (!/^apsapple\.[a-f0-9]{64}$/.test(state)) return new NextResponse('Invalid Apple state', { status: 400 });
  const token = digest(state);
  const row = await db.verificationToken.findUnique({ where: { token } });
  if (!row?.identifier.startsWith(startSlot) || row.expires <= new Date()) return backToApp({ error:'restart' });
  const used = await db.verificationToken.deleteMany({ where: { token, identifier:row.identifier, expires:{ gt:new Date() } } });
  if (!used.count) return backToApp({ error:'restart' });
  if (form.get('error')) return backToApp({ error:form.get('error')==='user_cancelled_authorize'?'cancelled':'restart' });
  const code = form.get('code'), identity = form.get('id_token'), client = appleClient('web');
  if (!code || !identity || !client) return backToApp({ error:'restart' });
  try {
    const suffix = row.identifier.slice(startSlot.length);
    const returning = suffix.startsWith('returning:');
    // Without the age gate a new Apple identity always gets an account; a receipt from an older app is still remembered.
    const user = await resolveAppleUser(client,digest('nonce:'+state),identity,code,false,!returning || !ageGateEnabled(),!returning);
    if (!user) return backToApp({ error:'use_email_login' });
    const grant = randomBytes(32).toString('hex');
    const challenge = returning ? suffix.slice('returning:'.length) : suffix;
    await db.verificationToken.create({ data: { identifier:finishSlot+challenge+':'+user.id,token:digest(grant),expires:new Date(Date.now()+120000) } });
    return backToApp({ grant });
  } catch (err) {
    return backToApp({ error:err instanceof AppleRegistrationRequired ? 'apple_registration_required' : 'restart' });
  }
}

export async function redeemAppleBrowserLogin(grant: string, verifier: string, device: string) {
  const prefix = finishSlot + digest(verifier) + ':';
  const token = digest(grant);
  const row = await db.verificationToken.findUnique({ where: { token } });
  if (!row?.identifier.startsWith(prefix) || row.expires <= new Date()) return null;
  const used = await db.verificationToken.deleteMany({ where: { token,identifier:row.identifier,expires:{ gt:new Date() } } });
  if (used.count!==1) return null;
  const user = await db.user.findUnique({ where:{ id:row.identifier.slice(prefix.length) },select:{ id:true,email:true,name:true } });
  if (!user) return null;
  const key = await generateApiKey(user.id,'Auto Post Scheduler · '+device);
  return { user,apiKey:key.fullKey };
}
