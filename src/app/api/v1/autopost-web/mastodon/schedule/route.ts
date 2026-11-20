import { randomUUID } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { findVideo, isFileId, localPathFromUrl, mediaUrl } from '@/lib/autopost/media';
import { mastodonStudioConfig } from '@/lib/autopost/social/config';
import { MastodonClient } from '@/lib/autopost/social/mastodon';
import { openToken, sealToken } from '@/lib/autopost/social/security';

const accountId = z.string().regex(/^mastodon\.social:\d{1,90}$/);
const settings = z.object({
  caption: z.string().max(500), visibility: z.enum(['private', 'unlisted', 'public']),
  when: z.string().datetime({ offset: true }),
});
const ticket = settings.extend({ mediaId: z.string().regex(/^\d+$/), key: z.string().uuid(), expires: z.number() });
const input = z.discriminatedUnion('step', [
  z.object({ step: z.literal('cancel'), accountId, cancelTicket: z.string().min(1).max(8192), confirm: z.literal(true) }).strict(),
  settings.extend({ step: z.literal('prepare'), accountId, fileId: z.string().refine(isFileId), description: z.string().max(1500) }).strict(),
  z.object({ step: z.literal('schedule'), accountId, ticket: z.string().max(8192), confirm: z.literal(true) }).strict(),
]);

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const config = mastodonStudioConfig(user.userId);
  if (!config) return fail(403, 'unavailable', 'Mastodon is not enabled for this account');
  const parsed = await readBody(req, input);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const account = await db.account.findFirst({ where: { userId: user.userId, provider: 'autopost_mastodon', providerAccountId: body.accountId },
    select: { access_token: true, session_state: true, expires_at: true } });
  if (!account?.access_token || account.session_state !== config.clientId || (account.expires_at && account.expires_at <= Date.now()/1000)) {
    return fail(409, 'channel_lost', 'Reconnect this Mastodon account');
  }
  const context = user.userId + ':mastodon:' + body.accountId;
  try {
    const client = new MastodonClient(openToken(account.access_token, context + ':access'));
    if (body.step === 'cancel') {
      let scheduledId: string;
      try { scheduledId = z.string().regex(/^\d+$/).parse(openToken(body.cancelTicket, context + ':cancel')); }
      catch { return fail(400, 'invalid_ticket', 'Invalid cancellation receipt'); }
      try { await client.cancelScheduled(scheduledId); }
      catch { return fail(502, 'cancel_unconfirmed', 'Check the schedule in Mastodon'); }
      return ok({ status: 'cancelled', scheduledId });
    }
    if (body.step === 'prepare') {
      if (Date.parse(body.when) < Date.now() + 300_000) return fail(400, 'schedule_too_soon', 'Choose a later time');
      const limit = await rateLimit({identifier:'mastodon-prepare:'+user.userId,limit:10,window:600});
      if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
      const file = await findVideo(user.userId, body.fileId);
      const path = file && localPathFromUrl(mediaUrl(user.userId, body.fileId, 'video', file.ext));
      if (!file || !path) return fail(404, 'file_missing', 'Video unavailable');
      const type = file.ext === 'mov' ? 'video/quicktime' : file.ext === 'webm' ? 'video/webm' : 'video/mp4';
      const mediaId = await client.upload(await openAsBlob(path, { type }), body.description);
      const payload = { ...settings.parse(body), mediaId, key:randomUUID(), expires:Date.now()+30*60_000 };
      return ok({ ticket:sealToken(JSON.stringify(payload), context+':schedule'), status:'processing' });
    }
    let saved: z.infer<typeof ticket>;
    try { saved = ticket.parse(JSON.parse(openToken(body.ticket, context+':schedule'))); }
    catch { return fail(400, 'invalid_ticket', 'Start preparing this video again'); }
    if (saved.expires <= Date.now()) return fail(410, 'expired', 'This scheduling request expired');
    if (Date.parse(saved.when) < Date.now()+300_000) return fail(409, 'schedule_too_soon', 'Choose a later time');
    if (!await client.ready(saved.mediaId)) return ok({status:'processing', retryAfterSeconds:15},202);
    const receipt = await client.schedule(saved.mediaId,saved.caption,saved.visibility,saved.key,new Date(saved.when));
    return ok({status:'scheduled', ...receipt, cancelTicket: sealToken(receipt.scheduledId, context + ':cancel')});
  } catch {
    return fail(502, 'provider_error', 'Could not confirm this step with Mastodon');
  }
}
