/**
 * Scheduled delivery of app posts to Pixelfed: new -> POST /api/v1/media -> processing (media id saved, polled while the
 * server reports no URL yet) -> publishing -> POST /api/v1/statuses -> published.
 *
 * /api/v1/media stores the file before it answers (only the thumbnail is made later), so the post usually follows at
 * once. The step is saved before the status request, which also carries an Idempotency-Key. A definite refusal keeps the
 * uploaded media for the next attempt; a lost answer is reported and never resent.
 */
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { characters, socialCaption } from './caption';
import { pixelfedEnabled } from './config';
import type { Delivery } from './delivery';
import { InstanceHttpError, instanceJson, instanceRequest, multipartBody, uploadDeadlineMs } from './instance-net';
import { channelAccount, localVideo, typeAllowed } from './instance-profile';
import type { InstanceJob } from './misskey-delivery';
import { cachedPixelfedClient, PIXELFED_PROVIDER, pixelfedHostOf, PixelfedProfile, refreshPixelfedToken } from './pixelfed-auth';
import { openToken, sealToken } from './security';

/** Tokens last a year by default; renew well before, so a quiet channel never runs into the expiry. */
const RENEW_BEFORE = 14 * 86_400;

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null };

/**
 * The channel's token, renewed under a row lock when it is about to expire or when `rejected` (the sealed access token
 * the server just refused) is still the stored one. Passport refresh tokens are single use, hence the lock.
 */
export async function pixelfedAccess(userId: string, channelId: string, rejected?: string) {
  if (!pixelfedEnabled(userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const found = await channelAccount(PixelfedProfile, userId, 'pixelfed', channelId);
  if (!found?.row.access_token || found.row.session_state !== found.profile.clientId || found.profile.host !== pixelfedHostOf(channelId)) {
    throw new SocialApiError('auth');
  }
  const { profile } = found;
  const context = `${userId}:pixelfed:${channelId}`;
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true } as const;
  const owner = { userId, provider: PIXELFED_PROVIDER, providerAccountId: channelId, session_state: profile.clientId };
  const due = (r: Row) => (r.expires_at !== null && r.expires_at - Math.floor(Date.now() / 1000) < RENEW_BEFORE)
    || (!!rejected && r.access_token === rejected);
  let current: Row = found.row;
  if (due(current)) {
    if (!current.refresh_token) throw new SocialApiError('auth');
    current = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${found.row.id} FOR UPDATE`;
      const locked: Row | null = await tx.account.findFirst({ where: { ...owner, id: found.row.id }, select });
      if (!locked?.access_token || !locked.refresh_token) throw new SocialApiError('auth');
      if (!due(locked)) return locked;
      const client = await cachedPixelfedClient(profile.host, profile.clientId);
      if (!client) throw new SocialApiError('auth', false, false, 'client_changed');
      let token;
      try { token = await refreshPixelfedToken(profile.host, client, openToken(locked.refresh_token, context + ':refresh')); }
      catch (error) {
        // 400 or 401 (invalid_grant, invalid_client): the person has to connect again.
        if (error instanceof InstanceHttpError && (error.status === 400 || error.status === 401)) throw new SocialApiError('auth');
        if (error instanceof SocialApiError && error.code === 'auth') throw new SocialApiError('auth');
        throw new SocialApiError('network', true);
      }
      const data = {
        access_token: sealToken(token.accessToken, context + ':access'),
        refresh_token: token.refreshToken ? sealToken(token.refreshToken, context + ':refresh') : locked.refresh_token,
        expires_at: token.expiresAt,
      };
      await tx.account.update({ where: { id: locked.id }, data });
      return { ...locked, ...data };
    }, { timeout: 30_000, maxWait: 10_000 });
  }
  return {
    profile, host: profile.host, token: openToken(current.access_token!, context + ':access'), sealed: current.access_token!,
    async assertCurrent() {
      if (!pixelfedEnabled(userId) || !await db.account.findFirst({ where: { ...owner, id: current.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/**
 * Maps a Pixelfed answer. `mutating` marks the status request. 401: the token; 403: no permission to post or the
 * account storage is full; 413 and 422: the file or text was refused; 429: the hourly or daily limit; 451: blocked media.
 */
export function pixelfedError(error: unknown, mutating: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof InstanceHttpError) {
    const { status } = error;
    if (status === 401) return new SocialApiError('auth');
    if (status === 429) return new SocialApiError('quota', true, false, 'pixelfed_rate_limit');
    if (status === 413) return new SocialApiError('rejected', false, false, 'pixelfed_too_large');
    if (status === 451) return new SocialApiError('rejected', false, false, 'pixelfed_blocked_media');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `pixelfed_${status}`);
  }
  return mutating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true);
}

const Media = z.object({
  id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(/^\d{1,30}$/)),
  url: z.string().nullable().optional(),
}).passthrough();
const Status = z.object({
  id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(/^\d{1,30}$/)),
  url: z.string().nullable().optional(),
}).passthrough();

async function pixelfedCall(host: string, path: string, step: string, token: string, init: { body?: string | Blob; type?: string; key?: string } = {}) {
  const response = await instanceRequest(host, path, {
    method: init.body === undefined ? 'GET' : 'POST', body: init.body,
    ...(init.body instanceof Blob ? { deadlineMs: uploadDeadlineMs(init.body.size) } : {}),
    headers: { Authorization: 'Bearer ' + token, ...(init.type ? { 'Content-Type': init.type } : {}),
      ...(init.key ? { 'Idempotency-Key': init.key } : {}) },
  });
  if (response.status < 200 || response.status >= 300) throw new InstanceHttpError('Pixelfed', step, response.status);
  return instanceJson(response);
}

export async function pixelfedUpload(host: string, token: string, file: { filename: string; blob: Blob }) {
  const form = multipartBody({}, { field: 'file', filename: file.filename, blob: file.blob });
  return Media.parse(await pixelfedCall(host, '/api/v1/media', '/api/v1/media', token, { body: form.blob, type: form.contentType }));
}

/** The status link from the answer, kept only when it points at the channel's own server. */
function statusUrl(raw: string | null | undefined, host: string): string | null {
  const url = raw ? URL.parse(raw) : null;
  return url && url.protocol === 'https:' && url.hostname === host && !url.username && !url.port ? url.toString() : null;
}

export async function advancePixelfedDelivery(state: Delivery, job: InstanceJob & { id: string }, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  if (state.stage === 'publishing' || state.stage === 'initializing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  let access = await pixelfedAccess(job.userId, job.channelId);
  const text = socialCaption(job.title, job.description);
  if (characters(text) > access.profile.textMax) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  /** One renewal after a 401, then the same request again. */
  const withRenewal = async <T>(run: (token: string) => Promise<T>): Promise<T> => {
    try { return await run(access.token); }
    catch (error) {
      if (!(error instanceof InstanceHttpError && error.status === 401)) throw error;
      access = await pixelfedAccess(job.userId, job.channelId, access.sealed);
      await access.assertCurrent();
      return run(access.token);
    }
  };

  if (state.stage === 'new' || !state.providerId) {
    const file = await localVideo(job.videoUrl);
    if (!typeAllowed(file.type, access.profile.types)) throw new SocialApiError('rejected', false, false, 'pixelfed_file_type');
    if (access.profile.videoBytes && file.size > access.profile.videoBytes) throw new SocialApiError('rejected', false, false, 'pixelfed_too_large');
    await access.assertCurrent();
    let media: z.infer<typeof Media>;
    try { media = await withRenewal(token => pixelfedUpload(access.host, token, file)); }
    catch (error) { throw pixelfedError(error, false); }
    const now = Date.now();
    await persist({ stage: 'processing', providerId: media.id, startedAt: new Date(now).toISOString(),
      ...(media.url ? {} : { nextCheckAt: new Date(now + 60_000).toISOString() }) });
    if (!media.url) return state;
  } else if (state.nextCheckAt) {
    // The server had not processed the file yet: ask again until it has a URL, for a day at most.
    if (state.startedAt && Date.now() - Date.parse(state.startedAt) > 24 * 3600_000) {
      throw new SocialApiError('rejected', false, false, 'processing_timeout');
    }
    let media: z.infer<typeof Media>;
    try { media = Media.parse(await withRenewal(token => pixelfedCall(access.host, '/api/v1/media/' + state.providerId, '/api/v1/media/:id', token))); }
    catch (error) { throw pixelfedError(error, false); }
    if (!media.url) return persist({ nextCheckAt: new Date(Date.now() + 60_000).toISOString() });
    await persist({ nextCheckAt: undefined });
  }

  await access.assertCurrent();
  await persist({ stage: 'publishing' });
  let status: z.infer<typeof Status>;
  try {
    status = Status.parse(await withRenewal(token => pixelfedCall(access.host, '/api/v1/statuses', '/api/v1/statuses', token, {
      body: JSON.stringify({ ...(text ? { status: text } : {}), media_ids: [state.providerId], visibility: 'public' }),
      type: 'application/json', key: 'autopost-' + job.id,
    })));
  } catch (error) {
    const known = pixelfedError(error, true);
    if (known.uncertain) throw known;
    await persist({ stage: 'processing' });
    throw known;
  }
  return persist({ stage: 'published', remoteId: status.id, externalUrl: statusUrl(status.url, access.host) });
}
