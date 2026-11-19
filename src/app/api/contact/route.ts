import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { db } from '@/server/db';
import { sendEmailWithReceipt } from '@/lib/email';
import { stripTags } from '@/lib/sanitize';

const SUPPORT_EMAIL = 'support@tubeforge.co';

const contactSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  product: z.literal('autopost').optional(),
  locale: z.enum(['en', 'ru', 'kk', 'es', 'pt-br', 'de', 'fr']).default('en'),
  email: z.string().trim().email('Invalid email address').max(320),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(5000),
  /** Honeypot field — must be empty. Bots tend to fill hidden fields. */
  website: z.string().max(0, 'Bot detected').optional().default(''),
}).refine((data) => data.product === 'autopost' || Boolean(data.name), { path: ['name'], message: 'Name is required' });

export async function POST(req: NextRequest) {
  // --- IP extraction ---
  const ip =
    req.headers.get('x-real-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';

  // --- Rate limit: 3 submissions per hour per IP ---
  const { success, reset } = await rateLimit({
    identifier: `contact:${ip}`,
    limit: 3,
    window: 3600, // 1 hour
  });
  if (!success) {
    return NextResponse.json(
      { error: 'Too many submissions. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((reset - Date.now()) / 1000)) } },
    );
  }

  // --- Parse body ---
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const parsed = contactSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const { name, email, subject, message, product, locale } = parsed.data;
  const sender = email.toLowerCase();
  const cleanName = stripTags(name ?? sender).trim();
  const cleanSubject = stripTags(subject).replace(/[\r\n]+/g, ' ').trim();
  const cleanMessage = stripTags(message).trim();
  if (!cleanName || !cleanSubject || cleanMessage.length < 10) {
    return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
  }

  let saved = false;
  try {
    await db.contactSubmission.create({
      data: {
        name: cleanName,
        email: sender,
        subject: product === 'autopost' ? `TubeForge · ${cleanSubject}` : cleanSubject,
        message: cleanMessage,
        ipAddress: ip,
        userAgent: req.headers.get('user-agent') || undefined,
      },
    });
    saved = true;
  } catch {
    console.error('[contact] Could not save submission');
  }

  let sent = false;
  try {
    sent = await sendEmailWithReceipt({
      to: SUPPORT_EMAIL,
      replyTo: sender,
      template: product === 'autopost' ? 'autopost-support' : 'contact-form',
      data: {
        name: cleanName,
        email: sender,
        locale,
        subject: cleanSubject,
        message: cleanMessage,
        ip,
        submittedAt: new Date().toISOString(),
      },
    });
  } catch {
    console.error('[contact] Could not notify support');
  }

  if (!saved && !sent) {
    return NextResponse.json({ error: 'Could not accept the message' }, { status: 503 });
  }
  return NextResponse.json({ success: true });
}
