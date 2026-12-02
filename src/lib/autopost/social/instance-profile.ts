/**
 * What a Misskey, Pixelfed, Mastodon or WordPress.com channel needs besides its token: the server (or blog) and the limits it
 * announced when the channel was connected. It is sealed in the channel's Account row (id_token), next to the tokens.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { ZodType } from 'zod';
import { db } from '@/server/db';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { openToken, sealToken } from './security';

export type ProfileNetwork = 'misskey' | 'pixelfed' | 'mastodon' | 'wordpress' | 'smugmug';

const context = (userId: string, network: ProfileNetwork, channelId: string) => `${userId}:${network}:${channelId}:profile`;

export function sealProfile(userId: string, network: ProfileNetwork, channelId: string, profile: object): string {
  return sealToken(JSON.stringify(profile), context(userId, network, channelId));
}

export function openProfile<T>(schema: ZodType<T>, userId: string, network: ProfileNetwork, channelId: string, sealed: string | null): T | null {
  if (!sealed) return null;
  try { return schema.parse(JSON.parse(openToken(sealed, context(userId, network, channelId)))); } catch { return null; }
}

/** The connected channel's Account row and its profile; null when the channel has no usable grant. */
export async function channelAccount<T>(schema: ZodType<T>, userId: string, network: ProfileNetwork, channelId: string) {
  const row = await db.account.findFirst({
    where: { userId, provider: 'autopost_' + network, providerAccountId: channelId },
    select: { id: true, access_token: true, refresh_token: true, expires_at: true, id_token: true, session_state: true },
  });
  const profile = row ? openProfile(schema, userId, network, channelId, row.id_token) : null;
  return row && profile ? { row, profile } : null;
}

export const VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

/** The post's video on local disk, as a lazy Blob. */
export async function localVideo(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const type = VIDEO_TYPES[ext] ?? 'video/mp4';
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  const extension = VIDEO_TYPES[ext] ? ext : 'mp4';
  return { path, type, extension, size, filename: 'video.' + extension, blob: await openAsBlob(path, { type }) };
}

/** True when a MIME type is in a list that may hold wildcards (video/*, *\/*). An unknown list allows everything. */
export function typeAllowed(type: string, allowed: readonly string[] | null | undefined): boolean {
  if (!allowed) return true;
  const [major] = type.split('/');
  return allowed.some(item => item === type || item === '*/*' || item === major + '/*');
}

export function megabytes(bytes: number): string {
  return String(Math.floor(bytes / 1_000_000));
}
