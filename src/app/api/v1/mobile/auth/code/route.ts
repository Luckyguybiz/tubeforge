import { db } from '@/server/db';
/**
 * POST /api/v1/mobile/auth/code  { email, locale? }
 *
 * Step one of the phone sign-in: a 6-digit code goes to the email. Same code
 * store and limits as the web login (src/app/api/auth/email/send). Always
 * answers { ok: true } for a well-formed email so the endpoint does not tell
 * whether an account exists.
 */
import { z } from 'zod';
import { CODE_TTL_MS, issueCode, normalizeEmail } from '@/lib/email-code';
import { sendEmailWithReceipt } from '@/lib/email';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { clientIp, fail, ok, readBody } from '@/lib/autopost/http';
import { isReviewEmail } from '@/lib/autopost/review';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { ageGateEnabled, isEligibleReceipt, legacyAgeLink } from '@/lib/autopost/eligibility-server';
import labels from '@/lib/autopost/online-age-copy.json';

const log = createLogger('mobile-auth-code');

const Body = z.object({
  access: z.string().max(180).optional(),
  email: z.string().trim().email('Enter a valid email').max(254),
  locale: z.enum(['ru', 'en', 'es', 'de', 'fr', 'pt-br', 'pt-BR']).optional(),
});

export async function POST(req: Request) {
  const body = await readBody(req, Body);
  if (!body.ok) return fail(400, 'invalid_email', 'Enter a valid email');
  const email = normalizeEmail(body.data.email);
  const locale = body.data.locale?.toLowerCase() ?? 'en';
  const ttlMinutes = Math.floor(CODE_TTL_MS / 60_000);

  const gate = ageGateEnabled();
  if (gate && body.data.access !== undefined && !isEligibleReceipt(body.data.access)) return fail(403,'age_confirmation_required','Confirm online access in the app');
  if (isReviewEmail(email)) return ok({ ok: true, ttlMinutes });

  const perEmail = await rateLimit({ identifier: `auth:email:send:email:${email}`, limit: 3, window: 15 * 60 });
  if (!perEmail.success) return fail(429, 'rate_limited', 'Too many codes for this email', { retryAt: perEmail.reset });
  const perIp = await rateLimit({ identifier: `auth:email:send:ip:${clientIp(req)}`, limit: 10, window: 60 * 60 });
  if (!perIp.success) return fail(429, 'rate_limited', 'Too many codes from this network', { retryAt: perIp.reset });

  try {
    const code = await issueCode(email);
    const copy = labels[locale === 'pt-br' ? 'pt-BR' : locale as keyof typeof labels] ?? labels.en;
    // Without the age gate the email carries only the code: no link to the age question.
    const needsLegacyLink = gate && !body.data.access && !(await db.user.findUnique({ where:{email}, select:{id:true} }));
    const legacy: Record<string,string> = !needsLegacyLink ? {} : { confirmationUrl: legacyAgeLink(email,locale), confirmationLabel: copy.confirmLink };
    const accepted = await sendEmailWithReceipt({ to: email, template: 'autopost-sign-in-code', data: { code, locale, ttlMinutes, ...legacy } });
    if (!accepted) return fail(503, 'email_unavailable', 'The sign-in email could not be sent. Try again later.');
    log.info('Mobile code issued');
  } catch (err) {
    log.error('issueCode failed', { error: err instanceof Error ? err.message : String(err) });
    return fail(500, 'server_error', 'Could not send the code');
  }
  return ok({ ok: true, ttlMinutes });
}
