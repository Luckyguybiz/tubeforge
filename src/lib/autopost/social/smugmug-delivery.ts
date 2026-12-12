/**
 * Scheduled delivery of app posts to SmugMug: new -> publishing (one raw upload to upload.smugmug.com) -> published.
 * The step is saved before the upload. A definite refusal starts over; a lost answer is reported, never resent, so a
 * second copy never lands in the album. See https://api.smugmug.com/api/v2/doc/reference/upload.html
 * SmugMug processes videos after answering with the image, so the post counts as published at that point.
 */
import { createHash } from 'node:crypto';
import { createReadStream, openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { z } from 'zod';
import { db } from '@/server/db';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { smugmugConfig } from './config';
import type { Delivery } from './delivery';
import { openProfile, sealProfile } from './instance-profile';
import { oauth1Header, type OAuth1Client, type OAuth1Token } from './oauth1';
import { openToken } from './security';
import { ensureSmugmugAlbum, SMUGMUG_ALBUM_URI, SMUGMUG_PROVIDER, SMUGMUG_UPLOAD, smugmugAlbumExists, smugmugAuthUser, SmugmugApiError,
  smugmugHeaderText, smugmugKeyId, SmugmugProfile } from './smugmug-api';
import { SMUGMUG_CAPTION_LIMIT, smugmugFileProblem, smugmugType } from './smugmug-limits';
import { characters } from './caption';

export interface SmugmugJob {
  userId: string; channelId: string; videoUrl: string; title: string; description: string | null; durationSec?: number | null;
}

/** The channel's token pair and album; the API key must still be the one the channel was connected with. */
export async function smugmugAccess(userId: string, channelId: string) {
  const client = smugmugConfig(userId);
  if (!client) throw new SocialApiError('auth', false, false, 'client_changed');
  const keyId = smugmugKeyId(client);
  const owner = { userId, provider: SMUGMUG_PROVIDER, providerAccountId: channelId, session_state: keyId };
  const row = await db.account.findFirst({ where: owner, select: { id: true, access_token: true, refresh_token: true, id_token: true } });
  if (!row?.access_token || !row.refresh_token) throw new SocialApiError('auth');
  const context = `${userId}:smugmug:${channelId}`;
  let token: OAuth1Token;
  try { token = { token: openToken(row.access_token, context + ':access'), secret: openToken(row.refresh_token, context + ':refresh') }; }
  catch { throw new SocialApiError('auth'); }
  const profile = openProfile(SmugmugProfile, userId, 'smugmug', channelId, row.id_token);
  return {
    client, token, profile, rowId: row.id,
    /** Keeps the album found or created again, so the next post goes straight to it. */
    async saveProfile(next: SmugmugProfile) {
      await db.account.updateMany({ where: { ...owner, id: row.id }, data: { id_token: sealProfile(userId, 'smugmug', channelId, next) } });
    },
    /** The channel may have been disconnected or the key changed while the step ran; never upload then. */
    async assertCurrent() {
      const current = smugmugConfig(userId);
      if (!current || smugmugKeyId(current) !== keyId || !await db.account.findFirst({ where: { ...owner, id: row.id }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/** Base64 MD5 of the file, read as a stream so a 3 GB video never sits in memory. */
export async function fileMd5(path: string): Promise<string> {
  const hash = createHash('md5');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('base64');
}

const Uploaded = z.object({
  stat: z.literal('ok'),
  Image: z.object({ ImageUri: z.string().regex(/^\/api\/v2\/[A-Za-z0-9/!_-]{3,200}$/), AlbumImageUri: z.string().nullish(), URL: z.string().nullish() }).passthrough(),
}).passthrough();
const Failed = z.object({ stat: z.literal('fail'), code: z.union([z.number(), z.string()]).optional(), message: z.string().optional() }).passthrough();

/** A definite refusal from the uploader; status 200 answers can carry one too (stat "fail"). */
export class SmugmugUploadError extends Error {
  constructor(readonly status: number, readonly code: string | null) {
    super(`SmugMug upload returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'SmugmugUploadError';
  }
}

export interface UploadInput {
  client: OAuth1Client; token: OAuth1Token; albumUri: string; title: string; caption: string | null;
  file: { blob: Blob; type: string; filename: string; md5: string };
}

/** One upload. Only the OAuth values are signed: the raw body is not part of an OAuth 1.0a signature. */
export async function smugmugUpload(input: UploadInput) {
  const headers: Record<string, string> = {
    Authorization: oauth1Header({ method: 'POST', url: SMUGMUG_UPLOAD, client: input.client, token: input.token }),
    'Content-Type': input.file.type, 'Content-MD5': input.file.md5,
    'X-Smug-AlbumUri': input.albumUri, 'X-Smug-FileName': input.file.filename,
    'X-Smug-ResponseType': 'JSON', 'X-Smug-Version': 'v2',
  };
  // The title is optional in SmugMug: a post without one sends no title header.
  if (input.title.trim()) headers['X-Smug-Title'] = smugmugHeaderText(input.title);
  if (input.caption?.trim()) headers['X-Smug-Caption'] = smugmugHeaderText(input.caption);
  const response = await fetch(SMUGMUG_UPLOAD, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30 * 60_000), headers, body: input.file.blob,
  });
  const body = await response.json().catch(() => null) as unknown;
  const failed = Failed.safeParse(body);
  if (failed.success) throw new SmugmugUploadError(response.status, failed.data.code === undefined ? null : String(failed.data.code).slice(0, 20));
  if (!response.ok) throw new SmugmugUploadError(response.status, null);
  // A 2xx answer without a readable image is not a refusal: the file may be in the album already.
  const ok = Uploaded.safeParse(body);
  if (!ok.success) throw new SocialApiError('network', false, true, 'unknown_delivery');
  const url = ok.data.Image.URL;
  return { imageUri: ok.data.Image.ImageUri, url: url && /^https?:\/\/[^\s]+$/.test(url) ? url.replace(/^http:/, 'https:') : null };
}

/**
 * Maps a SmugMug answer. 401 means the grant was revoked (access tokens never expire otherwise); 429 is the rate limit;
 * other definite 4xx answers and stat "fail" mean nothing was stored. A 5xx or a lost answer may have stored the file.
 */
export function smugmugError(error: unknown): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof SmugmugUploadError || error instanceof SmugmugApiError) {
    const { status } = error;
    if (status === 401) return new SocialApiError('auth');
    if (status === 429) return new SocialApiError('quota', true, false, 'smugmug_rate_limit');
    if (status === 413) return new SocialApiError('rejected', false, false, 'smugmug_video_too_large');
    if (status === 415) return new SocialApiError('rejected', false, false, 'smugmug_video_format');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, 'smugmug_upload_refused');
    if (error instanceof SmugmugUploadError && error.code !== null && status < 500) {
      return new SocialApiError('rejected', false, false, 'smugmug_upload_refused');
    }
  }
  return new SocialApiError('network', false, true, 'unknown_delivery');
}

async function localFile(videoUrl: string, durationSec: number | null | undefined) {
  const path = localPathFromUrl(videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  const problem = smugmugFileProblem('SMUGMUG', ext, size, durationSec);
  if (problem) throw new SocialApiError('rejected', false, false, problem.code);
  const kind = smugmugType(ext)!;
  return { path, type: kind.type, filename: (kind.photo ? 'photo.' : 'video.') + ext };
}

export async function advanceSmugmugDelivery(state: Delivery, job: SmugmugJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // The upload was sent and its answer lost: the owner checks the album before retrying.
  if (state.stage !== 'new') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (characters(job.description?.trim() ?? '') > SMUGMUG_CAPTION_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
  const file = await localFile(job.videoUrl, job.durationSec);
  const access = await smugmugAccess(job.userId, job.channelId);
  const { client, token } = access;
  let profile = access.profile;
  let album: string;
  try {
    // The person may have deleted the album since: it is found or created again (reads first, nothing uploaded yet).
    if (profile?.albumUri && SMUGMUG_ALBUM_URI.test(profile.albumUri) && await smugmugAlbumExists(client, token, profile.albumUri)) {
      album = profile.albumUri;
    } else {
      const user = await smugmugAuthUser(client, token);
      const found = await ensureSmugmugAlbum(client, token, user.rootNode);
      profile = { nickName: profile?.nickName ?? user.nickName, ...found };
      await access.saveProfile(profile);
      album = found.albumUri;
    }
  } catch (error) {
    // Nothing was uploaded: every answer here is definite, a lost one only delays the post.
    const known = smugmugError(error);
    throw known.uncertain ? new SocialApiError('network', true) : known;
  }
  const md5 = await fileMd5(file.path);
  const blob = await openAsBlob(file.path, { type: file.type });

  await access.assertCurrent();
  await persist({ stage: 'publishing', startedAt: new Date().toISOString() });
  try {
    const uploaded = await smugmugUpload({ client, token, albumUri: album, title: job.title, caption: job.description,
      file: { blob, type: file.type, filename: file.filename, md5 } });
    return persist({ stage: 'published', remoteId: uploaded.imageUri, externalUrl: uploaded.url ?? profile?.albumUrl ?? null });
  } catch (error) {
    const known = smugmugError(error);
    if (known.uncertain) throw known;
    // A definite answer: nothing was stored, so the step may start over.
    await persist({ stage: 'new' });
    throw known;
  }
}
