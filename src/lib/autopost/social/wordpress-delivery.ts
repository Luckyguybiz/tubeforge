/**
 * Scheduled delivery of app posts to a WordPress.com blog: new -> POST /sites/<blog>/media/new -> processing (media
 * saved) -> publishing -> POST /sites/<blog>/posts/new -> published.
 * https://developer.wordpress.com/docs/api/1.1/post/sites/%24site/media/new/
 * https://developer.wordpress.com/docs/api/1.1/post/sites/%24site/posts/new/
 *
 * The post is the title, the video (embedded from the media library) and the description as paragraphs, published at
 * once. Video uploads need a paid WordPress.com plan; that refusal fails the post with wordpress_video_plan_required.
 * The step is saved before posts/new; a definite refusal keeps the uploaded media, a lost answer is never resent.
 */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { postHeadline } from './caption';
import { wordpressConfig } from './config';
import type { Delivery } from './delivery';
import { channelAccount, localVideo } from './instance-profile';
import type { InstanceJob } from './misskey-delivery';
import { openToken } from './security';
import { tumblrTags } from './tumblr-post';
import { WORDPRESS_API, WORDPRESS_PROVIDER, WordpressApiError, wordpressErrorWord, WordpressProfile } from './wordpress-oauth';

export const WORDPRESS_PLAN_REASON = 'wordpress_video_plan_required';
/** Upload refusals that name the plan or the file type: on WordPress.com both mean video needs an upgrade. */
const PLAN_REFUSAL = /upgrade|paid plan|plan to upload|videopress|premium|business plan|file type|not permitted|not allowed|mime/i;

async function wordpressAccess(userId: string, channelId: string) {
  const config = wordpressConfig(userId);
  if (!config) throw new SocialApiError('auth', false, false, 'client_changed');
  const found = await channelAccount(WordpressProfile, userId, 'wordpress', channelId);
  if (!found?.row.access_token || found.row.session_state !== config.clientId || 'wordpress:' + found.profile.blogId !== channelId) {
    throw new SocialApiError('auth');
  }
  const { row, profile } = found;
  return {
    profile, token: openToken(row.access_token!, `${userId}:wordpress:${channelId}:access`),
    async assertCurrent() {
      if (!wordpressConfig(userId) || !await db.account.findFirst({ where: { id: row.id, userId, provider: WORDPRESS_PROVIDER }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/** Maps a WordPress.com answer; `mutating` marks posts/new, after which a failure without a definite answer may have posted. */
export function wordpressError(error: unknown, mutating: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof WordpressApiError) {
    const { status, error: word } = error;
    if (status === 401 || word === 'invalid_token' || word === 'authorization_required') return new SocialApiError('auth');
    if (status === 429) return new SocialApiError('quota', true, false, 'wordpress_rate_limit');
    if (status === 413) return new SocialApiError('rejected', false, false, 'wordpress_too_large');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `wordpress_${status}${word ? '_' + word : ''}`.slice(0, 80));
  }
  return mutating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true);
}

const MediaItem = z.object({
  ID: z.number().int().positive(),
  URL: z.string().max(2000).optional(),
  videopress_guid: z.string().nullable().optional(),
}).passthrough();
const UploadAnswer = z.object({
  media: z.array(MediaItem).optional(),
  errors: z.array(z.object({ error: z.string().optional(), message: z.string().optional() }).passthrough()).optional(),
}).passthrough();
const Created = z.object({ ID: z.number().int().positive(), URL: z.string().max(2000).optional() }).passthrough();

/** The shortcode that shows the uploaded video: VideoPress by its guid, otherwise the core video shortcode. */
export function wordpressEmbed(item: z.infer<typeof MediaItem>): string | null {
  if (item.videopress_guid && /^[A-Za-z0-9]{8}$/.test(item.videopress_guid)) return `[videopress ${item.videopress_guid}]`;
  const url = item.URL ? URL.parse(item.URL) : null;
  if (url?.protocol === 'https:' && !/["\]\[\s]/.test(url.toString())) return `[video src="${url.toString()}"]`;
  return null;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

/** The video first, then each description paragraph; line breaks inside a paragraph stay. */
export function wordpressContent(embed: string, description: string | null): string {
  const paragraphs = (description ?? '').split(/\r?\n\s*\r?\n/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${p.split(/\r?\n/).map(escapeHtml).join('<br>')}</p>`);
  return [embed, ...paragraphs].join('\n\n');
}

/**
 * The post for the site: the title (or, without one, the first line of the description, postHeadline), the video and
 * the rest of the description, and tags from both.
 */
export function wordpressPostFields(job: { title: string; description: string | null }, embed: string) {
  const post = postHeadline(job.title, job.description);
  return {
    title: escapeHtml(post.title), content: wordpressContent(embed, post.description),
    tags: tumblrTags([post.title, post.description ?? ''].join('\n')),
  };
}

export async function wordpressUpload(token: string, blogId: string, file: { filename: string; blob: Blob }, title: string) {
  const boundary = 'TubeForgeBoundary' + randomBytes(12).toString('hex');
  const safeTitle = title.replace(/[\r\n]+/g, ' ').trim();
  // Without a title the media item keeps the name WordPress.com gives it.
  const head = (safeTitle ? `--${boundary}\r\nContent-Disposition: form-data; name="attrs[0][title]"\r\n\r\n${safeTitle}\r\n` : '')
    + `--${boundary}\r\nContent-Disposition: form-data; name="media[]"; filename="${file.filename}"\r\nContent-Type: ${file.blob.type || 'video/mp4'}\r\n\r\n`;
  const response = await fetch(`${WORDPRESS_API}sites/${encodeURIComponent(blogId)}/media/new`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30 * 60_000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body: new Blob([head, file.blob, `\r\n--${boundary}--\r\n`]),
  });
  if (!response.ok) {
    const word = await wordpressErrorWord(response.clone());
    const message = await response.json().then((b: { message?: unknown }) => String(b?.message ?? '')).catch(() => '');
    // The plan refusal can also come as an HTTP error; the message is matched only, never logged.
    if (response.status >= 400 && response.status < 500 && PLAN_REFUSAL.test(word + ' ' + message)) {
      throw new SocialApiError('rejected', false, false, WORDPRESS_PLAN_REASON);
    }
    throw new WordpressApiError(response.status, word, '/sites/:site/media/new');
  }
  const answer = UploadAnswer.parse(await response.json());
  const item = answer.media?.[0];
  if (!item) {
    // media/new answers 200 with an errors list for refused files.
    const refusal = answer.errors?.map(e => `${e.error ?? ''} ${e.message ?? ''}`).join(' ') ?? '';
    throw new SocialApiError('rejected', false, false, PLAN_REFUSAL.test(refusal) ? WORDPRESS_PLAN_REASON : 'wordpress_upload_refused');
  }
  return item;
}

export async function wordpressCreatePost(token: string, blogId: string, input: { title: string; content: string; tags: string[] }) {
  const body = new URLSearchParams({ title: input.title, content: input.content, status: 'publish', format: 'video' });
  if (input.tags.length) body.set('tags', input.tags.join(','));
  const response = await fetch(`${WORDPRESS_API}sites/${encodeURIComponent(blogId)}/posts/new`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  if (!response.ok) throw new WordpressApiError(response.status, await wordpressErrorWord(response), '/sites/:site/posts/new');
  return Created.parse(await response.json());
}

function postUrl(raw: string | undefined): string | null {
  const url = raw ? URL.parse(raw) : null;
  return url && url.protocol === 'https:' && !url.username && !url.port ? url.toString() : null;
}

export async function advanceWordpressDelivery(state: Delivery, job: InstanceJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  if (state.stage === 'publishing' || state.stage === 'initializing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const access = await wordpressAccess(job.userId, job.channelId);
  const { blogId } = access.profile;

  if (state.stage === 'new' || !state.providerId || !state.embed) {
    const file = await localVideo(job.videoUrl);
    // A site that lists its file types without this one cannot take the video before an upgrade.
    if (access.profile.extensions && !access.profile.extensions.includes(file.extension)) {
      throw new SocialApiError('rejected', false, false, WORDPRESS_PLAN_REASON);
    }
    if (access.profile.maxBytes && file.size > access.profile.maxBytes) throw new SocialApiError('rejected', false, false, 'wordpress_too_large');
    await access.assertCurrent();
    let item: z.infer<typeof MediaItem>;
    try { item = await wordpressUpload(access.token, blogId, file, postHeadline(job.title, job.description).title); }
    catch (error) { throw wordpressError(error, false); }
    const embed = wordpressEmbed(item);
    if (!embed) throw new SocialApiError('invalid_response');
    await persist({ stage: 'processing', providerId: String(item.ID), embed, startedAt: new Date().toISOString() });
  }

  await access.assertCurrent();
  await persist({ stage: 'publishing' });
  let created: z.infer<typeof Created>;
  try {
    created = await wordpressCreatePost(access.token, blogId, wordpressPostFields(job, state.embed!));
  } catch (error) {
    const known = wordpressError(error, true);
    if (known.uncertain) throw known;
    await persist({ stage: 'processing' });
    throw known;
  }
  return persist({ stage: 'published', remoteId: String(created.ID), externalUrl: postUrl(created.URL) });
}
