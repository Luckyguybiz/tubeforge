/**
 * Bluesky video: the video service transcodes the file and stores it on the PDS, then the post embeds the blob.
 * https://docs.bsky.app/docs/about-bluesky-content/video
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { SocialApiError } from './api';
import { AtprotoHttpError, atRequest, errorCode, jsonOf } from './atproto-net';
import { pdsXrpc } from './bluesky-oauth';
import type { BlueskyAccess } from './bluesky-session';

const VIDEO_SERVICE = 'https://video.bsky.app';
const VIDEO_SERVICE_DID = 'did:web:video.bsky.app';
/** app.bsky.embed.video accepts up to 300 MB (decimal); the app limits duration to 10 minutes. */
export const BLUESKY_VIDEO_BYTES = 300_000_000;
export const BLUESKY_VIDEO_SECONDS = 600;
export const BLUESKY_VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mpeg: 'video/mpeg' };

export const BlobRef = z.object({
  $type: z.literal('blob'), ref: z.object({ $link: z.string().regex(/^[a-z0-9]{20,120}$/) }),
  mimeType: z.string().max(100), size: z.number().int().nonnegative(),
});
export type BlobRef = z.infer<typeof BlobRef>;
const JobStatus = z.object({
  jobId: z.string().min(1).max(200), state: z.string().max(60), blob: BlobRef.optional(),
  error: z.string().max(200).optional(), failureCode: z.string().max(60).optional(),
});

/** Inter-service token from the PDS, bound to one method and audience. */
async function serviceToken(access: BlueskyAccess, aud: string, lxm: string, ttl = 60) {
  const response = await pdsXrpc(access.session, access.accessToken, 'GET', 'com.atproto.server.getServiceAuth', {
    query: { aud, lxm, exp: String(Math.floor(Date.now() / 1000) + ttl) },
  });
  const body = jsonOf(response);
  if (response.status !== 200) throw new AtprotoHttpError(response.status, errorCode(body), 'getServiceAuth');
  return z.object({ token: z.string().min(1).max(8192) }).parse(body).token;
}

async function videoService(path: string, init: RequestInit & { timeoutMs?: number }) {
  const response = await fetch(VIDEO_SERVICE + '/xrpc/' + path, {
    ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(init.timeoutMs ?? 20_000),
  });
  const body = await response.json().catch(() => null) as unknown;
  return { status: response.status, body };
}

/** Daily limits and email verification are checked before spending an upload. */
export async function checkUploadLimits(access: BlueskyAccess, size: number) {
  const token = await serviceToken(access, VIDEO_SERVICE_DID, 'app.bsky.video.getUploadLimits');
  const { status, body } = await videoService('app.bsky.video.getUploadLimits', { headers: { Authorization: 'Bearer ' + token } });
  if (status !== 200) throw new AtprotoHttpError(status, errorCode(body), 'getUploadLimits');
  const limits = z.object({ canUpload: z.boolean(), remainingDailyVideos: z.number().optional(),
    remainingDailyBytes: z.number().optional(), error: z.string().optional() }).parse(body);
  if (!limits.canUpload || limits.remainingDailyVideos === 0) {
    throw new SocialApiError('rejected', false, false, /verif|email/i.test(limits.error ?? '') ? 'bluesky_email_unverified' : 'bluesky_daily_limit');
  }
  if (limits.remainingDailyBytes !== undefined && limits.remainingDailyBytes < size) throw new SocialApiError('rejected', false, false, 'bluesky_daily_limit');
}

/** Sends the file; the service answers with a processing job (or the earlier job when this file was already sent). */
export async function uploadVideo(access: BlueskyAccess, file: Blob, ext: string) {
  const pdsHost = new URL(access.session.pds).host;
  const token = await serviceToken(access, 'did:web:' + pdsHost, 'com.atproto.repo.uploadBlob', 30 * 60);
  const query = new URLSearchParams({ did: access.did, name: randomBytes(9).toString('base64url') + '.' + ext });
  const { status, body } = await videoService('app.bsky.video.uploadVideo?' + query, {
    method: 'POST', body: file, headers: { Authorization: 'Bearer ' + token, 'Content-Type': BLUESKY_VIDEO_TYPES[ext] ?? 'video/mp4' },
    timeoutMs: 15 * 60_000,
  });
  // "already_exists" comes back as an error that still carries the finished job.
  const job = JobStatus.safeParse((body as { jobStatus?: unknown } | null)?.jobStatus ?? body);
  if (job.success && (status === 200 || job.data.blob || errorCode(body) === 'already_exists')) return job.data;
  throw new AtprotoHttpError(status, errorCode(body), 'uploadVideo');
}

export async function videoJob(jobId: string) {
  const { status, body } = await videoService('app.bsky.video.getJobStatus?' + new URLSearchParams({ jobId }), {});
  if (status !== 200) throw new AtprotoHttpError(status, errorCode(body), 'getJobStatus');
  return z.object({ jobStatus: JobStatus }).parse(body).jobStatus;
}

/** Record keys are TIDs: 53 bits of microseconds and 10 bits of clock id in sortable base32. */
export function newRecordKey(now = Date.now()): string {
  const alphabet = '234567abcdefghijklmnopqrstuvwxyz';
  const micros = BigInt(now) * BigInt(1000) + BigInt(randomBytes(2).readUInt16BE() % 1000);
  let value = (micros << BigInt(10)) | BigInt(randomBytes(2).readUInt16BE() & 1023);
  let out = '';
  for (let i = 0; i < 13; i++) { out = alphabet[Number(value & BigInt(31))] + out; value >>= BigInt(5); }
  return out;
}

/** Hashtags and links become facets; offsets are UTF-8 bytes as the post lexicon requires. */
export function postFacets(text: string) {
  const facets: object[] = [];
  const bytes = (index: number) => Buffer.byteLength(text.slice(0, index));
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'»]/gu)) {
    const uri = URL.parse(match[0]);
    if (!uri || !['http:', 'https:'].includes(uri.protocol)) continue;
    facets.push({ index: { byteStart: bytes(match.index), byteEnd: bytes(match.index + match[0].length) },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri: match[0] }] });
  }
  for (const match of text.matchAll(/(^|[\s(])[#＃]((?!\p{N}+(?![\p{L}\p{N}_]))[\p{L}\p{N}_]{1,64})/gu)) {
    const start = match.index + match[1].length;
    facets.push({ index: { byteStart: bytes(start), byteEnd: bytes(start + 1 + match[2].length) },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag: match[2] }] });
  }
  return facets;
}

export function postRecord(text: string, video: BlobRef, aspectRatio: { width: number; height: number } | null, now = new Date()) {
  const facets = postFacets(text);
  return {
    $type: 'app.bsky.feed.post', text, createdAt: now.toISOString(), ...(facets.length ? { facets } : {}),
    embed: { $type: 'app.bsky.embed.video', video, ...(aspectRatio ? { aspectRatio } : {}) },
  };
}

/** Creates the post under a key chosen beforehand, so a lost answer can be checked later instead of resent. */
export async function createPost(access: BlueskyAccess, recordKey: string, record: object) {
  const response = await pdsXrpc(access.session, access.accessToken, 'POST', 'com.atproto.repo.createRecord', {
    json: { repo: access.did, collection: 'app.bsky.feed.post', rkey: recordKey, record },
  });
  const body = jsonOf(response);
  if (response.status !== 200) throw new AtprotoHttpError(response.status, errorCode(body), 'createRecord');
  return z.object({ uri: z.string().startsWith('at://' + access.did + '/app.bsky.feed.post/'), cid: z.string() }).parse(body);
}

/** Public read of the post under the saved key: null only when the PDS says it does not exist. */
export async function findPost(pds: string, did: string, recordKey: string) {
  const url = new URL(pds + '/xrpc/com.atproto.repo.getRecord');
  url.search = new URLSearchParams({ repo: did, collection: 'app.bsky.feed.post', rkey: recordKey }).toString();
  const response = await atRequest(url);
  const body = jsonOf(response);
  if (response.status === 400 && errorCode(body) === 'RecordNotFound') return null;
  if (response.status !== 200) throw new AtprotoHttpError(response.status, errorCode(body), 'getRecord');
  return z.object({ uri: z.string(), value: z.object({ embed: z.object({ video: BlobRef.optional() }).passthrough().optional() }).passthrough() })
    .parse(body);
}

export function postUrl(did: string, recordKey: string) {
  return 'https://bsky.app/profile/' + did + '/post/' + recordKey;
}

const run = promisify(execFile);
/** Display size of the first video stream, swapped for rotated phone videos. */
export async function videoAspect(path: string): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
      'stream=width,height:stream_tags=rotate:stream_side_data=rotation', '-of', 'json', path], { timeout: 20_000 });
    const stream = (JSON.parse(stdout) as { streams?: { width?: number; height?: number; tags?: { rotate?: string };
      side_data_list?: { rotation?: number }[] }[] }).streams?.[0];
    if (!stream?.width || !stream.height) return null;
    const rotation = Math.abs(Number(stream.tags?.rotate ?? stream.side_data_list?.find(s => s.rotation !== undefined)?.rotation ?? 0)) % 180;
    return rotation === 90 ? { width: stream.height, height: stream.width } : { width: stream.width, height: stream.height };
  } catch { return null; }
}
