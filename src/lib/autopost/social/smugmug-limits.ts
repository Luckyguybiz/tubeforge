/**
 * SmugMug upload limits, checked when a post is created or edited and again before the upload.
 * Videos: up to 20 minutes and 3 GB; h.264 (.mp4), .mov, .avi, most .mpeg, .m4v and .mts are accepted, WebM is not listed
 * (https://www.smugmughelp.com/hc/en-us/articles/18212983748628 and 18212788308116). Photos: JPEG, GIF, PNG and HEIC up
 * to 500 MiB. The title and caption travel in X-Smug-Title and X-Smug-Caption request headers
 * (https://api.smugmug.com/api/v2/doc/reference/upload.html); SmugMug names no length for them, so the caption is kept
 * within 2000 characters to stay well inside common header size limits.
 */
import type { ChannelPlatform } from '@prisma/client';
import { characters } from './caption';
import type { LimitProblem } from './token-limits';

/** "3 GB": counted in decimal bytes so a file at the edge is never refused by SmugMug. */
export const SMUGMUG_VIDEO_BYTES = 3_000_000_000;
export const SMUGMUG_VIDEO_SECONDS = 20 * 60;
/** "500 mebibytes" per photo. */
export const SMUGMUG_PHOTO_BYTES = 500 * 1024 * 1024;
export const SMUGMUG_CAPTION_LIMIT = 2000;

/** File types Auto Post sends to SmugMug, by extension. WebM is missing on purpose: SmugMug does not list it. */
export const SMUGMUG_VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', avi: 'video/x-msvideo', mpg: 'video/mpeg', mpeg: 'video/mpeg', mts: 'video/mp2t',
};
export const SMUGMUG_PHOTO_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', heic: 'image/heic',
};

export function smugmugType(ext: string): { type: string; photo: boolean } | null {
  const key = ext.toLowerCase();
  if (SMUGMUG_VIDEO_TYPES[key]) return { type: SMUGMUG_VIDEO_TYPES[key], photo: false };
  if (SMUGMUG_PHOTO_TYPES[key]) return { type: SMUGMUG_PHOTO_TYPES[key], photo: true };
  return null;
}

/** The description is the image caption; the title has its own header and the 100 character limit of every post. */
export function smugmugTextProblem(platform: ChannelPlatform, description: string | null): LimitProblem | null {
  if (platform !== 'SMUGMUG' || characters(description?.trim() ?? '') <= SMUGMUG_CAPTION_LIMIT) return null;
  return { code: 'caption_too_long', message: `SmugMug captions are limited to ${SMUGMUG_CAPTION_LIMIT} characters`,
    extra: { platform: 'smugmug', max: SMUGMUG_CAPTION_LIMIT } };
}

/** Format, size and length; unknown values are checked again when the post is delivered. */
export function smugmugFileProblem(platform: ChannelPlatform, ext: string | undefined, size: number | null | undefined,
  seconds: number | null | undefined): LimitProblem | null {
  if (platform !== 'SMUGMUG') return null;
  const kind = ext ? smugmugType(ext) : null;
  if (ext && !kind) {
    return { code: 'smugmug_video_format', message: 'SmugMug accepts MP4, MOV, M4V, AVI, MPEG and MTS videos', extra: { platform: 'smugmug' } };
  }
  const maxBytes = kind?.photo ? SMUGMUG_PHOTO_BYTES : SMUGMUG_VIDEO_BYTES;
  if (typeof size === 'number' && size > maxBytes) {
    return { code: 'smugmug_video_too_large', message: kind?.photo ? 'SmugMug accepts photos up to 500 MB' : 'SmugMug accepts videos up to 3 GB',
      extra: { platform: 'smugmug', maxBytes } };
  }
  if (!kind?.photo && typeof seconds === 'number' && Number.isFinite(seconds) && seconds > SMUGMUG_VIDEO_SECONDS) {
    return { code: 'video_duration', message: 'SmugMug accepts videos up to 20 minutes', extra: { platform: 'smugmug', max: SMUGMUG_VIDEO_SECONDS } };
  }
  return null;
}
