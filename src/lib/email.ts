/**
 * Email sending utility using Resend.
 *
 * Email sending is completely non-blocking: if RESEND_API_KEY is not set,
 * calls are silently skipped. Errors are logged but never thrown to callers.
 *
 * Setup instructions:
 *  1. Sign up at https://resend.com and verify your domain (tubeforge.co)
 *  2. Create an API key at https://resend.com/api-keys
 *  3. Set RESEND_API_KEY in your .env file
 *  4. Ensure DNS records (SPF, DKIM) are configured per Resend's instructions
 */
import type { EmailTemplate } from '@/lib/email-templates';

// Log once at startup if RESEND_API_KEY is not configured
if (!process.env.RESEND_API_KEY) {
  console.warn('[EMAIL] RESEND_API_KEY not set — emails will be skipped. Set it in .env to enable transactional emails.');
}

/** Lazy-loaded Resend client — avoids throwing at import time if key is missing */
let _resend: import('resend').Resend | null = null;
function getResend() {
  if (!_resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Resend } = require('resend') as typeof import('resend');
    _resend = new Resend(key);
  }
  return _resend;
}

export function withDisplayName(configuredFrom: string, displayName: string) {
  // Keep the verified sending mailbox, including an explicitly configured provider fallback.
  const address = /^(?:[^<>\r\n]*<([^<>@\s]+@[^<>@\s]+)>|([^<>@\s]+@[^<>@\s]+))$/.exec(configuredFrom.trim());
  return address ? displayName + ' <' + (address[1] ?? address[2]) + '>' : configuredFrom;
}

interface SendEmailOpts {
  to: string;
  template: EmailTemplate;
  data: Record<string, string | number>;
  replyTo?: string;
}

/**
 * Send a transactional email using a pre-defined template.
 *
 * This function NEVER throws. If RESEND_API_KEY is missing, the call is
 * silently skipped. Any Resend API errors are logged to the console.
 */
export async function sendEmail(options: SendEmailOpts): Promise<void> {
  await sendEmailWithReceipt(options);
}

/** True only when the provider accepts the message and returns its ID. */
export async function sendEmailWithReceipt({ to, template, data, replyTo }: SendEmailOpts): Promise<boolean> {
  const resend = getResend();
  if (!resend) {
    console.warn('[email] RESEND_API_KEY not set, skipping email');
    return false;
  }

  const { getTemplate } = await import('@/lib/email-templates');
  const { subject, html, text, senderName } = getTemplate(template, data);

  // EMAIL_FROM lets us flip to Resend's onboarding sender during initial
  // setup before our domain's SPF/DKIM/DMARC are verified, then back to
  // noreply@tubeforge.co once DNS propagates. Hardcoded fallback keeps the
  // happy path env-free.
  const configuredFrom = process.env.EMAIL_FROM || 'TubeForge <noreply@tubeforge.co>';
  const from = senderName ? withDisplayName(configuredFrom, senderName) : configuredFrom;

  try {
    // Resend SDK v3+ returns { data, error } instead of throwing on API
    // rejections (4xx). We have to inspect the result explicitly — without
    // this, things like "domain not verified" or "invalid recipient" are
    // silently swallowed and the user wonders why no email arrived.
    const result = await resend.emails.send({
      from,
      to,
      subject,
      html,
      ...(replyTo ? { replyTo } : {}),
      ...(text !== undefined ? { text } : {}),
    });
    if (result.error) {
      console.error('[email] Resend rejected send:', {
        from,
        to,
        template,
        error: result.error,
      });
    }
    return !result.error && Boolean(result.data?.id);
  } catch (err) {
    console.error('[email] Failed to send:', err);
    return false;
  }
}
