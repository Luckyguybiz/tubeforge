/**
 * Blogger text posts: the Blogger API v3 has no video upload, so a post carries the video by reference.
 * POST https://www.googleapis.com/blogger/v3/blogs/{blogId}/posts/ with a Posts resource (title, HTML content, labels):
 * https://developers.google.com/blogger/docs/3.0/reference/posts/insert
 */
import { SocialApiError } from './api';
import { postHeadline } from './caption';
import { BLOGGER_API, BLOGGER_BLOG_ID, BloggerApiError, googleReason } from './blogger-oauth';
import { tumblrTags } from './tumblr-post';

/**
 * Blogger refuses a post whose labels together exceed 200 characters; 20 labels per post is the commonly reported cap.
 * Neither is in the API reference, so both are kept as conservative limits and extra labels are dropped.
 */
const LABEL_COUNT = 20;
const LABEL_CHARACTERS = 200;

/** Where the video can be watched: a YouTube player, or a link to the published post on another network. */
export type BloggerVideo =
  | { kind: 'youtube'; videoId: string; portrait: boolean }
  | { kind: 'link'; url: string };

export interface BloggerPostInput {
  title: string; description: string | null; tags?: readonly string[];
  video: BloggerVideo | null;
  /** Frame of the video, served by us; shown when the video itself has no public place yet. */
  thumbnailUrl: string | null;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const safeUrl = (url: string) => /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null;

/** One escaped paragraph; plain http(s) addresses become links. */
function paragraph(line: string) {
  const html = line.split(/(https?:\/\/[^\s<>"']+)/g)
    .map((part, i) => i % 2 ? `<a href="${escapeHtml(part)}">${escapeHtml(part)}</a>` : escapeHtml(part)).join('');
  return `<p>${html}</p>`;
}

/** Hashtags in the caption plus the post tags, as Blogger labels within the label limits. */
export function bloggerLabels(text: string, extra: readonly string[] = []): string[] {
  const labels: string[] = [];
  let total = 0;
  for (const label of tumblrTags(text, extra)) {
    const length = Array.from(label).length + (labels.length ? 1 : 0);
    if (labels.length === LABEL_COUNT || total + length > LABEL_CHARACTERS) continue;
    labels.push(label);
    total += length;
  }
  return labels;
}

function videoHtml(input: BloggerPostInput) {
  const thumb = input.thumbnailUrl ? safeUrl(input.thumbnailUrl) : null;
  const alt = escapeHtml(input.title.trim());
  const video = input.video;
  if (video?.kind === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(video.videoId)) {
    const [width, height] = video.portrait ? [315, 560] : [560, 315];
    return `<div style="text-align:center"><iframe width="${width}" height="${height}" src="https://www.youtube.com/embed/${video.videoId}" `
      + `title="${alt}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" `
      + `referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;
  }
  const link = video?.kind === 'link' ? safeUrl(video.url) : null;
  if (link) {
    const href = escapeHtml(link);
    return (thumb ? `<p style="text-align:center"><a href="${href}"><img src="${escapeHtml(thumb)}" alt="${alt}" style="max-width:100%"></a></p>` : '')
      + `<p><a href="${href}">${href}</a></p>`;
  }
  return thumb ? `<p style="text-align:center"><img src="${escapeHtml(thumb)}" alt="${alt}" style="max-width:100%"></p>` : '';
}

/**
 * The Posts resource: the title as the post title; the content is the video (player, linked frame or frame), then each
 * non-empty description line as a paragraph. Published at once (isDraft is not set).
 */
export function bloggerPostBody(post: BloggerPostInput) {
  // A post without a title takes the first line of the description as its title (postHeadline).
  const input = { ...post, ...postHeadline(post.title, post.description) };
  const lines = (input.description ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const media = videoHtml(input);
  // Blogger shows the title above the content; a post with nothing else repeats it so the body is not empty.
  const text = lines.length ? lines.map(paragraph).join('') : media ? '' : paragraph(input.title.trim());
  const labels = bloggerLabels([input.title, ...lines].join('\n'), input.tags);
  return {
    kind: 'blogger#post',
    title: input.title.trim(),
    content: media + text,
    ...(labels.length ? { labels } : {}),
  };
}

/** Creates the post; Blogger answers with the Posts resource, whose id and url identify it. */
export async function createBloggerPost(token: string, blogId: string, body: object, fetcher: typeof fetch = fetch) {
  if (!BLOGGER_BLOG_ID.test(blogId)) throw new SocialApiError('rejected', false, false, 'invalid_blog');
  const response = await fetcher(`${BLOGGER_API}blogs/${blogId}/posts/`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new BloggerApiError(response.status, await googleReason(response), '/blogs/posts');
  const data = await response.json().catch(() => null) as { id?: unknown; url?: unknown } | null;
  // The post exists but its id is unreadable: it must not be created again.
  if (typeof data?.id !== 'string' || !/^\d{1,30}$/.test(data.id)) throw new SocialApiError('invalid_response', false, true, 'unknown_delivery');
  return { id: data.id, url: typeof data.url === 'string' && /^https?:\/\/[^\s"'<>]+$/.test(data.url) ? data.url : null };
}
