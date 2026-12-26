/**
 * POST /api/push — Subscribe to push notifications.
 * DELETE /api/push — Unsubscribe.
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/server/auth';
import { db } from '@/server/db';
import { isSafeExternalHttpsUrl } from '@/lib/ssrf';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { endpoint, keys } = body;
  if (
    typeof endpoint !== 'string' ||
    typeof keys?.p256dh !== 'string' ||
    typeof keys?.auth !== 'string' ||
    !endpoint ||
    !keys.p256dh ||
    !keys.auth ||
    keys.p256dh.length > 512 ||
    keys.auth.length > 512
  ) {
    return NextResponse.json({ error: 'Missing endpoint or keys' }, { status: 400 });
  }

  // SSRF protection: Web Push endpoints must be public https:// URLs.
  const safeEndpoint = isSafeExternalHttpsUrl(endpoint);
  if (!safeEndpoint) {
    return NextResponse.json({ error: 'Invalid push endpoint URL' }, { status: 400 });
  }

  // Upsert: if endpoint already exists, update it
  await db.pushSubscription.upsert({
    where: { endpoint: safeEndpoint },
    create: {
      userId: session.user.id,
      endpoint: safeEndpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
    update: {
      userId: session.user.id,
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { endpoint?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!body.endpoint) {
    return NextResponse.json({ error: 'Missing endpoint' }, { status: 400 });
  }

  await db.pushSubscription.deleteMany({
    where: { userId: session.user.id, endpoint: body.endpoint },
  });

  return NextResponse.json({ ok: true });
}
