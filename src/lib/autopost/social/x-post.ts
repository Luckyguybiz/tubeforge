/**
 * X (formerly Twitter) API v2: weighted text length, chunked video upload and the post itself.
 * https://docs.x.com/x-api/media/quickstart/media-upload-chunked
 * https://docs.x.com/x-api/posts/create-post
 * The app pays for X per request (https://docs.x.com/x-api/getting-started/pricing), so every request sent to a
 * billable route is counted in an XMeter and the delivery logs the counts.
 */
import { socialCaption } from './caption';

export const X_API = 'https://api.x.com/2/';

/** Post text: 280 weighted characters for accounts without X Premium (https://docs.x.com/fundamentals/counting-characters). */
export const X_TEXT_LIMIT = 280;
/** Every URL is wrapped by t.co and counts as 23 characters. */
export const X_URL_WEIGHT = 23;
/**
 * Post video (tweet_video) for accounts without X Premium: 0.5 seconds to 20 minutes, up to 8 GB
 * (https://docs.x.com/x-api/media/quickstart/best-practices#size-and-duration-limits). Premium allows 125 minutes;
 * the account type is not read, so the default limits apply to everyone.
 */
export const X_VIDEO_MIN_SECONDS = 0.5;
export const X_VIDEO_SECONDS = 20 * 60;
export const X_VIDEO_BYTES = 8 * 1024 ** 3;
/**
 * Append segments: the guide asks for 5 MB or less (the server maximum is 8 MB). 5,000,000 bytes stays within both
 * readings of "MB". Each segment is one billable request, so the size is not made smaller.
 */
export const X_CHUNK_BYTES = 5_000_000;
/** Initialize accepts these container types (InitializeMediaUploadRequest.media_type). */
export const X_VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

/*
 * Weighted length, after twitter-text v3 (https://github.com/twitter/twitter-text/tree/master/config): code points in
 * U+0000-U+10FF, U+2000-U+200D, U+2010-U+201F and U+2032-U+2037 count 1, every other code point counts 2, an emoji
 * sequence counts 2, a URL counts 23, and the text is measured in NFC.
 * Approximations, all on the safe side except the last: anything that looks like an emoji (including (c), (r) and
 * keycaps) counts 2; a bare domain (example.com, without https://) counts at least 23 even when twitter-text would not
 * treat it as a link; a link with a scheme counts 23 even when its host is not a real domain. A longer text that X
 * still refuses is a definite refusal of the create request, so nothing is published twice.
 */
const ONE: [number, number][] = [[0x0000, 0x10ff], [0x2000, 0x200d], [0x2010, 0x201f], [0x2032, 0x2037]];
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const LINK = /https?:\/\/[^\s<>"]+|(?<![\p{L}\p{N}@._-])(?:www\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?:[/?#][^\s<>"]*)?(?![\p{L}\p{N}_-])/giu;
/** Trailing punctuation that twitter-text leaves outside a link. */
const TRAILING = /[.,:;!?'")\]}]+$/u;

function plainWeight(text: string): number {
  let total = 0;
  for (const part of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    const cluster = part.segment;
    if (EMOJI.test(cluster)) { total += 2; continue; }
    for (const char of cluster) {
      const code = char.codePointAt(0)!;
      total += ONE.some(([from, to]) => code >= from && code <= to) ? 1 : 2;
    }
  }
  return total;
}

export function xWeightedLength(text: string): number {
  const value = text.normalize('NFC');
  let total = 0;
  let last = 0;
  for (const match of value.matchAll(LINK)) {
    const raw = match[0];
    const tail = raw.match(TRAILING)?.[0] ?? '';
    const link = raw.slice(0, raw.length - tail.length);
    total += plainWeight(value.slice(last, match.index));
    const scheme = /^https?:\/\//i.test(link);
    total += scheme ? X_URL_WEIGHT : Math.max(X_URL_WEIGHT, plainWeight(link));
    total += plainWeight(tail);
    last = match.index! + raw.length;
  }
  return total + plainWeight(value.slice(last));
}

/** True when the text holds something X would turn into a link (a post with a link is billed at a higher rate). */
export function xHasLink(text: string): boolean {
  return [...text.normalize('NFC').matchAll(LINK)].length > 0;
}

/** The post text is the title and description together, as on the other networks. */
export function xPostText(title: string, description?: string | null): string {
  return socialCaption(title, description);
}

export function xTextProblem(title: string, description?: string | null): boolean {
  return xWeightedLength(xPostText(title, description)) > X_TEXT_LIMIT;
}

/** Billable requests sent during one delivery step: media upload routes and post creation. */
export interface XMeter { media: number; create: number; read: number }
export const newMeter = (): XMeter => ({ media: 0, create: 0, read: 0 });

/** Why X refused, reduced to a fixed vocabulary; the answer's text never leaves this module. */
export type XRefusal = 'credits' | 'duplicate' | 'video_too_long' | 'rate_limit' | null;

/**
 * A definite HTTP answer from X. The message holds only the route template, the status and the refusal kind:
 * X error details can quote the request.
 */
export class XApiError extends Error {
  constructor(readonly status: number, readonly refusal: XRefusal, readonly step: string, readonly retryAt: number | null = null) {
    super(`X ${step} returned HTTP ${status}${refusal ? ` (${refusal})` : ''}`);
    this.name = 'XApiError';
  }
}

/**
 * Reads a refusal. Documented shapes: { type, title, detail } problems and { errors: [...] } lists
 * (https://docs.x.com/x-api/fundamentals/response-codes-and-errors). 429 carries x-rate-limit-reset (Unix seconds).
 * Payment problems are not documented in detail: HTTP 402, any problem that mentions credits, a usage-capped problem
 * (spending limit) or a client-forbidden / client-not-enrolled problem (the app is not on a paid package) all mean the
 * app account cannot pay, which is not the person's fault.
 */
export async function xRefusal(response: Response, step: string): Promise<XApiError> {
  const body = await response.json().catch(() => null) as Record<string, unknown> | null;
  const problems = [body, ...(Array.isArray(body?.errors) ? body.errors as Record<string, unknown>[] : [])]
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object');
  const field = (name: string) => problems.map(p => typeof p[name] === 'string' ? p[name] as string : '').join(' ');
  const kinds = `${field('type')} ${field('reason')} ${field('title')}`;
  const text = `${kinds} ${field('detail')} ${field('message')}`;
  const status = response.status;
  let refusal: XRefusal = null;
  let retryAt: number | null = null;
  if (status === 402 || /credit/i.test(text) || /usage-capped|client-forbidden|client-not-enrolled/i.test(kinds)) refusal = 'credits';
  else if (status === 429) {
    refusal = 'rate_limit';
    const reset = Number(response.headers.get('x-rate-limit-reset'));
    retryAt = Number.isFinite(reset) && reset > 0 ? reset * 1000 : null;
  } else if (status === 403 && /duplicate/i.test(text)) refusal = 'duplicate';
  else if (status === 403 && /video longer than|video.{0,40}(too long|duration)/i.test(text)) refusal = 'video_too_long';
  return new XApiError(status, refusal, step, retryAt);
}

/** One X session for a delivery step: the token, a single renewal on 401 and the request meter. */
export interface XSession {
  token: string;
  meter: XMeter;
  /** Renews the access token once; null after it has been used. */
  renew: (() => Promise<string>) | null;
  fetcher?: typeof fetch;
}

/** Sends one request with the user token; a 401 renews the token once and sends the same request again. */
export async function xRequest(session: XSession, kind: keyof XMeter, step: string, url: string, init: RequestInit & { timeout: number }) {
  for (;;) {
    session.meter[kind]++;
    const { timeout, ...rest } = init;
    const response = await (session.fetcher ?? fetch)(url, {
      ...rest, redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { ...(rest.headers as Record<string, string> | undefined), Authorization: 'Bearer ' + session.token },
    });
    if (response.ok) return response;
    if (response.status === 401 && session.renew) {
      const renew = session.renew;
      session.renew = null;
      await response.body?.cancel().catch(() => undefined);
      session.token = await renew();
      continue;
    }
    throw await xRefusal(response, step);
  }
}

export interface XProcessing { state: 'pending' | 'in_progress' | 'succeeded' | 'failed'; checkAfterSecs: number }

function mediaId(raw: unknown): string {
  if (typeof raw !== 'string' || !/^[0-9]{1,19}$/.test(raw)) throw new XApiError(200, null, 'media id');
  return raw;
}

function processing(raw: unknown): XProcessing | null {
  if (!raw || typeof raw !== 'object') return null;
  const info = raw as { state?: unknown; check_after_secs?: unknown };
  const state = ['pending', 'in_progress', 'succeeded', 'failed'].includes(String(info.state)) ? info.state as XProcessing['state'] : 'pending';
  const wait = typeof info.check_after_secs === 'number' && Number.isFinite(info.check_after_secs) ? info.check_after_secs : 5;
  return { state, checkAfterSecs: Math.min(Math.max(Math.ceil(wait), 1), 3600) };
}

/**
 * Initialize, append each segment, finalize. Nothing is published by these requests: an upload that fails half way
 * leaves only an unused media id that X expires (expires_after_secs).
 */
export async function xUploadVideo(session: XSession, video: Blob, mimeType: string) {
  const init = await xRequest(session, 'media', '/2/media/upload/initialize', X_API + 'media/upload/initialize', {
    method: 'POST', timeout: 30_000, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ media_type: mimeType, total_bytes: video.size, media_category: 'tweet_video' }),
  });
  const started = await init.json().catch(() => null) as { data?: { id?: unknown; expires_after_secs?: unknown } } | null;
  const id = mediaId(started?.data?.id);
  const lifetime = typeof started?.data?.expires_after_secs === 'number' ? started.data.expires_after_secs : 86_400;
  const segments = Math.ceil(video.size / X_CHUNK_BYTES);
  for (let index = 0; index < segments; index++) {
    const form = new FormData();
    form.append('segment_index', String(index));
    form.append('media', video.slice(index * X_CHUNK_BYTES, (index + 1) * X_CHUNK_BYTES, 'application/octet-stream'), 'segment');
    const appended = await xRequest(session, 'media', '/2/media/upload/{id}/append', `${X_API}media/upload/${id}/append`, {
      method: 'POST', timeout: 120_000, body: form,
    });
    await appended.body?.cancel().catch(() => undefined);
  }
  const finalize = await xRequest(session, 'media', '/2/media/upload/{id}/finalize', `${X_API}media/upload/${id}/finalize`, {
    method: 'POST', timeout: 60_000,
  });
  const done = await finalize.json().catch(() => null) as { data?: { id?: unknown; processing_info?: unknown } } | null;
  if (done?.data?.id !== undefined && mediaId(done.data.id) !== id) throw new XApiError(200, null, '/2/media/upload/{id}/finalize');
  return { mediaId: id, expiresAt: Date.now() + Math.max(lifetime, 60) * 1000, processing: processing(done?.data?.processing_info) };
}

/** Get Media Upload Status. Called no sooner than the check_after_secs X asked for. */
export async function xMediaStatus(session: XSession, id: string): Promise<XProcessing> {
  const url = new URL(X_API + 'media/upload');
  url.search = new URLSearchParams({ command: 'STATUS', media_id: mediaId(id) }).toString();
  const response = await xRequest(session, 'media', '/2/media/upload (STATUS)', url.toString(), { method: 'GET', timeout: 20_000 });
  const body = await response.json().catch(() => null) as { data?: { processing_info?: unknown } } | null;
  // No processing_info means the media is ready to use.
  return processing(body?.data?.processing_info) ?? { state: 'succeeded', checkAfterSecs: 1 };
}

/** POST /2/tweets with the video. Returns the post id. */
export async function xCreatePost(session: XSession, text: string, id: string): Promise<string> {
  const response = await xRequest(session, 'create', '/2/tweets', X_API + 'tweets', {
    method: 'POST', timeout: 30_000, headers: { 'Content-Type': 'application/json' },
    // text is optional with media: a post without a title and description is the video alone.
    body: JSON.stringify({ ...(text ? { text } : {}), media: { media_ids: [mediaId(id)] } }),
  });
  const body = await response.json().catch(() => null) as { data?: { id?: unknown } } | null;
  const postId = body?.data?.id;
  if (typeof postId !== 'string' || !/^[0-9]{1,19}$/.test(postId)) throw new XApiError(response.status, null, '/2/tweets answer');
  return postId;
}

export function xPostUrl(username: string | null | undefined, postId: string): string {
  // x.com/i/web/status/<id> opens any post; the handle form is nicer when the channel name holds it.
  const handle = username?.replace(/^@/, '');
  return handle && /^[A-Za-z0-9_]{1,15}$/.test(handle) ? `https://x.com/${handle}/status/${postId}` : `https://x.com/i/web/status/${postId}`;
}
