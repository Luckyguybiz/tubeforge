/**
 * Tumblr video posts in the Neue Post Format: one multipart request with the NPF JSON and the video file.
 * https://github.com/tumblr/docs/blob/master/api.md#posts---createreblog-a-post-neue-post-format
 */
import { randomBytes } from 'node:crypto';
import { SocialApiError } from './api';
import { tumblrParagraphs } from './caption';
import { TUMBLR_API, TUMBLR_USER_AGENT, TumblrApiError, tumblrSubcode } from './tumblr-oauth';

/** Uploaded video files: 500 MB and 10 minutes (api.md, legacy /post video data). Counted in decimal megabytes to stay inside. */
export const TUMBLR_VIDEO_BYTES = 500 * 1000 * 1000;
export const TUMBLR_VIDEO_SECONDS = 600;
/** Tags beyond these are dropped (Tumblr Help Center: 30 tags per post, 140 characters each). */
const TAG_COUNT = 30;
const TAG_LENGTH = 140;
const VIDEO_PART = 'video';
export const TUMBLR_VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

/** Hashtags in the caption plus the post tags, without the # sign, commas or duplicates. */
export function tumblrTags(text: string, extra: readonly string[] = []): string[] {
  const found = [...text.matchAll(/(^|[\s(])[#＃]([\p{L}\p{N}_]{1,140})/gu)].map(m => m[2]);
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of [...found, ...extra]) {
    const tag = raw.replace(/^[#＃]/, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    if (!tag || Array.from(tag).length > TAG_LENGTH || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
    if (tags.length === TAG_COUNT) break;
  }
  return tags;
}

export interface TumblrPostInput {
  title: string; description: string | null; tags?: readonly string[];
  mimeType: string; size?: { width: number; height: number } | null;
}

/** NPF body: the uploaded video first, then the title and description as paragraphs. Published at once. */
export function tumblrPostBody(input: TumblrPostInput) {
  const paragraphs = tumblrParagraphs(input.title, input.description);
  const tags = tumblrTags(paragraphs.join('\n'), input.tags);
  return {
    content: [
      { type: 'video', media: { type: input.mimeType, identifier: VIDEO_PART, ...(input.size ?? {}) } },
      ...paragraphs.map(text => ({ type: 'text', text })),
    ],
    state: 'published',
    ...(tags.length ? { tags: tags.join(',') } : {}),
  };
}

/**
 * multipart/form-data with a "json" part (Content-Type: application/json, as in the docs) and the file part named by
 * the media identifier. The file stays on disk: the body is a lazy Blob over it.
 */
export function tumblrMultipart(body: object, video: Blob, filename: string) {
  const boundary = 'TubeForgeBoundary' + randomBytes(12).toString('hex');
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="json"\r\nContent-Type: application/json\r\n\r\n`
    + JSON.stringify(body)
    + `\r\n--${boundary}\r\nContent-Disposition: form-data; name="${VIDEO_PART}"; filename="${filename}"\r\nContent-Type: ${video.type || 'video/mp4'}\r\n\r\n`;
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    blob: new Blob([head, video, `\r\n--${boundary}--\r\n`]),
  };
}

/** Creates the post; Tumblr answers 201 with the post id while the video may still be transcoding. */
export async function createTumblrVideoPost(token: string, blog: string, body: object, video: Blob, filename: string,
  fetcher: typeof fetch = fetch): Promise<string> {
  if (!/^t:[A-Za-z0-9_-]{8,64}$/.test(blog)) throw new SocialApiError('rejected', false, false, 'invalid_blog');
  const multipart = tumblrMultipart(body, video, filename);
  const response = await fetcher(`${TUMBLR_API}blog/${encodeURIComponent(blog)}/posts`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30 * 60_000),
    headers: { Authorization: 'Bearer ' + token, 'User-Agent': TUMBLR_USER_AGENT, 'Content-Type': multipart.contentType },
    body: multipart.blob,
  });
  if (!response.ok) throw new TumblrApiError(response.status, await tumblrSubcode(response), '/v2/blog/posts');
  const data = await response.json().catch(() => null) as { response?: { id?: unknown; id_string?: unknown } } | null;
  const id = data?.response?.id_string ?? data?.response?.id;
  // The post exists but its id is unreadable: it must not be created again. Ids are 64-bit, so numbers must be exact.
  if (!(typeof id === 'string' || (typeof id === 'number' && Number.isSafeInteger(id))) || !/^\d{1,25}$/.test(String(id))) {
    throw new SocialApiError('invalid_response', false, true, 'unknown_delivery');
  }
  return String(id);
}

export function tumblrPostUrl(blogName: string | null | undefined, postId: string): string | null {
  return blogName && /^[A-Za-z0-9-]{1,64}$/.test(blogName) ? `https://www.tumblr.com/${blogName.toLowerCase()}/${postId}` : null;
}
