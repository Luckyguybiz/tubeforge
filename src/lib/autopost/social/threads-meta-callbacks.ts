import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { clientIp } from '@/lib/autopost/http';

/**
 * Meta calls these when a person removes Auto Post Scheduler from Threads (uninstall) or asks for their data to be
 * deleted (delete). Both arrive as a form field `signed_request`, signed with the Threads app secret.
 * https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
 */
const payload = z.object({ algorithm: z.string(), user_id: z.coerce.string().regex(/^\d{1,90}$/) }).passthrough();

function base64url(value: string) {
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

export function parseThreadsSignedRequest(signed: string, secret: string) {
  if (!signed || !secret) return null;
  const [sig, body, extra] = signed.split('.');
  if (!sig || !body || extra !== undefined) return null;
  const expected = createHmac('sha256', secret).update(body).digest();
  const actual = base64url(sig);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  let data: unknown;
  try { data = JSON.parse(base64url(body).toString('utf8')); } catch { return null; }
  const parsed = payload.safeParse(data);
  if (!parsed.success || parsed.data.algorithm.toUpperCase() !== 'HMAC-SHA256') return null;
  return { userId: parsed.data.user_id };
}

async function signedUser(req: Request) {
  const secret = process.env.AUTOPOST_THREADS_CLIENT_SECRET ?? '';
  let signed = '';
  try {
    const form = await req.formData();
    signed = String(form.get('signed_request') ?? '');
  } catch {
    return null;
  }
  return parseThreadsSignedRequest(signed, secret);
}

const invalid = () => NextResponse.json({ error: 'invalid_signed_request' }, { status: 400 });

function audit(req: Request, action: string, target: string, userId: string | null, metadata?: Record<string, string | number>) {
  return { userId, action, target, metadata, ipAddress: clientIp(req), userAgent: req.headers.get('user-agent')?.slice(0, 200) ?? null };
}

/** The person removed the app in Threads: the token is already dead, we only record it. Publishing reports the revoked grant. */
export async function threadsUninstall(req: Request) {
  const signed = await signedUser(req);
  if (!signed) return invalid();
  const target = 'threads:' + signed.userId;
  const grants = await db.account.findMany({ where: { provider: 'autopost_threads', providerAccountId: target }, select: { userId: true } });
  const owners = grants.length ? grants.map(g => g.userId) : [null];
  await db.auditLog.createMany({ data: owners.map(owner => audit(req, 'autopost.threads.deauthorized', target, owner)) });
  return NextResponse.json({ received: true });
}

/**
 * The person asked Meta to delete their data: remove the stored Threads grant and what Threads told us about the profile
 * (name, picture), and answer with a code they can quote to support. The channel stays, marked as needing a new sign-in,
 * with the person's own schedule and videos, until they remove it.
 */
export async function threadsDataDeletion(req: Request) {
  const signed = await signedUser(req);
  if (!signed) return invalid();
  const target = 'threads:' + signed.userId;
  const code = randomBytes(8).toString('hex');
  await db.$transaction(async tx => {
    const grants = await tx.account.findMany({ where: { provider: 'autopost_threads', providerAccountId: target }, select: { id: true, userId: true } });
    if (grants.length) await tx.account.deleteMany({ where: { id: { in: grants.map(g => g.id) } } });
    const cleaned = await tx.channel.updateMany({ where: { id: target, platform: 'THREADS' }, data: { title: 'Threads account', thumbnail: null, subscribers: 0 } });
    if (cleaned.count) await tx.autopostChannel.updateMany({ where: { channelId: target, connectionLostAt: null }, data: { connectionLostAt: new Date() } });
    const owners = grants.length ? grants.map(g => g.userId) : [null];
    await tx.auditLog.createMany({ data: owners.map(owner => audit(req, 'autopost.threads.data_deletion', target, owner, { confirmation: code, removed: grants.length, channels: cleaned.count })) });
  });
  return NextResponse.json({ url: 'https://tubeforge.co/delete-account?confirmation=' + code, confirmation_code: code });
}
