/**
 * GET    /api/v1/mobile/channels/:id
 * PATCH  /api/v1/mobile/channels/:id  { autopostEnabled?, pausedUntil?, rules? }
 * DELETE /api/v1/mobile/channels/:id  disconnects: Google access revoked,
 *        the channel and its schedule removed. Videos already on YouTube stay.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { clientIp, fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { listMobileChannels } from '@/lib/autopost/present';
import { AutopostError, updateSettings } from '@/lib/autopost/service';
import { disconnectChannel } from '@/lib/autopost/account';
import { rulesSchema } from '@/lib/autopost/rules-schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const Patch = z
  .object({
    autopostEnabled: z.boolean().optional(),
    pausedUntil: z.string().datetime({ offset: true }).nullable().optional(),
    rules: rulesSchema.partial().optional(),
  })
  .strict();

async function one(userId: string, id: string) {
  const found = (await listMobileChannels(userId)).find((c) => c.id === id);
  if (!found) throw new AutopostError(404, 'channel_not_found', 'Channel not found');
  return found;
}

function handle(e: unknown) {
  if (e instanceof AutopostError) return fail(e.status, e.code, e.message, e.extra);
  throw e;
}

export async function GET(req: Request, { params }: Ctx) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  try {
    return ok({ channel: await one(auth.userId, id) });
  } catch (e) {
    return handle(e);
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  const body = await readBody(req, Patch);
  if (!body.ok) return body.response;
  try {
    await updateSettings(auth.userId, id, body.data);
    return ok({ channel: await one(auth.userId, id) });
  } catch (e) {
    return handle(e);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const { id } = await params;
  try {
    const result = await disconnectChannel(
      { userId: auth.userId, apiKeyId: auth.apiKeyId, ip: clientIp(req), userAgent: req.headers.get('user-agent') },
      id,
    );
    return ok({ disconnected: true, ...result });
  } catch (e) {
    return handle(e);
  }
}
