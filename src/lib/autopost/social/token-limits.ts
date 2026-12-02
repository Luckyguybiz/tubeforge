/**
 * Post limits of the networks connected with a pasted credential, checked when a post is created or edited.
 * Viber: https://developers.viber.com/docs/tools/channels-post-api/ (text 7000 characters; video MP4/H.264 up to
 * 50 MB and 180 seconds). LINE: https://developers.line.biz/en/reference/messaging-api/#video-message (mp4 up to
 * 200 MB) and #text-message (5000 characters, counted in UTF-16 code units). Ghost accepts .mp4, .webm and .ogv
 * media; its upload size depends on the site's plan, so it is only known when the site answers.
 */
import type { ChannelPlatform } from '@prisma/client';
import { characters, socialCaption } from './caption';

export const VIBER_TEXT_LIMIT = 7000;
/** "Max size 50 MB": counted in decimal megabytes so a file at the edge is never refused by Viber. */
export const VIBER_VIDEO_BYTES = 50_000_000;
export const VIBER_VIDEO_SECONDS = 180;
export const LINE_TEXT_LIMIT = 5000;
export const LINE_VIDEO_BYTES = 200_000_000;

export interface LimitProblem { code: string; message: string; extra?: Record<string, unknown> }

/** The caption is a separate text message on Viber and LINE: title and description together. */
export function tokenTextProblem(platform: ChannelPlatform, title: string, description: string | null): LimitProblem | null {
  const caption = socialCaption(title, description);
  if (platform === 'VIBER' && characters(caption) > VIBER_TEXT_LIMIT) {
    return { code: 'caption_too_long', message: 'The title and description together exceed 7000 characters',
      extra: { platform: 'viber', max: VIBER_TEXT_LIMIT } };
  }
  // LINE counts UTF-16 code units: an emoji outside the basic plane takes two.
  if (platform === 'LINE' && caption.length > LINE_TEXT_LIMIT) {
    return { code: 'caption_too_long', message: 'The title and description together exceed 5000 characters',
      extra: { platform: 'line', max: LINE_TEXT_LIMIT } };
  }
  return null;
}

/** File format, size and length; unknown values are checked again when the post is delivered. */
export function tokenFileProblem(platform: ChannelPlatform, ext: string, size: number | null, seconds: number | null): LimitProblem | null {
  if (platform === 'VIBER') {
    if (ext !== 'mp4') return { code: 'video_format', message: 'Viber accepts MP4 videos only' };
    if (typeof size === 'number' && size > VIBER_VIDEO_BYTES) return { code: 'viber_video_too_large', message: 'Viber accepts videos up to 50 MB' };
    if (typeof seconds === 'number' && seconds > VIBER_VIDEO_SECONDS) return { code: 'video_duration', message: 'Viber accepts videos up to 3 minutes' };
  }
  if (platform === 'LINE') {
    if (ext !== 'mp4') return { code: 'video_format', message: 'LINE accepts MP4 videos only' };
    if (typeof size === 'number' && size > LINE_VIDEO_BYTES) return { code: 'line_video_too_large', message: 'LINE accepts videos up to 200 MB' };
  }
  if (platform === 'GHOST' && ext !== 'mp4' && ext !== 'webm') {
    return { code: 'video_format', message: 'Ghost accepts MP4 and WebM videos only' };
  }
  return null;
}
