import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { studioSocialEnabled, type SocialPlatform, type StudioGrantPlatform } from './social/config';

import { studioLanguages, type StudioLanguage } from '@/app/autopost/market-locales';

/** Facebook Page Reels are connected from the phone app only for now. */
export type StudioPlatform = 'youtube' | StudioGrantPlatform | Exclude<SocialPlatform, 'facebook'>;

const storedContext = z.object({ userId: z.string().min(1), platform: z.enum(['youtube', 'instagram', 'tiktok', 'mastodon', 'linkedin', 'pinterest', 'threads', 'vimeo']), timezone: z.string(), lang:z.enum(studioLanguages).optional(), includeSecretBoards:z.literal(true).optional() });
const contextPrefix = 'autopost-studio-connect:';
const statePrefix = (platform: StudioPlatform) => platform === 'youtube' ? 'tfy1.studio.' : 'studio.';
const hash = (state: string) => createHash('sha256').update(state).digest('hex');

export function studioReturnUrl(platform: StudioPlatform, lang?:StudioLanguage) {
  const url = new URL('/autopost/studio', process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co');
  url.searchParams.set('view', 'channels');
  url.searchParams.set('platform', platform);
  if (lang) url.searchParams.set('lang',lang);
  return url.toString();
}

export function isStudioState(state: string | null, platform: StudioPlatform): state is `tfy1.studio.${string}` | `studio.${string}` {
  return state !== null && state.startsWith(statePrefix(platform));
}

export async function createStudioState(userId: string, platform: StudioPlatform, timezone: string, options: { lang?:StudioLanguage; includeSecretBoards?:boolean } = {}) {
  const state = statePrefix(platform) + randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 10 * 60_000);
  await db.verificationToken.create({ data: {
    token: hash(state), identifier: contextPrefix + JSON.stringify({ userId, platform, timezone, lang:options.lang, ...(platform === 'pinterest' && options.includeSecretBoards ? {includeSecretBoards:true} : {}) }), expires,
  } });
  return state;
}

export async function consumeStudioState(state: string, platform: StudioPlatform) {
  let returnTo = studioReturnUrl(platform);
  const fail = (reason: string) => {
    const url = new URL(returnTo);
    url.searchParams.set('status', 'error');
    url.searchParams.set('reason', reason);
    const response = NextResponse.redirect(url, 302);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  };
  if (!isStudioState(state, platform) || !/^[a-f0-9]{64}$/.test(state.slice(statePrefix(platform).length))) return fail('expired');
  const token = hash(state);
  const row = await db.verificationToken.findUnique({ where: { token } });
  if (!row?.identifier.startsWith(contextPrefix) || row.expires <= new Date()) return fail('expired');
  let context: z.infer<typeof storedContext>;
  try { context = storedContext.parse(JSON.parse(row.identifier.slice(contextPrefix.length))); }
  catch { return fail('expired'); }
  if (context.platform !== platform) return fail('expired');
  returnTo = studioReturnUrl(platform,context.lang);
  const { auth } = await import('@/server/auth');
  const user = (await auth())?.user;
  if (!user?.id || user.id !== context.userId) return fail('signed_out');
  if (platform !== 'youtube' && !studioSocialEnabled(platform, user.id)) return fail('unavailable');
  const used = await db.verificationToken.deleteMany({ where: { token, identifier: row.identifier, expires: { gt: new Date() } } });
  if (used.count !== 1) return fail('expired');
  return { userId: user.id, timezone: context.timezone, includeSecretBoards:context.includeSecretBoards === true, returnTo };
}
