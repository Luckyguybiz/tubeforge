import { createHash, randomBytes } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { findVideo, isFileId, localPathFromUrl, mediaUrl } from '@/lib/autopost/media';
import { postHeadline } from '@/lib/autopost/social/caption';
import { studioGrantConfig } from '@/lib/autopost/social/config';
import { vimeoCanUpload } from '@/lib/autopost/social/vimeo-oauth';
import {
  VIMEO_DESCRIPTION_MAX, VIMEO_TITLE_MAX, VimeoApiError, VimeoTransferError, VimeoVideo, vimeoMediaType, vimeoPrivacies,
} from '@/lib/autopost/social/vimeo-video';
import { openToken, sealToken } from '@/lib/autopost/social/security';

const accountId = z.string().regex(/^vimeo:\d{1,90}$/);
const settings = z.object({
  // The studio does not prefill a title: without one, the first line of the description names the video.
  title: z.string().trim().max(VIMEO_TITLE_MAX),
  description: z.string().max(VIMEO_DESCRIPTION_MAX),
  privacy: z.enum(vimeoPrivacies),
});
const saved = settings.extend({ fileId: z.string().refine(isFileId), ext: z.string(), size: z.number().int().positive() });
const input = z.discriminatedUnion('step', [
  settings.extend({ step: z.literal('prepare'), accountId, fileId: z.string().refine(isFileId) }).strict(),
  z.object({ step: z.literal('publish'), accountId, ticket: z.string().regex(/^[a-f0-9]{64}$/), confirm: z.literal(true) }).strict(),
]);
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const prefix = 'autopost-vimeo-video:';

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = await readBody(req, input);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const cfg = studioGrantConfig('vimeo', user.userId);
  if (!cfg) return fail(403, 'unavailable', 'Vimeo test access required');
  const owner = { userId: user.userId, provider: 'autopost_vimeo', providerAccountId: body.accountId, session_state: cfg.clientId };
  const grant = await db.account.findFirst({ where: owner, select: { id: true, access_token: true, scope: true } });
  if (!grant?.access_token) return fail(409, 'channel_lost', 'Reconnect Vimeo');
  if (!vimeoCanUpload(grant.scope)) return fail(403, 'vimeo_upload_unapproved', 'Vimeo has not approved uploads for this app yet');
  const context = user.userId + ':vimeo:' + body.accountId;
  const limit = await rateLimit({ identifier: 'vimeo-' + body.step + ':' + user.userId, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');

  if (body.step === 'prepare') {
    const file = await findVideo(user.userId, body.fileId);
    if (!file) return fail(404, 'file_missing', 'Video unavailable');
    if (!vimeoMediaType(file.ext)) return fail(400, 'unsupported_vimeo_video', 'Choose an MP4, MOV or M4V video.');
    const ticket = randomBytes(32).toString('hex');
    const token = digest(ticket);
    const data = { ...settings.parse(body), fileId: body.fileId, ext: file.ext, size: file.size };
    const identifier = prefix + sealToken(JSON.stringify(data), context + ':' + grant.id + ':' + token);
    await db.verificationToken.create({ data: { identifier, token, expires: new Date(Date.now() + 30 * 60_000) } });
    return ok({ status: 'ready', ticket });
  }

  const token = digest(body.ticket);
  const row = await db.verificationToken.findUnique({ where: { token } });
  if (!row?.identifier.startsWith(prefix) || row.expires <= new Date()) return fail(409, 'ticket_unavailable', 'Check Vimeo before publishing again');
  let data: z.infer<typeof saved>;
  try { data = saved.parse(JSON.parse(openToken(row.identifier.slice(prefix.length), context + ':' + grant.id + ':' + token))); }
  catch { return fail(400, 'invalid_ticket', 'Wrong Vimeo account or request'); }
  const file = await findVideo(user.userId, data.fileId);
  const path = file && file.ext === data.ext && file.size === data.size ? localPathFromUrl(mediaUrl(user.userId, data.fileId, 'video', file.ext)) : null;
  if (!path) return fail(404, 'file_missing', 'Video unavailable');
  // Claim the ticket before anything reaches Vimeo: a second confirmation cannot create a second video.
  const used = await db.verificationToken.deleteMany({ where: { token, identifier: row.identifier, expires: { gt: new Date() } } });
  if (used.count !== 1) return fail(409, 'ticket_unavailable', 'Check Vimeo before publishing again');
  const client = new VimeoVideo(openToken(grant.access_token, context + ':access'));
  let draft;
  try {
    const text = postHeadline(data.title, data.description, VIMEO_TITLE_MAX);
    draft = await client.create({ size: data.size, name: text.title, description: text.description ?? '', privacy: data.privacy });
  } catch (error) {
    // Vimeo refused the request, so no video exists: hand the ticket back for a later retry.
    if (error instanceof VimeoApiError) {
      await db.verificationToken.create({ data: { identifier: row.identifier, token, expires: row.expires } }).catch(() => undefined);
      if (error.status === 401) return fail(409, 'channel_lost', 'Reconnect Vimeo');
      if (error.status === 403 && (error.code === 4101 || error.code === 4102)) return fail(403, 'vimeo_quota', 'Your Vimeo upload quota or storage is full');
      if (error.status === 403) return fail(403, 'vimeo_upload_unapproved', 'Vimeo has not approved uploads for this app yet');
      if (error.status === 429) return fail(429, 'rate_limited', 'Try again later');
      if (error.status === 400 && data.privacy === 'unlisted') return fail(400, 'vimeo_privacy_unavailable', 'Your Vimeo plan does not allow unlisted videos');
      return fail(502, 'provider_error', 'Vimeo did not accept the video');
    }
    return fail(502, 'unknown_delivery', 'Check Vimeo before publishing again');
  }
  try {
    await client.transfer(draft, await openAsBlob(path, { type: vimeoMediaType(data.ext) }));
  } catch (error) {
    return fail(502, 'upload_incomplete', 'Vimeo did not confirm the upload', { link: error instanceof VimeoTransferError ? error.link : draft.link });
  }
  await db.auditLog.create({ data: { userId: user.userId, action: 'autopost.vimeo.publish', target: body.accountId,
    metadata: { videoId: draft.videoId, privacy: data.privacy } } }).catch(() => undefined);
  return ok({ status: 'processing', videoId: draft.videoId, link: draft.link });
}
