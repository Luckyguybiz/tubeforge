/**
 * VK video upload to the person's own profile: video.save returns an upload address, the file goes there as
 * multipart field video_file, then VK processes it. https://dev.vk.com/ru/api/upload/video-in-profile
 * VK Clips have no public upload method, so short vertical videos are published as regular videos.
 */
import { z } from 'zod';
import { SocialApiError } from './api';
import { characters } from './caption';

export const VK_API = 'https://api.vk.ru/method/';
/** Latest version listed at https://dev.vk.com/ru/reference/versions */
export const VK_API_VERSION = '5.199';
/** video.save: name up to 128 characters, description up to 5000 (https://dev.vk.com/ru/method/video.save). */
export const VK_TITLE_LIMIT = 128;
export const VK_DESCRIPTION_LIMIT = 5000;
export function vkTextProblem(title: string, description: string | null | undefined): 'title' | 'description' | null {
  if (characters(title.trim()) > VK_TITLE_LIMIT) return 'title';
  if (characters((description ?? '').trim()) > VK_DESCRIPTION_LIMIT) return 'description';
  return null;
}
export const VK_VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
/** Upload servers VK hands out (ovu.mycdn.me in the docs); anything else is refused rather than sent the file. */
const UPLOAD_HOSTS = ['mycdn.me', 'vk.com', 'vk.ru', 'userapi.com', 'vkuser.net', 'okcdn.ru', 'vkvideo.ru'];

/**
 * A definite answer from VK: an API error code (error.error_code) or, for the upload server, an HTTP status.
 * The message holds only the step and the numbers, never error_msg, which can echo request parameters.
 */
export class VkApiError extends Error {
  constructor(readonly status: number, readonly code: number | null, readonly step: string) {
    super(`VK ${step} returned ${code !== null ? `error ${code}` : `HTTP ${status}`}`);
    this.name = 'VkApiError';
  }
}

const ApiError = z.object({ error: z.object({ error_code: z.number().int() }).passthrough() });

/** Calls a VK API method with the user token in the Authorization header, as the docs recommend. */
export async function vkMethod(token: string, method: string, params: Record<string, string>, fetcher: typeof fetch = fetch) {
  if (!/^[a-z]+\.[A-Za-z]+$/.test(method)) throw new Error('Invalid VK method');
  const response = await fetcher(VK_API + method, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25_000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, v: VK_API_VERSION }),
  });
  if (!response.ok) throw new VkApiError(response.status, null, method);
  const body = await response.json().catch(() => null) as unknown;
  const error = ApiError.safeParse(body);
  if (error.success) throw new VkApiError(response.status, error.data.error.error_code, method);
  if (!body || typeof body !== 'object' || !('response' in body)) throw new SocialApiError('invalid_response');
  return (body as { response: unknown }).response;
}

const Saved = z.object({
  owner_id: z.number().int(), video_id: z.number().int().positive(), upload_url: z.string().url().max(4096),
});

/** Creates the (empty) video in the person's list and returns where to send the file. Nothing is public yet. */
export async function vkSaveVideo(token: string, input: { title: string; description: string | null }, fetcher: typeof fetch = fetch) {
  const saved = Saved.parse(await vkMethod(token, 'video.save', {
    // name is optional in video.save: a post without any text leaves it to VK.
    ...(input.title.trim() ? { name: input.title.trim() } : {}), description: input.description ?? '',
    // Public in the person's video list, no separate wall post (which would need the wall access).
    privacy_view: 'all', wallpost: '0', is_private: '0',
  }, fetcher));
  return { ownerId: String(saved.owner_id), videoId: String(saved.video_id), uploadUrl: saved.upload_url };
}

export function vkUploadUrlAllowed(raw: string): boolean {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && (url.port === '' || url.port === '443')
      && UPLOAD_HOSTS.some(base => host === base || host.endsWith('.' + base));
  } catch { return false; }
}

const Uploaded = z.object({ owner_id: z.number().int(), video_id: z.number().int().positive() }).passthrough();

/** Sends the file. VK answers once the file is stored; processing continues on its side. */
export async function vkUploadVideo(uploadUrl: string, video: Blob, filename: string, fetcher: typeof fetch = fetch) {
  if (!vkUploadUrlAllowed(uploadUrl)) throw new SocialApiError('rejected', false, false, 'vk_upload_host');
  const form = new FormData();
  form.append('video_file', video, filename);
  const response = await fetcher(uploadUrl, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60 * 60_000), body: form });
  if (!response.ok) throw new VkApiError(response.status, null, 'upload');
  const body = Uploaded.safeParse(await response.json().catch(() => null));
  // Stored, but the answer is unreadable: the video may be in the list already, so it must not be sent again.
  if (!body.success) throw new SocialApiError('invalid_response', false, true, 'unknown_delivery');
  return { ownerId: String(body.data.owner_id), videoId: String(body.data.video_id) };
}

/** Removes the empty video left by a refused upload. Best effort: a failure leaves only an unpublished placeholder. */
export async function vkDeleteVideo(token: string, ownerId: string, videoId: string, fetcher: typeof fetch = fetch) {
  await vkMethod(token, 'video.delete', { owner_id: ownerId, video_id: videoId }, fetcher);
}

export function vkVideoUrl(ownerId: string, videoId: string): string {
  return `https://vk.com/video${ownerId}_${videoId}`;
}
