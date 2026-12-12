/**
 * Scheduled delivery of app posts to Mastodon (the channel's own server): new -> POST /api/v2/media -> processing (media
 * id saved, polled with GET /api/v1/media/:id until the server stops answering 206 and names a URL) -> publishing ->
 * POST /api/v1/statuses -> published.
 *
 * https://docs.joinmastodon.org/methods/media/ and https://docs.joinmastodon.org/methods/statuses/#create. Videos are
 * processed after the upload answers (202), and a status cannot carry unprocessed media. The step is saved before the
 * status request, which also carries an Idempotency-Key. A definite refusal keeps the uploaded media for the next
 * attempt; a lost answer is reported and never resent.
 */
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { graphemes, socialCaption } from './caption';
import { mastodonAppEnabled } from './config';
import type { Delivery } from './delivery';
import { InstanceHttpError, instanceJson, instanceRequest, multipartBody, uploadDeadlineMs, withInstanceBudget } from './instance-net';
import { channelAccount, localVideo, typeAllowed } from './instance-profile';
import type { InstanceJob } from './misskey-delivery';
import { cachedMastodonClient, MASTODON_ID, MASTODON_PROVIDER, mastodonHostOf, MastodonProfile, refreshMastodonToken } from './mastodon-instance';
import { openToken, sealToken } from './security';

/** Servers that issue expiring tokens are renewed well before the end, so a quiet channel never runs into it. */
const RENEW_BEFORE = 14 * 86_400;
/** Video processing usually takes seconds to a few minutes. */
const CHECK_EVERY_MS = 30_000;

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null };

/**
 * The channel's token, renewed under a row lock when it is about to expire or when `rejected` (the sealed access token
 * the server just refused) is still the stored one. Mastodon itself issues tokens without an end and without a refresh
 * token: a refused one means a new sign-in.
 */
export async function mastodonAccess(userId: string, channelId: string, rejected?: string) {
  if (!mastodonAppEnabled(userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const found = await channelAccount(MastodonProfile, userId, 'mastodon', channelId);
  if (!found?.row.access_token || found.row.session_state !== found.profile.clientId || found.profile.host !== mastodonHostOf(channelId)) {
    throw new SocialApiError('auth');
  }
  const { profile } = found;
  const context = `${userId}:mastodon:${channelId}`;
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true } as const;
  const owner = { userId, provider: MASTODON_PROVIDER, providerAccountId: channelId, session_state: profile.clientId };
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
      const client = await cachedMastodonClient(profile.host, profile.clientId);
      if (!client) throw new SocialApiError('auth', false, false, 'client_changed');
      let token;
      try { token = await refreshMastodonToken(profile.host, client, openToken(locked.refresh_token, context + ':refresh')); }
      catch (error) {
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
      if (!mastodonAppEnabled(userId) || !await db.account.findFirst({ where: { ...owner, id: current.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/** Why the server refused an upload or a status. Only these words are read from the answer; nothing of it is kept. */
const TOO_LARGE = /\b(too large|too big|file size|size must be less|exceeds)\b/i;
const FORMAT = /\b(content type|file type|format|codec|not supported|unsupported)\b/i;
const TEXT = /\b(character limit|too long)\b/i;

/**
 * Maps a Mastodon answer. `mutating` marks the status request. 401: the token; 403: the account may not post (suspended,
 * disabled, missing scope); 413 and 422 on the upload: the file was refused; 422 on the status: the text or the
 * attachment; 429: the rate limit.
 */
export function mastodonError(error: unknown, mutating: boolean, reason = ''): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof InstanceHttpError) {
    const { status } = error;
    if (status === 401) return new SocialApiError('auth');
    if (status === 429) return new SocialApiError('quota', true, false, 'mastodon_rate_limit');
    if (status === 413) return new SocialApiError('rejected', false, false, 'mastodon_video_too_large');
    if (status === 415) return new SocialApiError('rejected', false, false, 'mastodon_video_format');
    if (status === 403) return new SocialApiError('rejected', false, false, 'mastodon_forbidden');
    if (status === 422 && !mutating) {
      if (TOO_LARGE.test(reason)) return new SocialApiError('rejected', false, false, 'mastodon_video_too_large');
      if (FORMAT.test(reason)) return new SocialApiError('rejected', false, false, 'mastodon_video_format');
    }
    if (status === 422 && mutating && TEXT.test(reason)) return new SocialApiError('rejected', false, false, 'caption_too_long');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `mastodon_${status}`);
  }
  return mutating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true);
}

/** An HTTP refusal with the server's own words, used only to classify it (mastodonError) and then dropped. */
class MastodonRefusal extends InstanceHttpError {
  constructor(step: string, status: number, readonly reason: string) { super('Mastodon', step, status); }
}

const Media = z.object({
  id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(MASTODON_ID)),
  url: z.string().nullable().optional(),
}).passthrough();
const Status = z.object({
  id: z.union([z.string(), z.number().int().nonnegative()]).transform(String).pipe(z.string().regex(MASTODON_ID)),
  url: z.string().nullable().optional(),
}).passthrough();

async function mastodonCall(host: string, path: string, step: string, token: string, init: { body?: string | Blob; type?: string; key?: string } = {}) {
  const response = await instanceRequest(host, path, {
    method: init.body === undefined ? 'GET' : 'POST', body: init.body,
    ...(init.body instanceof Blob ? { deadlineMs: uploadDeadlineMs(init.body.size) } : {}),
    headers: { Authorization: 'Bearer ' + token, ...(init.type ? { 'Content-Type': init.type } : {}),
      ...(init.key ? { 'Idempotency-Key': init.key } : {}) },
  });
  if (response.status < 200 || response.status >= 300) {
    const error = (instanceJson(response) as { error?: unknown } | null)?.error;
    throw new MastodonRefusal(step, response.status, typeof error === 'string' ? error.slice(0, 300) : '');
  }
  return { status: response.status, body: instanceJson(response) };
}

const errorOf = (error: unknown, mutating: boolean) => mastodonError(error, mutating, error instanceof MastodonRefusal ? error.reason : '');

/** The status link from the answer, kept only when it points at the channel's own server. */
function statusUrl(raw: string | null | undefined, host: string): string | null {
  const url = raw ? URL.parse(raw) : null;
  return url && url.protocol === 'https:' && url.hostname === host && !url.username && !url.port ? url.toString() : null;
}

export async function advanceMastodonInstanceDelivery(state: Delivery, job: InstanceJob & { id: string },
  save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  if (state.stage === 'publishing' || state.stage === 'initializing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  let access = await mastodonAccess(job.userId, job.channelId);
  const text = socialCaption(job.title, job.description);
  // Mastodon counts what a person sees: an emoji with modifiers or a flag is one character.
  if (graphemes(text) > access.profile.textMax) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  /** One renewal after a 401, then the same request again. */
  const withRenewal = async <T>(run: (token: string) => Promise<T>): Promise<T> => {
    try { return await run(access.token); }
    catch (error) {
      if (!(error instanceof InstanceHttpError && error.status === 401)) throw error;
      access = await mastodonAccess(job.userId, job.channelId, access.sealed);
      await access.assertCurrent();
      return run(access.token);
    }
  };

  if (state.stage === 'new' || !state.providerId) {
    const file = await localVideo(job.videoUrl);
    if (!typeAllowed(file.type, access.profile.types)) throw new SocialApiError('rejected', false, false, 'mastodon_video_format');
    if (access.profile.videoBytes && file.size > access.profile.videoBytes) throw new SocialApiError('rejected', false, false, 'mastodon_video_too_large');
    await access.assertCurrent();
    let media: z.infer<typeof Media>;
    let processing: boolean;
    try {
      const form = multipartBody({}, { field: 'file', filename: file.filename, blob: file.blob });
      const answer = await withRenewal(token => mastodonCall(access.host, '/api/v2/media', '/api/v2/media', token, { body: form.blob, type: form.contentType }));
      media = Media.parse(answer.body);
      // 202: accepted, still processing (url null). 200: processed already.
      processing = answer.status === 202 || !media.url;
    } catch (error) { throw errorOf(error, false); }
    const now = Date.now();
    await persist({ stage: 'processing', providerId: media.id, startedAt: new Date(now).toISOString(),
      ...(processing ? { nextCheckAt: new Date(now + CHECK_EVERY_MS).toISOString() } : {}) });
    if (processing) return state;
  } else if (state.nextCheckAt) {
    // The server is still processing the video: ask again until it is done, for a day at most.
    if (state.startedAt && Date.now() - Date.parse(state.startedAt) > 24 * 3600_000) {
      throw new SocialApiError('rejected', false, false, 'processing_timeout');
    }
    const mediaId = state.providerId;
    let ready: boolean;
    try {
      const answer = await withRenewal(token => mastodonCall(access.host, '/api/v1/media/' + mediaId, '/api/v1/media/:id', token));
      ready = answer.status === 200 && !!Media.parse(answer.body).url;
    } catch (error) {
      // 422: processing failed on the server (an unreadable or unsupported video).
      if (error instanceof InstanceHttpError && error.status === 422) throw new SocialApiError('rejected', false, false, 'mastodon_video_format');
      throw errorOf(error, false);
    }
    if (!ready) return persist({ nextCheckAt: new Date(Date.now() + CHECK_EVERY_MS).toISOString() });
    await persist({ nextCheckAt: undefined });
  }

  await access.assertCurrent();
  await persist({ stage: 'publishing' });
  let status: z.infer<typeof Status>;
  try {
    const answer = await withRenewal(token => mastodonCall(access.host, '/api/v1/statuses', '/api/v1/statuses', token, {
      // status is optional with media: a post without a title and description is the video alone.
      body: JSON.stringify({ ...(text ? { status: text } : {}), media_ids: [state.providerId], visibility: 'public' }),
      type: 'application/json', key: 'autopost-' + job.id,
    }));
    status = Status.parse(answer.body);
  } catch (error) {
    const known = errorOf(error, true);
    if (known.uncertain) throw known;
    await persist({ stage: 'processing' });
    throw known;
  }
  return persist({ stage: 'published', remoteId: status.id, externalUrl: statusUrl(status.url, access.host) });
}

/**
 * Ends the channel's token on its server (POST /oauth/revoke with our client there). False when the server or our
 * client is gone or the server does not confirm; the grant is removed here anyway.
 */
export async function revokeMastodonGrant(userId: string, channelId: string, account: { access_token: string | null; id_token: string | null }) {
  if (!account.access_token) return false;
  const found = await channelAccount(MastodonProfile, userId, 'mastodon', channelId).catch(() => null);
  const host = mastodonHostOf(channelId);
  if (!found || !host || found.profile.host !== host) return false;
  try {
    const client = await cachedMastodonClient(host, found.profile.clientId);
    if (!client) return false;
    const token = openToken(account.access_token, `${userId}:mastodon:${channelId}:access`);
    const response = await withInstanceBudget(10_000, () => instanceRequest(host, '/oauth/revoke', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, token }).toString(),
    }));
    return response.status === 200;
  } catch { return false; }
}

const Counts = z.object({
  favourites_count: z.number().int().nonnegative().optional(),
  replies_count: z.number().int().nonnegative().optional(),
}).passthrough();
const Followers = z.object({ followers_count: z.number().int().nonnegative().optional() }).passthrough();

/**
 * Favourites and replies of the channel's posts and its follower count. Mastodon shows no view counts. Whatever is
 * read before the budget runs out is kept; a refused token reports `reconnect`.
 */
export async function mastodonCounts(userId: string, channelId: string, statusIds: string[], budgetMs = 15_000) {
  const out = { media: new Map<string, { views: null; likes: number | null; comments: number | null }>(), followers: null as number | null,
    reconnect: false };
  try {
    const access = await mastodonAccess(userId, channelId);
    await withInstanceBudget(budgetMs, async () => {
      try {
        const me = await mastodonCall(access.host, '/api/v1/accounts/verify_credentials', '/api/v1/accounts/verify_credentials', access.token);
        out.followers = Followers.parse(me.body).followers_count ?? null;
      } catch (error) {
        if (error instanceof InstanceHttpError && error.status === 401) { out.reconnect = true; return; }
      }
      for (const id of statusIds.slice(0, 40)) {
        if (!MASTODON_ID.test(id)) continue;
        try {
          const counts = Counts.parse((await mastodonCall(access.host, '/api/v1/statuses/' + id, '/api/v1/statuses/:id', access.token)).body);
          out.media.set(id, { views: null, likes: counts.favourites_count ?? null, comments: counts.replies_count ?? null });
        } catch (error) {
          if (error instanceof InstanceHttpError && error.status === 401) { out.reconnect = true; return; }
          // A deleted post is skipped instead of failing the screen.
        }
      }
    });
  } catch (error) {
    if (error instanceof SocialApiError && error.code === 'auth' && error.providerCode !== 'client_changed') out.reconnect = true;
  }
  return out;
}
