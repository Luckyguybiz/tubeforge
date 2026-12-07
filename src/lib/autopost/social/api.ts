import { allowsPaidPartnership } from './visibility';
import { z } from 'zod';

export const TikTokSettings = z.object({
  privacyLevel: z.string().min(1).max(64),
  allowComments: z.boolean(), allowDuet: z.boolean(), allowStitch: z.boolean(),
  brandOrganic: z.boolean(), brandedContent: z.boolean(), consent: z.literal(true),
}).strict();
export type TikTokPostSettings = z.infer<typeof TikTokSettings>;
export const CreatorInfo = z.object({
  creator_nickname: z.string(), creator_username: z.string().optional(), creator_avatar_url: z.string().optional(),
  privacy_level_options: z.array(z.string()),
  comment_disabled: z.boolean(), duet_disabled: z.boolean(), stitch_disabled: z.boolean(),
  max_video_post_duration_sec: z.number().positive(),
});
export type TikTokCreator = z.infer<typeof CreatorInfo>;

/**
 * AUTOPOST_TIKTOK_AUDITED=true once TikTok has approved the Direct Post audit. Until then TikTok accepts only
 * SELF_ONLY posts from this client. The creator still sees every privacy option TikTok returns (content sharing
 * guidelines), and any level other than SELF_ONLY is refused with an explanation before it reaches TikTok.
 */
export const tikTokAudited = () => process.env.AUTOPOST_TIKTOK_AUDITED === 'true';
export const TIKTOK_PRIVATE_ONLY = 'tiktok_private_only';
export const TIKTOK_PRIVATE_ONLY_MESSAGE = 'Until TikTok finishes its review, videos can only be posted as private';
/** TikTok's 403 for a non-private post from an unaudited client. Final: retrying cannot change the answer. */
export const TIKTOK_UNAUDITED = 'unaudited_client_can_only_post_to_private_accounts';
/** creator_info codes that mean this creator cannot post right now; the form must stop and say so. */
export const TIKTOK_CREATOR_BLOCKED = ['spam_risk_too_many_posts', 'spam_risk_user_banned_from_posting', 'reached_active_user_cap'];
export const TIKTOK_CANNOT_POST = 'tiktok_cannot_post';
export const TIKTOK_CANNOT_POST_MESSAGE = "You can't post to TikTok right now. Please try again later.";
export const tikTokCannotPost = (error: unknown) =>
  error instanceof SocialApiError && TIKTOK_CREATOR_BLOCKED.includes(error.providerCode);

export class SocialApiError extends Error {
  constructor(
    readonly code: 'auth' | 'quota' | 'rejected' | 'network' | 'invalid_response',
    readonly retryable = false,
    readonly uncertain = false,
    readonly providerCode = '',
  ) {
    super(`Social API ${code}${providerCode ? ` (${providerCode})` : ''}`);
    this.name = 'SocialApiError';
  }
}

export function validateTikTokPost(creator: TikTokCreator, input: unknown, duration: number | null): TikTokPostSettings {
  const s = TikTokSettings.parse(input);
  // Never turn another choice into a private post silently: the person has to choose Only me.
  if (!tikTokAudited() && s.privacyLevel !== 'SELF_ONLY') throw new SocialApiError('rejected', false, false, TIKTOK_PRIVATE_ONLY);
  if (!creator.privacy_level_options.includes(s.privacyLevel)) throw new SocialApiError('rejected', false, false, 'privacy_changed');
  if (duration == null || !Number.isFinite(duration) || duration <= 0 || duration > creator.max_video_post_duration_sec) {
    throw new SocialApiError('rejected', false, false, 'duration');
  }
  if ((s.allowComments && creator.comment_disabled) || (s.allowDuet && creator.duet_disabled) || (s.allowStitch && creator.stitch_disabled)) {
    throw new SocialApiError('rejected', false, false, 'interactions_changed');
  }
  if (s.brandedContent && !allowsPaidPartnership(s.privacyLevel)) throw new SocialApiError('rejected', false, false, 'branded_private');
  return s;
}

type Json = Record<string, unknown>;
function record(raw: unknown): Json {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new SocialApiError('invalid_response');
  return raw as Json;
}
function identifier(raw: unknown, uncertain = false): string {
  if (typeof raw !== 'string' || !raw || raw.length > 512) throw new SocialApiError('invalid_response', false, uncertain);
  return raw;
}

/** Fixed provider hosts; never accepts a caller-supplied API URL or logs tokens. */
export class SocialApi {
  private readonly graph: string;
  constructor(private readonly fetcher: typeof fetch = fetch, graphVersion = 'v27.0', login: 'facebook' | 'instagram' = 'facebook') {
    if (!/^v\d+\.\d+$/.test(graphVersion)) throw new Error('Invalid Graph API version');
    const origin = login === 'instagram' ? 'https://graph.instagram.com' : 'https://graph.facebook.com';
    this.graph = `${origin}/${graphVersion}`;
  }

  private async request(url: string, init: RequestInit, mutating = false): Promise<Json> {
    let res: Response;
    try {
      res = await this.fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(25_000) });
    } catch {
      throw new SocialApiError('network', !mutating, mutating);
    }
    let raw: Json;
    try {
      if (url === 'https://open.tiktokapis.com/v2/post/publish/status/fetch/') {
        // Numeric post IDs can exceed JavaScript's integer precision. Keep their wire spelling.
        const body = await res.text();
        raw = record(JSON.parse(body, (_key, value, context?: { source?: string }) => {
          if (typeof value === 'number' && !Number.isSafeInteger(value)) return context?.source;
          return value;
        }));
      } else raw = record(await res.json());
    } catch { throw new SocialApiError('invalid_response', !mutating, mutating); }
    const error = raw.error && typeof raw.error === 'object' ? raw.error as Json : null;
    const code = String(error?.code ?? '');
    // The app maps this exact code; it is a final refusal whatever the HTTP status.
    if (code === TIKTOK_UNAUDITED) throw new SocialApiError('rejected', false, false, TIKTOK_UNAUDITED);
    if (!res.ok || (error && code !== 'ok')) {
      const auth = res.status === 401 || code === '190' || /access_token|scope_not_authorized/.test(code);
      const quota = res.status === 429 || /rate_limit|quota|spam_risk_too_many/.test(code) || ['4', '17', '32', '613'].includes(code);
      const transient = res.status >= 500;
      throw new SocialApiError(auth ? 'auth' : quota ? 'quota' : transient ? 'network' : 'rejected', quota || (transient && !mutating), transient && mutating, code.slice(0, 80));
    }
    return raw;
  }

  private async tik(path: string, token: string, body: Json = {}, mutating = false): Promise<Json> {
    const raw = await this.request(`https://open.tiktokapis.com/v2/${path}/`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(body),
    }, mutating);
    try { return record(raw.data); } catch { throw new SocialApiError('invalid_response', !mutating, mutating); }
  }

  /** The phone and browser choices come from here unchanged: the creator sees every option TikTok returns. */
  async creatorInfo(token: string): Promise<TikTokCreator> {
    return CreatorInfo.parse(await this.tik('post/publish/creator_info/query', token));
  }

  async startTikTok(token: string, caption: string, videoUrl: string, s: TikTokPostSettings): Promise<string> {
    const data = await this.tik('post/publish/video/init', token, {
      post_info: {
        title: caption, privacy_level: s.privacyLevel,
        disable_comment: !s.allowComments, disable_duet: !s.allowDuet, disable_stitch: !s.allowStitch,
        brand_organic_toggle: s.brandOrganic, brand_content_toggle: s.brandedContent,
      },
      source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
    }, true);
    return identifier(data.publish_id, true);
  }

  async pollTikTok(token: string, publishId: string): Promise<{ published: boolean; remoteId: string | null }> {
    const data = await this.tik('post/publish/status/fetch', token, { publish_id: publishId });
    if (data.status === 'FAILED') throw new SocialApiError('rejected', false, false, String(data.fail_reason ?? 'failed').slice(0, 80));
    if (typeof data.status !== 'string') throw new SocialApiError('invalid_response', true);
    const ids = data.publicaly_available_post_id;
    const first = Array.isArray(ids) ? ids[0] : null;
    const candidate = typeof first === 'string' || Number.isSafeInteger(first) ? String(first) : '';
    return { published: data.status === 'PUBLISH_COMPLETE', remoteId: /^[1-9]\d{0,18}$/.test(candidate) ? candidate : null };
  }

  private async ig(token: string, id: string, path: string, params: Record<string, string>, post = false): Promise<Json> {
    const url = new URL(`${this.graph}/${encodeURIComponent(id)}${path}`);
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (!post) for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    if (post) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    return this.request(url.toString(), { method: post ? 'POST' : 'GET', headers, ...(post ? { body: new URLSearchParams(params) } : {}) }, post);
  }

  async startInstagram(token: string, accountId: string, caption: string, videoUrl: string): Promise<string> {
    const data = await this.ig(token, accountId, '/media', { media_type: 'REELS', video_url: videoUrl, caption }, true);
    return identifier(data.id, true);
  }

  async pollInstagram(token: string, containerId: string): Promise<{ ready: boolean; published: boolean }> {
    const data = await this.ig(token, containerId, '', { fields: 'status_code' });
    if (data.status_code === 'ERROR' || data.status_code === 'EXPIRED') throw new SocialApiError('rejected', false, false, String(data.status_code));
    if (typeof data.status_code !== 'string') throw new SocialApiError('invalid_response', true);
    return { ready: data.status_code === 'FINISHED', published: data.status_code === 'PUBLISHED' };
  }

  async publishInstagram(token: string, accountId: string, containerId: string): Promise<string> {
    return identifier((await this.ig(token, accountId, '/media_publish', { creation_id: containerId }, true)).id, true);
  }

  /**
   * Facebook Page Reel: open an upload session, let Meta fetch the hosted file, then ask to publish.
   * Returns the video ID; publishing finishes asynchronously and is read with pollFacebookReel.
   */
  async startFacebookReel(token: string, pageId: string, videoUrl: string, caption: string): Promise<string> {
    if (!/^\d{1,40}$/.test(pageId)) throw new SocialApiError('rejected', false, false, 'invalid_page');
    const session = await this.ig(token, pageId, '/video_reels', { upload_phase: 'start' }, true);
    const videoId = identifier(session.video_id, true);
    if (!/^\d{1,40}$/.test(videoId)) throw new SocialApiError('invalid_response', false, true);
    const version = this.graph.slice(this.graph.lastIndexOf('/') + 1);
    // Fixed upload host: the session's upload_url is never followed blindly.
    const upload = await this.request(`https://rupload.facebook.com/video-upload/${version}/${videoId}`, {
      method: 'POST', headers: { Authorization: `OAuth ${token}`, file_url: videoUrl },
    }, true);
    if (upload.success !== true) throw new SocialApiError('rejected', false, false, 'upload_failed');
    const finish = await this.ig(token, pageId, '/video_reels', {
      video_id: videoId, upload_phase: 'finish', video_state: 'PUBLISHED', description: caption,
    }, true);
    if (finish.success !== true) throw new SocialApiError('invalid_response', false, true);
    return videoId;
  }

  async pollFacebookReel(token: string, videoId: string): Promise<{ published: boolean }> {
    const data = await this.ig(token, videoId, '', { fields: 'status' });
    const status = data.status && typeof data.status === 'object' ? data.status as Json : null;
    if (!status) throw new SocialApiError('invalid_response', true);
    const phase = (name: string) => {
      const value = status[name];
      return value && typeof value === 'object' ? value as Json : {};
    };
    const video = String(status.video_status ?? '');
    const failed = ['error', 'upload_failed', 'expired'].includes(video)
      || [phase('uploading_phase'), phase('processing_phase'), phase('publishing_phase')].some(p => p.status === 'error')
      || phase('publishing_phase').publish_status === 'error';
    if (failed) throw new SocialApiError('rejected', false, false, `facebook_${video || 'error'}`.slice(0, 80));
    const publishing = phase('publishing_phase');
    return { published: publishing.publish_status === 'published' || publishing.status === 'complete' || publishing.status === 'completed' };
  }

  async instagramPermalink(token: string, mediaId: string): Promise<string | null> {
    const data = await this.ig(token, mediaId, '', { fields: 'permalink' });
    if (typeof data.permalink !== 'string') return null;
    const url = new URL(data.permalink);
    return url.protocol === 'https:' && ['instagram.com', 'www.instagram.com'].includes(url.hostname) ? url.toString() : null;
  }
}
