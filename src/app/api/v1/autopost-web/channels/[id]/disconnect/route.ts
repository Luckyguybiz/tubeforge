import { NextResponse } from 'next/server';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { clientIp, fail, ok } from '@/lib/autopost/http';
import { disconnectChannel } from '@/lib/autopost/account';
import { AutopostError } from '@/lib/autopost/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Same disconnection as the mobile app: access revoked where the network allows it, the channel and its queue removed, audited. */
export async function POST(req: Request, ctx: Ctx) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const { id } = await ctx.params;
  try {
    const result = await disconnectChannel({ userId: user.userId, apiKeyId: 'studio', ip: clientIp(req), userAgent: req.headers.get('user-agent') }, id);
    return ok({ disconnected: true, ...result });
  } catch (error) {
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message, error.extra);
    throw error;
  }
}
