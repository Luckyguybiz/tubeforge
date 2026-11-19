import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { rulesSchema } from '@/lib/autopost/rules-schema';
import { AutopostError, activePauseUntil, ensureSettings, ownedChannel, rulesOf, updateSettings } from '@/lib/autopost/service';
import { socialPlatform, studioSocialEnabled } from '@/lib/autopost/social/config';

const instant = z.string().datetime().transform(value => new Date(value).toISOString()).nullable();
const pause = z.object({ until: instant, expected: instant }).strict();
const edit = z.union([
  z.object({ rules: rulesSchema.strict(), expected: rulesSchema.strict(), pause: pause.optional() }).strict(),
  z.object({ pause }).strict(),
]);
function readback(settings: Awaited<ReturnType<typeof ensureSettings>>) {
  return ok({ rules: rulesOf(settings), pausedUntil: activePauseUntil(settings.pausedUntil) });
}
type Ctx = { params: Promise<{ id: string }> };

async function handle(req: Request, ctx: Ctx) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const { id } = await ctx.params;
  try {
    const channel = await ownedChannel(user.userId, id);
    const network = channel.platform.toLowerCase();
    if (socialPlatform(network) && !studioSocialEnabled(network, user.userId)) {
      return fail(403, 'platform_unavailable', 'This network is not available in this workspace');
    }
    if (req.method === 'GET') return readback(await ensureSettings(id));
    const body = await readBody(req, edit);
    if (!body.ok) return body.response;
    const changes = body.data;
    const pauseEdit = changes.pause ? { pausedUntil: changes.pause.until, expectedPausedUntil: changes.pause.expected } : {};
    const settings = await updateSettings(user.userId, id,
      'rules' in changes ? { ...pauseEdit, rules: changes.rules } : pauseEdit, 'expected' in changes ? changes.expected : undefined);
    return readback(settings);
  } catch (error) {
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message);
    throw error;
  }
}

export { handle as GET, handle as PATCH };
