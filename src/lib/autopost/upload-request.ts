import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { fail, ok } from './http';
import { MAX_VIDEO_BYTES, MediaError, mediaUrl, storeVideo } from './media';
import { isStorageFull } from './media-space';

const log = createLogger('autopost-upload');

export async function uploadVideoRequest(req: Request, userId: string) {
  const limit = await rateLimit({ identifier: `autopost:upload:${userId}`, limit: 60, window: 3600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Too many uploads in an hour');
  const length = Number(req.headers.get('content-length'));
  if (length > MAX_VIDEO_BYTES) {
    return fail(413, 'too_large', 'The file is larger than 2 GB');
  }
  if (!req.body) return fail(400, 'empty', 'No file in the request');

  try {
    const stored = await storeVideo(userId, req.body, Number.isSafeInteger(length) && length > 0 ? length : undefined);
    return ok({
      fileId: stored.fileId,
      size: stored.size,
      durationSec: stored.durationSec,
      thumbnailUrl: stored.hasThumb ? mediaUrl(userId, stored.fileId, 'thumb') : null,
    }, 201);
  } catch (error) {
    if (isStorageFull(error)) {
      log.warn('Media upload deferred for insufficient space', { requestedMiB: length > 0 ? Math.ceil(length / 1048576) : null });
      return fail(507, 'storage_full', 'There is not enough space for this upload. Please try again later.');
    }
    if (error instanceof MediaError) {
      const status = error.code === 'too_large' ? 413 : error.code === 'not_video' ? 415 : 400;
      return fail(status, error.code, error.message);
    }
    log.error('Upload failed', { error: error instanceof Error ? error.message : String(error) });
    return fail(500, 'server_error', 'Could not save the file');
  }
}
