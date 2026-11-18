import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { presentPost } from '@/lib/autopost/present';
import { AUTOPOST_REF, AutopostError, cancelVideo, ownedJob, rescheduleVideo } from '@/lib/autopost/service';
import { studioSocialEnabled, socialPlatform } from '@/lib/autopost/social/config';

const timestamp = z.string().datetime({ offset: true });
const Change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('cancel'), expectedAt: timestamp.nullable() }).strict(),
  z.object({ action: z.literal('reschedule'), expectedAt: timestamp.nullable(), at: timestamp }).strict(),
]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, Change);
  if (!body.ok) return body.response;
  try {
    const { id } = await params;
    const job = await ownedJob(user.userId, id);
    const change = body.data;
    const expected = change.expectedAt === null ? null : Date.parse(change.expectedAt);
    if (job.consumerRef !== AUTOPOST_REF || job.status !== 'QUEUED' || (job.scheduledAt?.getTime() ?? null) !== expected) {
      throw new AutopostError(409, 'invalid_state', 'This job changed. Open it again to see its current schedule.');
    }
    if (change.action === 'cancel') return ok({ post: presentPost(await cancelVideo(job)) });
    const platform = job.targetPlatform.toLowerCase();
    if (socialPlatform(platform) && !studioSocialEnabled(platform, user.userId)) {
      return fail(403, 'platform_unavailable', 'Publishing to this network is unavailable for this account');
    }
    return ok({ post: presentPost(await rescheduleVideo(job, change.at)) });
  } catch (error) {
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message);
    throw error;
  }
}
