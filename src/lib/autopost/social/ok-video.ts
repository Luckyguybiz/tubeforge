/**
 * OK video upload to the person's own profile (apiok.ru/dev/examples/video_upload): video.getUploadUrl reserves the
 * video and returns where to send the file, the file goes there as multipart field data, and video.update sets the
 * title, description and audience. Until video.update succeeds the video is visible to its owner only.
 */
import { SocialApiError } from './api';
import { characters } from './caption';
import { OkApiError, okMethod } from './ok-oauth';

type Client = { clientId: string; publicKey: string; secret: string };

/** video.update: title up to 1000 characters (apiok.ru/dev/methods/rest/video/video.update). */
export const OK_TITLE_LIMIT = 1000;
/** OK documents no description limit; the app keeps descriptions to this length. */
export const OK_DESCRIPTION_LIMIT = 5000;
export function okTextProblem(title: string, description: string | null | undefined): 'title' | 'description' | null {
  if (characters(title.trim()) > OK_TITLE_LIMIT) return 'title';
  if (characters((description ?? '').trim()) > OK_DESCRIPTION_LIMIT) return 'description';
  return null;
}
/** video.getUploadUrl takes files from 16 KB to 1 GB. */
export const OK_MIN_BYTES = 16 * 1024;
export const OK_MAX_BYTES = 1024 * 1024 * 1024;
export const OK_VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
/** Upload servers OK hands out; anything else is refused rather than sent the file. */
const UPLOAD_HOSTS = ['mycdn.me', 'ok.ru', 'okcdn.ru', 'odnoklassniki.ru'];

const Reserved = (value: unknown) => {
  const v = value as { upload_url?: unknown; video_id?: unknown } | null;
  const url = typeof v?.upload_url === 'string' && v.upload_url.length <= 4096 ? v.upload_url : null;
  const id = typeof v?.video_id === 'number' || typeof v?.video_id === 'string' ? String(v.video_id) : null;
  if (!url || !id || !/^[1-9]\d{0,19}$/.test(id)) throw new SocialApiError('invalid_response');
  return { uploadUrl: url, videoId: id };
};

/** Reserves a video in the person's list. Nothing is visible to anyone else yet. */
export async function okReserveVideo(client: Client, token: string, input: { fileName: string; fileSize: number },
  fetcher: typeof fetch = fetch) {
  return Reserved(await okMethod(client, token, 'video.getUploadUrl', {
    // post_form stays unset: the video then gets the usual feed event, the way followers see a new video on OK.
    file_name: input.fileName, file_size: String(input.fileSize),
  }, fetcher));
}

export function okUploadUrlAllowed(raw: string): boolean {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && (url.port === '' || url.port === '443')
      && UPLOAD_HOSTS.some(base => host === base || host.endsWith('.' + base));
  } catch { return false; }
}

/** Sends the whole file in one multipart request (up to 2 GB). OK answers 200 once the file is stored. */
export async function okUploadVideo(uploadUrl: string, video: Blob, filename: string, fetcher: typeof fetch = fetch) {
  if (!okUploadUrlAllowed(uploadUrl)) throw new SocialApiError('rejected', false, false, 'ok_upload_host');
  const form = new FormData();
  form.append('data', video, filename);
  const response = await fetcher(uploadUrl, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60 * 60_000), body: form });
  if (response.status !== 200) throw new OkApiError(response.status, null, 'upload');
}

/**
 * Names the video and opens it to everyone. Accepting the upload agreement happens here too, so this call is what
 * publishes the video. Repeating it sets the same values again.
 */
export async function okPublishVideo(client: Client, token: string, input: { videoId: string; title: string; description: string | null },
  fetcher: typeof fetch = fetch) {
  await okMethod(client, token, 'video.update', {
    vid: input.videoId, title: input.title, description: input.description ?? '', privacy: 'PUBLIC',
  }, fetcher);
}

/** Removes a reserved video that was never published. Best effort: a failure leaves only a private, unpublished entry. */
export async function okDeleteVideo(client: Client, token: string, videoId: string, fetcher: typeof fetch = fetch) {
  await okMethod(client, token, 'video.delete', { vid: videoId }, fetcher);
}

export function okVideoUrl(videoId: string): string {
  return `https://ok.ru/video/${videoId}`;
}
