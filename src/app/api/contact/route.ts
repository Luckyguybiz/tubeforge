import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit } from '@/lib/rate-limit';
import { db } from '@/server/db';
import { sendEmailWithReceipt } from '@/lib/email';
import { stripTags } from '@/lib/sanitize';
import { AUTOPOST_PRIVACY_EMAIL, AUTOPOST_SUPPORT_EMAIL } from '@/app/(legal)/autopost-copy';

const contactFields = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  product: z.literal('autopost').optional(),
  locale: z.enum(['en', 'ru', 'kk', 'es', 'pt-br', 'de', 'fr']).default('en'),
  email: z.string().trim().email('Invalid email address').max(320),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(5000),
  /** Honeypot field — must be empty. Bots tend to fill hidden fields. */
  website: z.string().max(0, 'Bot detected').optional().default(''),
});
const contactSchema = contactFields.refine((data) => data.product === 'autopost' || Boolean(data.name), { path: ['name'], message: 'Name is required' });
const deletionMail = {
  en: ['Account deletion request', 'Request received through the website. Verify that the requester controls the account email before deleting any data.'],
  ru: ['Запрос на удаление аккаунта', 'Запрос получен через сайт. Перед удалением данных проверьте, что отправитель владеет почтой аккаунта.'],
  de: ['Anfrage zur Kontolöschung', 'Die Anfrage kam über die Website. Prüfen Sie vor der Löschung, ob die Person Zugriff auf die E-Mail-Adresse des Kontos hat.'],
  fr: ['Demande de suppression de compte', 'Demande reçue via le site. Vérifiez que la personne a accès à l’adresse e-mail du compte avant de supprimer les données.'],
  es: ['Solicitud de eliminación de cuenta', 'Solicitud recibida a través del sitio web. Comprueba que la persona tiene acceso al correo de la cuenta antes de eliminar los datos.'],
  'pt-br': ['Solicitação de exclusão de conta', 'Solicitação recebida pelo site. Antes de excluir os dados, confirme se a pessoa tem acesso ao e-mail da conta.'],
  kk: ['Аккаунтты жою туралы өтініш', 'Өтініш сайт арқылы келді. Деректерді жоймас бұрын, өтініш берушінің аккаунттың электрондық поштасына қол жеткізе алатынын тексеріңіз.'],
} as const;
const deletionRequestSchema = contactFields.pick({ email: true, locale: true, website: true }).extend({
  product: z.literal('autopost'),
  topic: z.literal('delete-account'),
}).transform(data => ({
  ...data, name: undefined, subject: deletionMail[data.locale][0], message: deletionMail[data.locale][1],
}));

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

  const deletionRequest = typeof rawBody === 'object' && rawBody !== null && 'topic' in rawBody && rawBody.topic === 'delete-account';
  const parsed = (deletionRequest ? deletionRequestSchema : contactSchema).safeParse(rawBody);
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
  // Privacy requests belong in the monitored privacy mailbox. Do not leave a
  // second copy of the account email in the general contact table.
  if (!deletionRequest) {
    try {
      await db.contactSubmission.create({
        data: {
          name: cleanName,
          email: sender,
          subject: product === 'autopost' ? `Auto Post Scheduler · ${cleanSubject}` : cleanSubject,
          message: cleanMessage,
          ipAddress: ip,
          userAgent: req.headers.get('user-agent') || undefined,
        },
      });
      saved = true;
    } catch {
      console.error('[contact] Could not save submission');
    }
  }

  let sent = false;
  try {
    sent = await sendEmailWithReceipt({
      to: deletionRequest ? AUTOPOST_PRIVACY_EMAIL : AUTOPOST_SUPPORT_EMAIL,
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
