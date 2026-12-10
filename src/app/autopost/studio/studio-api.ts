import type { MobileChannel, MobilePost } from '@/lib/autopost/present';
import type { billingState } from '@/lib/autopost/billing/present';

export const STUDIO_API = '/api/v1/autopost-web';
export const platformLabel = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', bluesky: 'Bluesky', threads: 'Threads', linkedin: 'LinkedIn', pinterest: 'Pinterest' } as const;
export const MAX_UPLOAD_BYTES = 2 * 1024 ** 3;
/** Bluesky video posts: BLUESKY_VIDEO_BYTES and BLUESKY_VIDEO_SECONDS of social/bluesky-video.ts (server only), kept equal by a test. */
export const BLUESKY_UPLOAD_BYTES = 300_000_000;
export const BLUESKY_UPLOAD_SECONDS = 600;
/** Threads video posts: THREADS_VIDEO_BYTES of service.ts (1 GB in the Threads API specifications) and 5 minutes. */
export const THREADS_UPLOAD_BYTES = 1_000_000_000;
export const THREADS_UPLOAD_SECONDS = 300;
/** LinkedIn member videos: MP4 from 75 KB to 500 MB and 3 seconds to 30 minutes (social/linkedin-media-limits.ts). */
export const LINKEDIN_UPLOAD_SECONDS: readonly [number, number] = [3, 1800];
/** Pinterest video Pins: 4 seconds to 15 minutes (checkNetworkDuration of service.ts). */
export const PINTEREST_UPLOAD_SECONDS: readonly [number, number] = [4, 900];
/** Instagram Reels: MP4 or MOV, 3 seconds to 15 minutes, up to 300 MB (Instagram Graph API, IG User Media). */
export const INSTAGRAM_UPLOAD_BYTES = 300_000_000;
export const INSTAGRAM_UPLOAD_SECONDS: readonly [number, number] = [3, 900];
/** Facebook Page Reels: 3 to 90 seconds, vertical 9:16, at least 540x960 (Video API, Reels publishing). */
export const FACEBOOK_REEL_SECONDS: readonly [number, number] = [3, 90];
export const FACEBOOK_REEL_MIN_FRAME: readonly [number, number] = [540, 960];

/** A 9:16 frame of at least 540x960; frames a few pixels off 9:16 (1080x1918) still count as vertical 9:16. */
export function fitsFacebookReelFrame(width: number, height: number): boolean {
  if (!(width > 0 && height > 0)) return true;
  return Math.abs(width / height - 9 / 16) <= 0.01 && width >= FACEBOOK_REEL_MIN_FRAME[0] && height >= FACEBOOK_REEL_MIN_FRAME[1];
}
export const isStudioVideo = (file: File) => file.size > 0 && file.size <= MAX_UPLOAD_BYTES && /\.(mp4|mov|webm)$/i.test(file.name);
export type ComposerStart = { file?: File; channelId?: string; day?: string };
/** The studio composer shows YouTube, Instagram, TikTok, Facebook Page, Bluesky, Threads, LinkedIn and Pinterest channels; other networks are managed in the phone app or as studio grants. */
export type StudioChannel = Omit<MobileChannel, 'platform'> & { platform: 'youtube' | 'instagram' | 'tiktok' | 'facebook' | 'bluesky' | 'threads' | 'linkedin' | 'pinterest'; available: boolean };
export type StudioNetworks = Record<StudioChannel['platform'], boolean>;
export type StudioTelegram = { canConnect: boolean; bot: string | null; identity: { name: string; username: string | null } | null; channels: { id: string; title: string; username: string | null }[] };
export type StudioData = { telegram?: StudioTelegram; instagramLogin?: 'instagram' | 'facebook'; tiktokWebConnect?: boolean; pinterestTrial?: boolean; vimeo?: { canConnect: boolean; accountIds: string[] }; mastodon?: { canConnect: boolean; accountIds: string[] }; networks: StudioNetworks; channels: StudioChannel[]; posts: MobilePost[] };

/** GET /billing as the browser receives it. */
export type StudioBilling = Awaited<ReturnType<typeof billingState>>;

export class StudioError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

function decode<T>(data: unknown, success: boolean): T {
  if (success && data) return data as T;
  const error = (data as { error?: { code?: string; message?: string } } | null)?.error;
  throw new StudioError(error?.code ?? 'unavailable', error?.message ?? 'The service did not respond');
}

export async function studioRequest<T>(path = '', init?: RequestInit): Promise<T> {
  const response = await fetch(STUDIO_API + path, { cache: 'no-store', ...init });
  return decode<T>(await response.json().catch(() => null), response.ok);
}

export function uploadStudioVideo(file: File, onProgress: (value: number) => void) {
  return new Promise<{ fileId: string }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', STUDIO_API + '/uploads');
    request.responseType = 'json';
    request.timeout = 15 * 60_000;
    request.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    request.upload.onprogress = ({ loaded, total }) => onProgress(Math.min(100, Math.round(loaded / (total || file.size) * 100)));
    request.onload = () => {
      try {
        resolve(decode<{ fileId: string }>(request.response, request.status === 201));
      } catch (error) {
        reject(error);
      }
    };
    request.onerror = request.ontimeout = () => reject(new StudioError('network', 'The upload was interrupted'));
    request.send(file);
  });
}
