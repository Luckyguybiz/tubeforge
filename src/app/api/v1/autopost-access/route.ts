import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ageStatus } from '@/lib/autopost/online-age';
import { AGE_COOKIE, APPLE_ENROLLMENT_COOKIE, APPLE_ENROLLMENT_PATH, AGE_TTL, acceptLegacyTicket, onlineReceipt, rememberAccountEligibility } from '@/lib/autopost/eligibility-server';
import { fail, readBody } from '@/lib/autopost/http';

const input = z.object({ band: z.number().int().min(0).max(16), region: z.string().max(8).optional(),
  ticket: z.string().max(180).optional(), mobile: z.boolean().optional() }).strict();

export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  const allowed = new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co').origin;
  if (origin && origin !== allowed && !(process.env.NODE_ENV !== 'production' && origin === new URL(req.url).origin))
    return fail(403, 'invalid_origin', 'Open the form on tubeforge.co');
  const data = await readBody(req,input);
  if (!data.ok) return data.response;
  const status = ageStatus(data.data);
  if (status !== 'allowed') return fail(status === 'blocked' ? 403 : 400, 'online_age_' + status, 'Online access could not be confirmed');
  if (data.data.ticket && !(await acceptLegacyTicket(data.data.ticket))) return fail(410,'expired','Request a new email');
  if (!data.data.mobile && !data.data.ticket && /(?:^|;\s*)(?:__Secure-)?authjs\.session-token(?:\.\d+)?=/.test(req.headers.get('cookie') || '')) {
    const { auth } = await import('@/server/auth');
    const session = await auth();
    if (session?.user?.id) await rememberAccountEligibility(session.user.id);
  }
  const token = onlineReceipt();
  const res = NextResponse.json(data.data.mobile ? { token } : { ok: true }, { headers: { 'Cache-Control':'no-store' } });
  if (!data.data.mobile) res.cookies.set(AGE_COOKIE,token,{ httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:AGE_TTL });
  if (!data.data.mobile && process.env.NODE_ENV === 'production') res.cookies.set(APPLE_ENROLLMENT_COOKIE,token,{
    httpOnly:true,secure:true,sameSite:'none',path:APPLE_ENROLLMENT_PATH,maxAge:600,
  });
  return res;
}
