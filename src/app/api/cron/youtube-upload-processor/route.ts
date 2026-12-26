import { openEditorMedia } from '@/lib/autopost/editor-media';
import { editableEditorProject } from '@/lib/autopost/editor-clip';
import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';
import { env } from '@/lib/env';
import { API_ENDPOINTS } from '@/lib/constants';
import { deliverWebhooks } from '@/server/routers/webhook';
import type { Prisma, PrismaClient, UploadJob } from '@prisma/client';
import crypto from 'crypto';
import { releaseCompletedMedia } from '@/lib/autopost/release-media';
import { openLocalMedia } from '@/lib/autopost/media';
import { AUTOPOST_REF, classifyError, deferForQuota, isDailyQuotaError, metaOf } from '@/lib/autopost/service';
import { youtubeUploadStatus } from '@/lib/autopost/youtube-options';
import { readYouTubePublication } from '@/lib/autopost/youtube-publication';
import { processSocialQueue } from '@/lib/autopost/social/worker';
import { recordPushEvent, runPushTick } from '@/lib/autopost/push/service';
import { fetchPublicUrl } from '@/lib/ssrf';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // 5 minutes — chunked upload may take a while

const log = createLogger('worker-upload');

/**
 * Record a worker breadcrumb + capture exception to Sentry. Tagged
 * with worker.youtube-upload-processor and the failing jobId so we
 * can filter production errors by job/user/retry.
 */
function captureWorkerError(
  err: Error | string,
  context: {
    jobId?: string;
    userId?: string;
    retryCount?: number;
    operation?: string;
  },
) {
  const error = typeof err === 'string' ? new Error(err) : err;
  Sentry.withScope((scope) => {
    scope.setTag('worker', 'youtube-upload-processor');
    if (context.jobId) scope.setTag('jobId', context.jobId);
    if (context.userId) scope.setUser({ id: context.userId });
    if (context.retryCount !== undefined) scope.setExtra('retryCount', context.retryCount);
    if (context.operation) scope.setTag('operation', context.operation);
    Sentry.captureException(error);
  });
}

/**
 * YouTube resumable upload worker.
 *
 * Triggered by cron every minute via:
 *   * * * * * curl -sf 'http://localhost:3000/api/cron/youtube-upload-processor?key=$CRON_SECRET' > /dev/null 2>&1
 *
 * Picks QUEUED jobs (where scheduledAt is null or in the past), atomically
 * claims them to prevent double-processing, fetches video bytes from
 * videoUrl, performs YouTube resumable upload server-side, updates job
 * status, and fires deliverWebhooks() on terminal states.
 *
 * Idempotent — safe to invoke multiple times concurrently; atomic UPDATE
 * with status=QUEUED guard ensures one worker per job.
 */

const MAX_JOBS_PER_TICK = 5;
const MAX_RETRIES = 3;
const FETCH_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 180_000; // 3 minutes for the PUT
const VERIFY_INTERVAL_MS = 60_000;
const VERIFY_DEADLINE_MS = 24 * 60 * 60_000;

async function getYouTubeToken(userId: string, db: PrismaClient, channelId?: string, verifyFallback = false): Promise<string> {
  const select = { id: true, access_token: true, refresh_token: true, expires_at: true } as const;
  // A channel connected through /api/v1/auth/youtube/start has its own
  // Google account row keyed by the channel id: with several channels per
  // user, the upload must use the token of the target channel.
  const channelAccount = channelId
    ? await db.account.findFirst({ where: { userId, provider: 'google', providerAccountId: channelId }, select })
    : null;
  const account = channelAccount ??
    (await db.account.findFirst({
      where: { userId, provider: 'google' },
      select,
      orderBy: { expires_at: 'desc' },
    }));
  if (!account?.access_token) {
    throw new Error('YouTube account not connected');
  }
  let accessToken = account.access_token;
  // Refresh if expired (or about to, so a long upload does not start with a dying token)
  if (account.expires_at && account.expires_at * 1000 < Date.now() + 60_000 && account.refresh_token) {
    const res = await fetch(API_ENDPOINTS.GOOGLE_OAUTH_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.AUTH_GOOGLE_ID,
        client_secret: env.AUTH_GOOGLE_SECRET,
        refresh_token: account.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
    if (!res.ok) throw new Error(`Token refresh failed: HTTP ${res.status}`);
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw new Error('Token refresh returned no access_token');
    const expiresIn = typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 3600;
    await db.account.update({
      where: { id: account.id },
      data: { access_token: data.access_token, expires_at: Math.floor(Date.now() / 1000) + expiresIn },
    });
    accessToken = data.access_token;
  }
  if (verifyFallback && channelId && !channelAccount) {
    const endpoint = new URL(API_ENDPOINTS.YOUTUBE_CHANNELS);
    endpoint.searchParams.set('part', 'id');
    endpoint.searchParams.set('mine', 'true');
    const response = await fetchWithTimeout(endpoint.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error',
    }, FETCH_TIMEOUT_MS);
    if (!response.ok) throw new Error(`YouTube channel verification failed: HTTP ${response.status}`);
    const data = (await response.json()) as { items?: { id?: string }[] };
    if (data.items?.length !== 1 || data.items[0]?.id !== channelId) {
      throw new Error('YouTube account not connected to the selected channel');
    }
  }
  return accessToken;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(id);
  }
}

interface YouTubeUploadResponse {
  id: string;
  kind: string;
  snippet?: { title: string; channelId: string };
  status?: { uploadStatus: string };
}

// Keep structured API reasons available to the scheduler even after long human-readable messages.
async function youTubeErrorDetail(response: Response): Promise<string> {
  const body = await response.text().catch(() => '');
  try {
    const errors: unknown = JSON.parse(body)?.error?.errors;
    if (Array.isArray(errors)) {
      const reasons: string[] = [];
      for (const item of errors) {
        const reason = item?.reason;
        if (typeof reason === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(reason)) reasons.push(reason);
      }
      if (reasons.length) return reasons.find(isDailyQuotaError) ?? reasons.join(', ').slice(0, 200);
    }
  } catch {
    // Some upstream errors arrive as plain text.
  }
  return body.slice(0, 200);
}

async function processJob(job: UploadJob): Promise<{ ok: true; videoId: string } | { ok: false; error: string; retriable: boolean }> {
  let render: Awaited<ReturnType<typeof openEditorMedia>> | undefined;
  try {
    const fromApp = job.consumerRef === AUTOPOST_REF;
    if (fromApp && job.youtubeVideoId) return { ok: true, videoId: job.youtubeVideoId };

    // Videos of the autopost app live on our media disk: check the file
    // before a YouTube upload session is opened.
    const local = await openLocalMedia(job.videoUrl);
    if (local === 'missing') {
      return { ok: false, error: 'Source video fetch failed: the media file is missing', retriable: false };
    }

    const token = await getYouTubeToken(job.userId, db, job.channelId, fromApp);
    if (metaOf(job).editorClip) render = await openEditorMedia(job.videoUrl);

    // Step 1: POST metadata → get YouTube's resumable session URL
    const status = youtubeUploadStatus({ visibility: job.privacyStatus, scheduledAt: job.scheduledAt,
      fromApp, madeForKids: metaOf(job).madeForKids });
    const metadataRes = await fetchWithTimeout(
      `${API_ENDPOINTS.YOUTUBE_UPLOAD}?uploadType=resumable&part=snippet,status`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: {
            title: job.title,
            description: job.description ?? undefined,
            tags: job.tags.length > 0 ? job.tags : undefined,
          },
          status,
        }),
      },
      FETCH_TIMEOUT_MS,
    );

    if (!metadataRes.ok) {
      const detail = await youTubeErrorDetail(metadataRes);
      const retriable = metadataRes.status >= 500 || metadataRes.status === 429;
      return { ok: false, error: `Metadata POST failed: HTTP ${metadataRes.status} ${detail}`, retriable };
    }

    const uploadUrl = metadataRes.headers.get('location');
    if (!uploadUrl) {
      return { ok: false, error: 'YouTube did not return upload location', retriable: true };
    }

    const session = new URL(uploadUrl);
    if (!['https://www.googleapis.com', 'https://youtube.googleapis.com', 'https://upload.youtube.com'].includes(session.origin)
      || session.username || session.password) {
      return { ok: false, error: 'Unexpected YouTube upload destination', retriable: false };
    }

    // Step 2: Probe source for size (HEAD), then fetch (GET)
    let knownSize: number | null = null;
    let contentType = 'video/*';
    let sourceBody: ReadableStream<Uint8Array> | null;
    if (local) {
      knownSize = local.size;
      contentType = local.contentType;
      sourceBody = local.open();
    } else if (render) {
      knownSize = render.size;
      contentType = render.contentType;
      sourceBody = render.stream;
    } else {
      const parsePositiveLength = (raw: string | null): number | null => {
        if (!raw || !/^\d+$/.test(raw.trim())) return null;
        const n = Number(raw.trim());
        return Number.isSafeInteger(n) && n > 0 ? n : null;
      };

      const headRes = await fetchPublicUrl(job.videoUrl, { method: 'HEAD' }, FETCH_TIMEOUT_MS).catch(() => null);
      if (headRes && headRes.ok) {
        knownSize = parsePositiveLength(headRes.headers.get('content-length'));
        contentType = headRes.headers.get('content-type') ?? contentType;
      }

      const videoRes = await fetchPublicUrl(job.videoUrl, { method: 'GET' }, UPLOAD_TIMEOUT_MS);
      if (!videoRes.ok) {
        return { ok: false, error: `Source video fetch failed: HTTP ${videoRes.status}`, retriable: videoRes.status >= 500 };
      }
      // If HEAD didn't yield size, try Content-Length from GET response
      if (knownSize === null) {
        knownSize = parsePositiveLength(videoRes.headers.get('content-length'));
      }
      const getContentType = videoRes.headers.get('content-type');
      if (getContentType && contentType === 'video/*') {
        contentType = getContentType;
      }
      sourceBody = videoRes.body;
    }

    // Decide path: single PUT for small known-size, chunked for large/unknown.
    // 50 MB threshold matches YouTube's recommendation for multi-part uploads.
    const SMALL_THRESHOLD = 50 * 1024 * 1024;

    if (knownSize !== null && knownSize <= SMALL_THRESHOLD) {
      // Fast path — single PUT (existing behaviour, preserves the original
      // codepath that has been working in production)
      const putRes = await fetchWithTimeout(
        uploadUrl,
        {
          method: 'PUT', redirect: 'error',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': contentType,
            'Content-Length': String(knownSize),
          },
          body: sourceBody ?? undefined,
          // @ts-expect-error — duplex is required for streaming bodies in Node 18+
          duplex: 'half',
        },
        UPLOAD_TIMEOUT_MS,
      );

      if (!putRes.ok) {
        const detail = await youTubeErrorDetail(putRes);
        return {
          ok: false,
          error: `Video PUT failed: HTTP ${putRes.status} ${detail}`,
          retriable: putRes.status >= 500,
        };
      }

      const result = (await putRes.json().catch(() => ({}))) as YouTubeUploadResponse;
      if (!result.id) {
        return {
          ok: false,
          error: fromApp ? 'unknown_delivery: YouTube accepted the upload but returned no video ID' : 'YouTube did not return a video ID',
          retriable: !fromApp,
        };
      }
      return { ok: true, videoId: result.id };
    }

    // Slow path — chunked PUT with Content-Range. Resilient to slow/unstable
    // networks because each 8MB chunk is its own request with its own timeout.
    // YouTube returns 308 Resume Incomplete after each non-final chunk, and
    // the final chunk yields 200/201 with the video metadata.
    if (!sourceBody) {
      return { ok: false, error: 'Source response has no body to stream', retriable: false };
    }
    const result = await uploadChunked({
      uploadUrl, token,
      sourceStream: sourceBody,
      contentType,
      totalSize: knownSize, // may be null — pass through
      onProgress: async (offset) => {
        // Best-effort progress update — fire-and-forget, never block PUTs
        if (knownSize && knownSize > 0) {
          const pct = Math.min(100, Math.round((offset / knownSize) * 100));
          db.uploadJob.update({
            where: { id: job.id },
            data: { uploadProgress: pct },
            select: { id: true },
          }).catch(() => { /* non-critical */ });
        }
      },
    });
    if (fromApp && !result.ok && result.error === 'YouTube did not return a video ID on final chunk') {
      return { ok: false, error: 'unknown_delivery: YouTube accepted the upload but returned no video ID', retriable: false };
    }
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Network errors are usually retriable
    const retriable = msg.includes('aborted') || msg.includes('ECONNRESET') || msg.includes('ETIMEDOUT');
    return { ok: false, error: msg, retriable };
  } finally {
    await render?.close();
  }
}

/**
 * Chunked resumable PUT to a YouTube upload session.
 *
 * Reads source bytes in CHUNK_SIZE pieces, sends each as a Content-Range
 * PUT, and stitches the offsets. For known-size uploads we send the
 * proper "bytes a-b/total" header. For unknown-size we send "bytes a-b/*"
 * and only set the total on the final chunk.
 *
 * Retries each chunk PUT up to 3 times on 5xx / network errors before
 * giving up. Reports `onProgress` after each successful chunk.
 */
const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB — YouTube best practice multiple of 256KB
const CHUNK_MAX_RETRIES = 3;
const CHUNK_TIMEOUT_MS = 90_000; // 90s per chunk

async function uploadChunked(opts: {
  uploadUrl: string;
  token: string;
  sourceStream: ReadableStream<Uint8Array>;
  contentType: string;
  totalSize: number | null;
  onProgress?: (offset: number) => void | Promise<void>;
}): Promise<{ ok: true; videoId: string } | { ok: false; error: string; retriable: boolean }> {
  const reader = opts.sourceStream.getReader();
  const pending: Uint8Array[] = [];
  let pendingHead = 0;
  let pendingOffset = 0;
  let pendingBytes = 0;
  let offset = 0;
  let receivedEof = false;

  // Fill `pending` until it contains at least CHUNK_SIZE bytes or stream
  // ends, then assemble once in O(N) time/memory (eliminates O(N^2) copies).
  async function readChunk(): Promise<{ chunk: Uint8Array; eof: boolean }> {
    while (pendingBytes < CHUNK_SIZE && !receivedEof) {
      const { value, done } = await reader.read();
      if (done) {
        receivedEof = true;
        break;
      }
      if (value && value.length > 0) {
        pending.push(value);
        pendingBytes += value.length;
      }
    }
    const chunkSize = Math.min(CHUNK_SIZE, pendingBytes);
    const chunk = new Uint8Array(chunkSize);
    let written = 0;
    while (written < chunkSize) {
      const cur = pending[pendingHead]!;
      const avail = cur.length - pendingOffset;
      const take = Math.min(avail, chunkSize - written);
      chunk.set(cur.subarray(pendingOffset, pendingOffset + take), written);
      written += take;
      pendingOffset += take;
      if (pendingOffset === cur.length) {
        // Release reference to consumed chunk immediately for prompt GC.
        (pending as Array<Uint8Array | undefined>)[pendingHead] = undefined;
        pendingHead++;
        pendingOffset = 0;
      }
    }
    pendingBytes -= chunkSize;
    if (pendingHead === pending.length) {
      pending.length = 0;
      pendingHead = 0;
    } else if (pendingHead > 32) {
      pending.splice(0, pendingHead);
      pendingHead = 0;
    }
    return { chunk, eof: receivedEof && pendingBytes === 0 };
  }

  try {
  while (true) {
    const { chunk, eof } = await readChunk();

    if (chunk.length === 0 && !eof) {
      // Shouldn't happen — bail to avoid infinite loop
      return { ok: false, error: 'Source stream stalled (read returned 0 bytes mid-stream)', retriable: true };
    }
    if (chunk.length === 0 && eof) {
      // Stream ended exactly on a chunk boundary; finalize with empty body
      // by sending a 0-byte Content-Range on the trailing position.
      // YouTube requires the final PUT to include the total size.
      const finalRange = `bytes */${offset}`;
      const finalRes = await fetchWithTimeout(
        opts.uploadUrl,
        {
          method: 'PUT', redirect: 'error',
            headers: { Authorization: `Bearer ${opts.token}`,
            'Content-Type': opts.contentType,
            'Content-Length': '0',
            'Content-Range': finalRange,
          },
        },
        CHUNK_TIMEOUT_MS,
      );
      return parseFinalResponse(finalRes, offset);
    }

    const start = offset;
    const end = offset + chunk.length - 1;
    // Range header. If we know the total, use it; else `*` until the last chunk.
    const totalStr =
      opts.totalSize !== null
        ? String(opts.totalSize)
        : eof
          ? String(offset + chunk.length)
          : '*';
    const rangeHeader = `bytes ${start}-${end}/${totalStr}`;

    // Retry the chunk up to CHUNK_MAX_RETRIES on 5xx / network errors
    let lastError = '';
    let chunkRes: Response | null = null;
    for (let attempt = 0; attempt <= CHUNK_MAX_RETRIES; attempt++) {
      try {
        chunkRes = await fetchWithTimeout(
          opts.uploadUrl,
          {
            method: 'PUT', redirect: 'error',
            headers: { Authorization: `Bearer ${opts.token}`,
              'Content-Type': opts.contentType,
              'Content-Length': String(chunk.length),
              'Content-Range': rangeHeader,
            },
            // Cast to ArrayBuffer view — fetch accepts BufferSource, of
            // which Uint8Array<ArrayBuffer> is a member. TS lib types
            // generic'd this on ArrayBufferLike which fetch refuses.
            body: (chunk.byteOffset === 0 && chunk.byteLength === chunk.buffer.byteLength ? chunk.buffer : chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength)) as ArrayBuffer,
          },
          CHUNK_TIMEOUT_MS,
        );
        // 308 Resume Incomplete is the expected response for non-final chunks
        if (chunkRes.status === 308 || chunkRes.ok) break;
        if (chunkRes.status < 500) {
          // 4xx — not retriable
          const detail = await youTubeErrorDetail(chunkRes);
          return {
            ok: false,
            error: `Chunked PUT failed: HTTP ${chunkRes.status} at offset ${start}: ${detail}`,
            retriable: false,
          };
        }
        lastError = `HTTP ${chunkRes.status}`;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
      if (attempt < CHUNK_MAX_RETRIES) {
        // Backoff schedule: 2s, 3s, 5s (formula: 2^attempt + 1 seconds)
        await new Promise((r) => setTimeout(r, (2 ** attempt) * 1000 + 1000));
      }
    }

    if (!chunkRes || (!chunkRes.ok && chunkRes.status !== 308)) {
      return {
        ok: false,
        error: `Chunked PUT exhausted retries at offset ${start} — ${lastError}`,
        retriable: true,
      };
    }

    offset += chunk.length;
    if (opts.onProgress) {
      await opts.onProgress(offset);
    }

    // If the final chunk: YouTube returns 200/201 with video metadata
    if (eof || chunkRes.ok) {
      return parseFinalResponse(chunkRes, offset);
    }
    // Otherwise loop — next iteration reads next 8MB
  }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

async function parseFinalResponse(
  res: Response,
  totalUploaded: number,
): Promise<{ ok: true; videoId: string } | { ok: false; error: string; retriable: boolean }> {
  if (!res.ok) {
    const detail = await youTubeErrorDetail(res);
    return {
      ok: false,
      error: `Final chunk failed after ${totalUploaded} bytes: HTTP ${res.status} ${detail}`,
      retriable: res.status >= 500,
    };
  }
  const result = (await res.json().catch(() => ({}))) as YouTubeUploadResponse;
  if (!result.id) {
    return { ok: false, error: 'YouTube did not return a video ID on final chunk', retriable: true };
  }
  return { ok: true, videoId: result.id };
}

export async function GET(request: Request) {
  return handleRequest(request);
}
export async function POST(request: Request) {
  return handleRequest(request);
}

async function completeYouTubeJob(job: UploadJob, workerId: string, videoId: string) {
  const clip = metaOf(job).editorClip;
  const complete = (client: Pick<Prisma.TransactionClient,'uploadJob'>) => client.uploadJob.updateMany({
    where: { id: job.id, status: 'UPLOADING', lockedBy: workerId },
    data: { status: 'COMPLETED', youtubeVideoId: videoId, completedAt: new Date(), uploadProgress: 100,
      errorMessage: null, lockedBy: null, lockedAt: null },
  });
  const updated = clip && job.consumerRef === AUTOPOST_REF
    ? await db.$transaction(async tx => {
        const changed = await complete(tx);
        if (changed.count) {
          // Only the complete, still-current single-scene project inherits publication.
          await tx.project.updateMany({where: {
            id: clip.projectId, ...editableEditorProject(job.userId), status: { not: 'RENDERING' },
            scenes: {some: {id:clip.sceneId, status:'READY', videoUrl:clip.relativeSource ?? job.videoUrl},every: {id:clip.sceneId}},
          },data: {status:'PUBLISHED'}});
        }
        return changed;
      })
    : await complete(db);
  if (!updated.count) return;
  void recordPushEvent(job, 'published');
  if (job.consumerRef === AUTOPOST_REF && !clip) await releaseCompletedMedia(job).catch(() => undefined);
  void deliverWebhooks(job.userId, 'job.completed', {
    jobId: job.id, youtubeVideoId: videoId, channelId: job.channelId, title: job.title,
  });
}

async function verifyAcceptedYouTubeJobs(workerId: string) {
  const now = new Date();
  const eligible: Prisma.UploadJobWhereInput = {
    targetPlatform: 'YOUTUBE',
    consumerRef: AUTOPOST_REF,
    status: 'UPLOADING',
    youtubeVideoId: { not: null },
    OR: [{ lockedAt: null }, { lockedAt: { lte: new Date(now.getTime() - VERIFY_INTERVAL_MS) } }],
  };
  const jobs = await db.uploadJob.findMany({
    where: eligible,
    orderBy: { lockedAt: { sort: 'asc', nulls: 'first' } },
    take: MAX_JOBS_PER_TICK,
  });
  const results = await Promise.allSettled(jobs.map(async job => {
    const videoId = job.youtubeVideoId;
    if (!videoId) return;
    const startedAt = job.startedAt ?? now;
    const claim = await db.uploadJob.updateMany({
      where: { ...eligible, id: job.id },
      data: { lockedBy: workerId, lockedAt: now, startedAt },
    });
    if (!claim.count) return;
    const observation = await getYouTubeToken(job.userId, db, job.channelId, true)
      .then(token => readYouTubePublication({ videoId, channelId: job.channelId, visibility: job.privacyStatus, token }))
      .catch(() => null);
    if (observation?.state === 'published') {
      await completeYouTubeJob(job, workerId, videoId);
      return;
    }

    const reason = observation?.state === 'needs_check'
      ? observation.reason
      : now.getTime() - startedAt.getTime() >= VERIFY_DEADLINE_MS ? 'timeout' : null;
    const messages = {
      channel: 'YouTube returned an unexpected channel',
      visibility: 'YouTube returned a different visibility than requested',
      rejected: 'YouTube did not accept the video after processing',
      timeout: 'YouTube did not confirm publication before the verification deadline',
    };
    const errorMessage = reason ? `unknown_delivery: ${messages[reason]}` : null;
    const update = await db.uploadJob.updateMany({
      where: { id: job.id, status: 'UPLOADING', lockedBy: workerId },
      data: errorMessage
        ? { status: 'FAILED', errorMessage, completedAt: now, lockedBy: null, lockedAt: null }
        : { lockedBy: null },
    });
    if (update.count && errorMessage) {
      void recordPushEvent(job, 'failed', errorMessage);
      void deliverWebhooks(job.userId, 'job.failed', { jobId: job.id, channelId: job.channelId, error: errorMessage });
    }
  }));
  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected') {
      captureWorkerError('Could not update YouTube publication verification', {
        jobId: jobs[index]?.id, operation: 'youtube-verification',
      });
    }
  }
  return { checked: results.filter(result => result.status === 'fulfilled').length };
}

async function handleRequest(request: Request) {
  // Auth: either Authorization: Bearer <CRON_SECRET> OR ?key=<CRON_SECRET>
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  const url = new URL(request.url);
  const queryKey = url.searchParams.get('key');
  const authHeader = request.headers.get('authorization');
  if (queryKey !== cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const workerId = crypto.randomUUID();
  const startedAt = Date.now();
  const socialWork = processSocialQueue().catch(() => ({ processed: 0, failed: true }));
  const verification = verifyAcceptedYouTubeJobs(workerId).catch(() => ({ checked: 0, failed: true }));
  // Phone notifications of the app: send what waited the coalescing window, receipts, stock check.
  const push = runPushTick().catch(() => ({ failed: true }));

  // Recheck the schedule atomically: the owner can move a listed job back to stock.
  const eligible: Prisma.UploadJobWhereInput = {
    targetPlatform: 'YOUTUBE',
    status: 'QUEUED',
    OR: [
      { scheduledAt: null, OR: [{ consumerRef: null }, { consumerRef: { not: AUTOPOST_REF } }] },
      { scheduledAt: { lte: new Date() } },
    ],
  };
  const candidates = await db.uploadJob.findMany({
    where: eligible,
    select: { id: true },
    take: MAX_JOBS_PER_TICK,
    orderBy: { createdAt: 'asc' },
  });

  const claimNow = new Date();
  const claimedMaybe = await Promise.all(
    candidates.map(async (c) => {
      const claim = await db.uploadJob.updateMany({
        where: { ...eligible, id: c.id },
        data: {
          status: 'UPLOADING',
          startedAt: claimNow,
          lockedBy: workerId,
          lockedAt: claimNow,
        },
      });
      if (claim.count !== 1) return null;
      return db.uploadJob.findUnique({ where: { id: c.id } });
    }),
  );
  const claimed = claimedMaybe.filter((j): j is UploadJob => j !== null);

  if (claimed.length === 0) {
    return NextResponse.json({
      processed: 0, social: await socialWork, youtubeVerification: await verification, push: await push, workerId, durationMs: Date.now() - startedAt,
    });
  }

  log.info('Worker tick claiming jobs', { workerId, count: claimed.length });

  // Step 2: Process claimed jobs in parallel
  const results = await Promise.allSettled(
    claimed.map(async (job) => {
      const result = await processJob(job);
      if (result.ok) {
        if (job.consumerRef === AUTOPOST_REF) {
          await db.uploadJob.updateMany({
            where: { id: job.id, status: 'UPLOADING', lockedBy: workerId },
            data: { youtubeVideoId: result.videoId, uploadProgress: 100, errorMessage: null, lockedBy: null, lockedAt: null },
          });
          return { id: job.id, status: 'verifying' as const, videoId: result.videoId };
        }
        await completeYouTubeJob(job, workerId, result.videoId);
        return { id: job.id, status: 'completed' as const, videoId: result.videoId };
      } else {
        // YouTube daily limit (project or channel): videos of the autopost app
        // wait for the reset in the next free slot instead of failing.
        if (
          job.consumerRef === AUTOPOST_REF &&
          isDailyQuotaError(result.error) &&
          (await deferForQuota(job, result.error).catch(() => false))
        ) {
          return { id: job.id, status: 'requeued' as const, error: result.error };
        }
        const nextRetryCount = job.retryCount + 1;
        const isRetriable = result.retriable && nextRetryCount < MAX_RETRIES;
        const changed = await db.uploadJob.updateMany({
          where: { id: job.id, status: 'UPLOADING', lockedBy: workerId, retryCount: job.retryCount },
          data: {
            status: isRetriable ? 'QUEUED' : 'FAILED',
            errorMessage: result.error.slice(0, 1000),
            retryCount: nextRetryCount,
            startedAt: null,
            lockedBy: null,
            lockedAt: null,
            ...(isRetriable ? {} : { completedAt: new Date() }),
          },
        });
        if (!changed.count) return { id: job.id, status: 'superseded' as const };
        if (!isRetriable && job.consumerRef === AUTOPOST_REF && classifyError(result.error) === 'auth') {
          // The app shows the channel as disconnected until it is connected again.
          await db.autopostChannel
            .updateMany({ where: { channelId: job.channelId }, data: { connectionLostAt: new Date() } })
            .catch(() => undefined);
        }
        if (!isRetriable) {
          // Permanent failure — capture to Sentry for ops alerting.
          // Retriable failures are NOT sent (would be noisy — single
          // retry-then-success is normal at scale).
          captureWorkerError(result.error, {
            jobId: job.id,
            userId: job.userId,
            retryCount: nextRetryCount,
            operation: 'youtube-upload',
          });
          deliverWebhooks(job.userId, 'job.failed', {
            jobId: job.id,
            error: result.error,
            channelId: job.channelId,
          });
          void recordPushEvent(job, 'failed', result.error);
        }
        return { id: job.id, status: isRetriable ? ('requeued' as const) : ('failed' as const), error: result.error };
      }
    }),
  );

  const crashCleanups: Array<Promise<unknown>> = [];
  const summary = results.reduce(
    (acc, r, i) => {
      if (r.status === 'fulfilled') {
        if (r.value.status === 'completed') acc.completed++;
        else if (r.value.status === 'failed') acc.failed++;
        else if (r.value.status === 'verifying') acc.verifying++;
        else if (r.value.status === 'requeued') acc.requeued++;
      } else {
        acc.crashed++;
        // Sentry capture for uncaught crashes (rare — processJob has its
        // own try/catch, so this only fires if something throws in the
        // Prisma update or webhook delivery section).
        const failedJob = claimed[i];
        captureWorkerError(
          r.reason instanceof Error ? r.reason : new Error(String(r.reason)),
          {
            jobId: failedJob?.id,
            userId: failedJob?.userId,
            operation: 'worker-tick-crash',
          },
        );
        // Release the lock + flip to FAILED and await completion before returning
        // so the job never hangs in UPLOADING forever.
        if (failedJob) {
          crashCleanups.push(
            db.uploadJob
              .updateMany({
                where: { id: failedJob.id, status: 'UPLOADING', lockedBy: workerId },
                data: {
                  status: 'FAILED',
                  errorMessage: failedJob.consumerRef === AUTOPOST_REF
                    ? 'unknown_delivery: Worker stopped before confirming the upload result'
                    : 'Worker crashed during job processing',
                  completedAt: new Date(),
                  lockedBy: null,
                  lockedAt: null,
                },
              })
              .then((changed) => {
                if (changed.count) {
                  return recordPushEvent(
                    failedJob,
                    'failed',
                    'unknown_delivery: Worker stopped before confirming the upload result',
                  );
                }
              })
              .catch(() => {
                /* lock release best-effort */
              }),
          );
        }
      }
      return acc;
    },
    { completed: 0, failed: 0, requeued: 0, crashed: 0, verifying: 0 },
  );
  if (crashCleanups.length > 0) {
    await Promise.allSettled(crashCleanups);
  }

  return NextResponse.json({
    processed: claimed.length,
    social: await socialWork,
    youtubeVerification: await verification,
    push: await push,
    workerId,
    durationMs: Date.now() - startedAt,
    ...summary,
  });
}
