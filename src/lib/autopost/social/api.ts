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

  async instagramPermalink(token: string, mediaId: string): Promise<string | null> {
    const data = await this.ig(token, mediaId, '', { fields: 'permalink' });
    if (typeof data.permalink !== 'string') return null;
    const url = new URL(data.permalink);
    return url.protocol === 'https:' && ['instagram.com', 'www.instagram.com'].includes(url.hostname) ? url.toString() : null;
  }
}
