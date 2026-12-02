import { z } from 'zod';
import { clientIp, fail, ok, readBody } from '@/lib/autopost/http';
import { ageGateEnabled, isEligibleReceipt } from '@/lib/autopost/eligibility-server';
import { startAppleBrowserLogin, redeemAppleBrowserLogin } from '@/lib/autopost/apple-browser';
import { rateLimit } from '@/lib/rate-limit';

export const runtime='nodejs';
const hex=z.string().regex(/^[0-9a-f]{64}$/);
const schema=z.discriminatedUnion('step',[
  z.object({step:z.literal('start'),access:z.string().max(180).optional(),challenge:hex}),
  z.object({step:z.literal('finish'),grant:hex,verifier:hex,device:z.string().max(60).default('Android')}),
]);
export async function POST(req:Request) {
  const input=await readBody(req,schema);
  if (!input.ok) return input.response;
  const body=input.data;
  const limit=await rateLimit({identifier:'apple-browser:'+body.step+':'+clientIp(req),limit:20,window:600});
  if(!limit.success)return fail(429,'rate_limited','Try again later');
  if(body.step==='start'){
    // Without the age gate a missing or stale receipt only means nothing is remembered; a new account is still created.
    const declared=body.access !== undefined && isEligibleReceipt(body.access);
    if(body.access !== undefined && !declared && ageGateEnabled())return fail(403,'age_confirmation_required','Confirm online access');
    return ok({url:await startAppleBrowserLogin(body.challenge,declared)});
  }
  const result=await redeemAppleBrowserLogin(body.grant,body.verifier,body.device);
  if(!result)return fail(401,'apple_restart','Start Apple sign-in again');
  const response=ok(result);response.headers.set('Cache-Control','no-store');return response;
}
