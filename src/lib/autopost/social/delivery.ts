import type { TikTokPostSettings } from './api';
import { SocialApi, SocialApiError, validateTikTokPost } from './api';
import type { SocialPlatform } from './config';
import { SOCIAL_CAPTION_LIMIT } from './caption';

export interface Delivery {
  stage: 'new' | 'initializing' | 'processing' | 'publishing' | 'published';
  platform: SocialPlatform | 'telegram' | 'threads' | 'linkedin' | 'pinterest' | 'bluesky' | 'tumblr' | 'vk' | 'ok' | 'discord' | 'x'
    | 'misskey' | 'pixelfed' | 'wordpress' | 'viber' | 'ghost' | 'line' | 'blogger'
    | 'nostr' | 'peertube' | 'lemmy' | 'mastodon' | 'smugmug';
  /**
   * Pinterest board chosen when the post starts, kept so a retry pins to the same board. Viber: the super admin member
   * id that sent the video, so the caption comes from the same sender.
   */
  target?: string;
  startedAt?: string;
  providerId?: string;
  remoteId?: string | null;
  externalUrl?: string | null;
  nextCheckAt?: string;
  options?: TikTokPostSettings;
  publicUsername?: string;
  /** Bluesky: the processed video stored on the PDS, its display size and the post key saved before createRecord. */
  media?: { $type: 'blob'; ref: { $link: string }; mimeType: string; size: number };
  aspectRatio?: { width: number; height: number };
  recordKey?: string;
  /** X: when the uploaded media id (providerId) expires, whether X finished processing it, and the billable requests so far. */
  mediaExpiresAt?: string;
  mediaReady?: boolean;
  xCalls?: { media: number; create: number; read: number };
  /** WordPress.com: the shortcode that embeds the uploaded video (providerId is its media id). */
  embed?: string;
  /** LINE: the X-Line-Retry-Key of the broadcast, saved before it is sent so a lost answer can be asked again safely. */
  retryKey?: string;
  /** Ghost: the video already uploaded to the site and its poster frame, kept so a retry creates only the post. */
  uploaded?: { url: string; thumbnail: string | null };
  /** Blogger: since when the post waits for the same video to go public on another network. */
  waitingSince?: string;
  /** Nostr: the stored file's type and size (for the note's imeta) and the note signed by the person's signer. */
  fileInfo?: { type: string; size: number };
  signedEvent?: { id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string; sig: string };
}
export interface DeliveryInput {
  accountId: string; token: string; caption: string; videoUrl: string; durationSec: number | null;
}
export async function advanceDelivery(
  state: Delivery, input: DeliveryInput,
  save: (state: Delivery) => Promise<void>, api: SocialApi,
): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => {
    state = { ...state, ...patch };
    await save(state);
    return state;
  };
  if (state.stage === 'published') return state;
  if (state.platform === 'telegram' || state.platform === 'threads' || state.platform === 'linkedin' || state.platform === 'pinterest'
    || state.platform === 'bluesky' || state.platform === 'tumblr' || state.platform === 'vk' || state.platform === 'ok' || state.platform === 'discord'
    || state.platform === 'x' || state.platform === 'misskey' || state.platform === 'pixelfed' || state.platform === 'wordpress'
    || state.platform === 'viber' || state.platform === 'ghost' || state.platform === 'line' || state.platform === 'blogger'
    || state.platform === 'nostr' || state.platform === 'peertube' || state.platform === 'lemmy' || state.platform === 'mastodon'
    || state.platform === 'smugmug') {
    throw new SocialApiError('rejected', false, false, 'unsupported_platform');
  }
  if (state.stage === 'initializing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  if (state.stage !== 'new' && state.startedAt && Date.now() - Date.parse(state.startedAt) > 24 * 3600_000) {
    throw new SocialApiError('rejected', false, true, 'processing_timeout');
  }
  if (state.stage === 'new') {
    if (input.caption.length > SOCIAL_CAPTION_LIMIT) throw new SocialApiError('rejected', false, false, 'caption_too_long');
    if (state.platform === 'tiktok') {
      const creator = await api.creatorInfo(input.token);
      validateTikTokPost(creator, state.options, input.durationSec);
      if (creator.creator_username && /^[A-Za-z0-9._]{1,64}$/.test(creator.creator_username)) state = { ...state, publicUsername: creator.creator_username };
    }
    await persist({ stage: 'initializing', startedAt: new Date().toISOString() });
    try {
      const providerId = state.platform === 'instagram'
        ? await api.startInstagram(input.token, input.accountId, input.caption, input.videoUrl)
        : state.platform === 'facebook'
          ? await api.startFacebookReel(input.token, input.accountId, input.videoUrl, input.caption)
          : await api.startTikTok(input.token, input.caption, input.videoUrl, state.options!);
      return persist({ stage: 'processing', providerId, nextCheckAt: new Date(Date.now() + 60_000).toISOString() });
    } catch (error) {
      // Only a definite rejection permits starting a new request on retry.
      if (error instanceof SocialApiError && !error.uncertain) await persist({ stage: 'new' });
      throw error;
    }
  }
  if (!state.providerId) throw new SocialApiError('invalid_response', false, true);
  if (state.platform === 'facebook') {
    const result = await api.pollFacebookReel(input.token, state.providerId);
    return persist(result.published
      ? { stage: 'published', remoteId: state.providerId, externalUrl: `https://www.facebook.com/reel/${state.providerId}` }
      : { nextCheckAt: new Date(Date.now() + 60_000).toISOString() });
  }
  if (state.platform === 'tiktok') {
    const result = await api.pollTikTok(input.token, state.providerId);
    return persist(result.published
      ? { stage: 'published', remoteId: result.remoteId, externalUrl: result.remoteId && state.publicUsername ? `https://www.tiktok.com/@${state.publicUsername}/video/${encodeURIComponent(result.remoteId)}` : null }
      : { nextCheckAt: new Date(Date.now() + 60_000).toISOString() });
  }
  const result = await api.pollInstagram(input.token, state.providerId);
  if (result.published) return persist({ stage: 'published' });
  if (result.ready && state.stage === 'processing') {
    await persist({ stage: 'publishing' });
    let remoteId: string;
    try { remoteId = await api.publishInstagram(input.token, input.accountId, state.providerId); }
    catch (error) {
      if (error instanceof SocialApiError && !error.uncertain) await persist({ stage: 'processing' });
      throw error;
    }
    await persist({ stage: 'published', remoteId });
    const externalUrl = await api.instagramPermalink(input.token, remoteId).catch(() => null);
    return persist({ externalUrl });
  }
  return persist({ nextCheckAt: new Date(Date.now() + 60_000).toISOString() });
}
