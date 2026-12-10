import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { clientIp } from '@/lib/autopost/http';
import { createLogger } from '@/lib/logger';
import { parseThreadsSignedRequest } from './threads-meta-callbacks';
import { channelId } from './config';

const log = createLogger('instagram-meta-callbacks');

/**
 * Meta calls these when a person removes the app from Instagram (deauthorize) or asks for their data to be deleted.
 * Both arrive as a form field `signed_request`, signed with the Instagram app secret (same format as Threads).
 * https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
 *
 * The Instagram app is shared with Lucky Team (luckyteam.space), and Meta keeps one URL per app: every request is also
 * passed on unchanged to Lucky Team's own endpoints, so its handling stays as it was before these URLs moved here.
 */
const LUCKY_TEAM = {
  deauthorize: 'https://luckyteam.space/api/instagram/deauthorize',
  deletion: 'https://luckyteam.space/api/instagram/data-deletion',
} as const;

async function forward(kind: keyof typeof LUCKY_TEAM, body: string, contentType: string) {
  try {
    const res = await fetch(LUCKY_TEAM[kind], {
      method: 'POST', body, headers: { 'content-type': contentType || 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(5000), redirect: 'manual',
    });
    if (!res.ok) log.warn('Lucky Team forward failed', { kind, status: res.status });
  } catch (error) {
    log.warn('Lucky Team forward failed', { kind, reason: error instanceof Error ? error.name : 'unknown' });
  }
}

async function read(req: Request) {
  const contentType = req.headers.get('content-type') ?? '';
  const body = await req.text().catch(() => '');
  const signed = new URLSearchParams(body).get('signed_request') ?? '';
  const parsed = parseThreadsSignedRequest(signed, process.env.AUTOPOST_INSTAGRAM_APP_SECRET ?? '');
  return { body, contentType, parsed };
}

const invalid = () => NextResponse.json({ error: 'invalid_signed_request' }, { status: 400 });

function audit(req: Request, action: string, target: string, userId: string | null, metadata?: Record<string, string | number>) {
  return { userId, action, target, metadata, ipAddress: clientIp(req), userAgent: req.headers.get('user-agent')?.slice(0, 200) ?? null };
}

function target(instagramUserId: string) {
  try { return channelId('instagram', instagramUserId); } catch { return null; }
}

/** The person removed the app in Instagram: the token is already dead. The channel is marked as needing a reconnect. */
export async function instagramDeauthorize(req: Request) {
  const { body, contentType, parsed } = await read(req);
  await forward('deauthorize', body, contentType);
  if (!parsed) return invalid();
  const id = target(parsed.userId);
  if (!id) return invalid();
  const grants = await db.account.findMany({ where: { provider: 'autopost_instagram', providerAccountId: id }, select: { userId: true } });
  if (grants.length) {
    await db.autopostChannel.updateMany({ where: { channelId: id, connectionLostAt: null }, data: { connectionLostAt: new Date() } });
  }
  const owners = grants.length ? grants.map(g => g.userId) : [null];
  await db.auditLog.createMany({ data: owners.map(owner => audit(req, 'autopost.instagram.deauthorized', id, owner)) });
  return NextResponse.json({ received: true });
}

/**
 * The person asked Meta to delete their data: the stored Instagram token and what Instagram told us about the account
 * (name, picture, follower count) are deleted. The channel stays, marked as needing a new sign-in, with the person's own
 * schedule and videos, until they remove it.
 */
export async function instagramDataDeletion(req: Request) {
  const { body, contentType, parsed } = await read(req);
  await forward('deletion', body, contentType);
  if (!parsed) return invalid();
  const id = target(parsed.userId);
  if (!id) return invalid();
  const code = randomBytes(8).toString('hex');
  await db.$transaction(async tx => {
    const grants = await tx.account.findMany({ where: { provider: 'autopost_instagram', providerAccountId: id }, select: { id: true, userId: true } });
    if (grants.length) await tx.account.deleteMany({ where: { id: { in: grants.map(g => g.id) } } });
    const cleaned = await tx.channel.updateMany({ where: { id, platform: 'INSTAGRAM' }, data: { title: 'Instagram account', thumbnail: null, subscribers: 0 } });
    if (cleaned.count) await tx.autopostChannel.updateMany({ where: { channelId: id, connectionLostAt: null }, data: { connectionLostAt: new Date() } });
    const owners = grants.length ? grants.map(g => g.userId) : [null];
    await tx.auditLog.createMany({ data: owners.map(owner => audit(req, 'autopost.instagram.data_deletion', id, owner, { confirmation: code, removed: grants.length, channels: cleaned.count })) });
  });
  return NextResponse.json({ url: 'https://tubeforge.co/delete-account?confirmation=' + code, confirmation_code: code });
}

/** Meta sometimes checks that the URL answers before it saves it. */
export function instagramCallbackPing() {
  return new NextResponse('Instagram callback endpoint. POST with signed_request.', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
