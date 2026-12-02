import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { AutopostError, afterReconnect } from '../service';
import { assertPlanRoom } from '../billing/entitlement';
import { xConnectRefusal } from '../billing/x-quota';
import { accountProvider, blueskyEnabled, channelId, grantChannelId, grantChannelPlatform, socialConfig, studioGrantConfig,
  tumblrChannelId, tumblrConfig, vkChannelId, vkConfig, xChannelId, xConfig, type ConnectPlatform, type GrantChannelPlatform } from './config';
import { BLUESKY_CLIENT_ID, BlueskyPendingSchema, finishBlueskyAuthorization, startBlueskyAuthorization } from './bluesky-oauth';
import { BLUESKY_PROVIDER, blueskyChannelId } from './bluesky-session';
import { exchangeSocialCode, socialAuthorizationUrl, type SocialIdentity } from './oauth-api';
import { exchangeThreadsCode, threadsAuthorizationUrl } from './threads-oauth';
import { exchangeLinkedInMemberCode, linkedinMemberAuthorizationUrl } from './linkedin-oauth';
import { exchangePinterestCode, pinterestAuthorizationUrl } from './pinterest-oauth';
import { PinterestVideo } from './pinterest-video';
import { exchangeTumblrCode, tumblrAuthorizationUrl } from './tumblr-oauth';
import { TUMBLR_PROVIDER } from './tumblr-delivery';
import { exchangeVkCode, vkAuthorizationUrl, vkDeviceId, VK_VERIFIER, vkPkce } from './vk-oauth';
import { VK_PROVIDER } from './vk-delivery';
import { exchangeXCode, xAuthorizationUrl, xPkce, X_VERIFIER } from './x-oauth';
import { X_PROVIDER } from './x-delivery';
import { newMeter } from './x-post';
import { createLogger } from '@/lib/logger';
import { failureNote } from './failure-note';

const log = createLogger('autopost-social-connect');
import { allowedReturn, openToken, sealToken } from './security';
import { SocialApiError } from './api';
import { consumeStudioState, isStudioState } from '../studio-connection';

const State = z.object({
  platform: z.enum(['instagram', 'tiktok', 'facebook', 'threads', 'linkedin', 'pinterest', 'bluesky', 'tumblr', 'vk', 'x']), userId: z.string(), apiKeyId: z.string(),
  returnTo: z.string().refine(allowedReturn), timezone: z.string(),
  /** Bluesky: authorization server, PKCE verifier and the DPoP key of this sign-in, kept server side (sealed). */
  bluesky: BlueskyPendingSchema.optional(),
  /** VK ID: the PKCE verifier of this sign-in, kept server side (sealed); VK ID sees only its challenge. */
  vk: z.object({ verifier: z.string().regex(VK_VERIFIER) }).strict().optional(),
  /** X: the PKCE verifier of this sign-in, kept server side (sealed); X sees only its challenge. */
  x: z.object({ verifier: z.string().regex(X_VERIFIER) }).strict().optional(),
});
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const PREFIX = 'autopost-social:';
const CHANNEL_PLATFORM = {
  instagram: 'INSTAGRAM', tiktok: 'TIKTOK', facebook: 'FACEBOOK', threads: 'THREADS', linkedin: 'LINKEDIN', pinterest: 'PINTEREST',
  bluesky: 'BLUESKY', tumblr: 'TUMBLR', vk: 'VK', x: 'X',
} as const;

/** OAuth client for a network and person; null while the network is closed to them. */
export function connectClient(platform: Exclude<ConnectPlatform, 'bluesky' | 'vk' | 'x'>, userId: string) {
  if (platform === 'tumblr') return tumblrConfig(userId);
  return grantChannelPlatform(platform) ? studioGrantConfig(platform, userId) : socialConfig(platform);
}

function authorizationUrl(platform: Exclude<ConnectPlatform, 'bluesky' | 'vk' | 'x'>, state: string, clientId: string) {
  if (platform === 'threads') return threadsAuthorizationUrl(clientId, state);
  if (platform === 'linkedin') return linkedinMemberAuthorizationUrl(clientId, state);
  if (platform === 'pinterest') return pinterestAuthorizationUrl(clientId, state, false);
  if (platform === 'tumblr') return tumblrAuthorizationUrl(clientId, state);
  return socialAuthorizationUrl(platform, state);
}

async function exchangeGrantCode(platform: GrantChannelPlatform, client: { clientId: string; clientSecret: string }, code: string) {
  if (platform === 'threads') return exchangeThreadsCode(client, code);
  if (platform === 'linkedin') return exchangeLinkedInMemberCode(client, code);
  const identity = await exchangePinterestCode(client, code, false);
  // Video pins need a public board; say so now instead of failing the first scheduled post.
  const { boards } = await new PinterestVideo(identity.accessToken, identity.scope).boards();
  if (!boards.some(board => board.privacy === 'PUBLIC')) throw new Error('pinterest_no_board');
  return identity;
}

/** `account` is the Bluesky handle or DID the person typed; empty starts at the bsky.social sign-in. */
export async function startSocialConnection(input: Omit<z.infer<typeof State>, 'bluesky' | 'vk' | 'x'>, account: string | null = null) {
  const data = State.parse(input);
  const state = randomBytes(32).toString('hex');
  let url: string;
  if (data.platform === 'bluesky') {
    if (!blueskyEnabled(data.userId)) throw new Error('Social provider is not configured');
    const started = await startBlueskyAuthorization(account, state);
    data.bluesky = started.pending;
    url = started.authorizationUrl;
  } else if (data.platform === 'vk') {
    const client = vkConfig(data.userId);
    if (!client) throw new Error('Social provider is not configured');
    const pkce = vkPkce();
    data.vk = { verifier: pkce.verifier };
    url = vkAuthorizationUrl(client.clientId, state, pkce.challenge);
  } else if (data.platform === 'x') {
    const client = xConfig(data.userId);
    if (!client) throw new Error('Social provider is not configured');
    const pkce = xPkce();
    data.x = { verifier: pkce.verifier };
    url = xAuthorizationUrl(client.clientId, state, pkce.challenge);
  } else {
    const client = connectClient(data.platform, data.userId);
    if (!client) throw new Error('Social provider is not configured');
    url = authorizationUrl(data.platform, state, client.clientId);
  }
  const digest = hash(state);
  const expires = new Date(Date.now() + 10 * 60_000);
  await db.verificationToken.create({ data: {
    token: digest, expires, identifier: PREFIX + sealToken(JSON.stringify(data), `oauth:${digest}`),
  } });
  return { authorizationUrl: url, expiresAt: expires.toISOString() };
}

function back(url: string, params: Record<string, string>) {
  const target = new URL(url);
  for (const [name, value] of Object.entries(params)) target.searchParams.set(name, value);
  const response = NextResponse.redirect(target, 302);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

export async function completeSocialConnection(req: Request, platform: ConnectPlatform) {
  const query = new URL(req.url).searchParams;
  const state = query.get('state');
  // Studio grants for Threads, LinkedIn and Pinterest finish in their own callback routes; Tumblr, VK and X have no studio grant.
  if (!grantChannelPlatform(platform) && platform !== 'facebook' && platform !== 'bluesky' && platform !== 'tumblr'
    && platform !== 'vk' && platform !== 'x' && isStudioState(state, platform)) {
    const studio = await consumeStudioState(state, platform);
    if (studio instanceof NextResponse) return studio;
    return finishSocialConnection(query, { ...studio, apiKeyId: null, platform });
  }
  if (!state || !/^[a-f0-9]{64}$/.test(state)) return new NextResponse('Invalid connection state', { status: 400 });
  const digest = hash(state);
  const row = await db.verificationToken.findUnique({ where: { token: digest } });
  if (!row?.identifier.startsWith(PREFIX) || row.expires.getTime() <= Date.now()) {
    return new NextResponse('Connection expired. Start again in the app.', { status: 400 });
  }
  let input: z.infer<typeof State>;
  try { input = State.parse(JSON.parse(openToken(row.identifier.slice(PREFIX.length), `oauth:${digest}`))); }
  catch { return new NextResponse('Invalid connection state', { status: 400 }); }
  if (input.platform !== platform) return new NextResponse('Wrong connection provider', { status: 400 });
  const consumed = await db.verificationToken.deleteMany({ where: { token: digest, expires: { gt: new Date() } } });
  if (consumed.count !== 1) return new NextResponse('Connection already used', { status: 400 });
  const fail = (reason: string) => back(input.returnTo, { status: 'error', reason });
  const key = await db.apiKey.findFirst({ where: { id: input.apiKeyId, userId: input.userId, revokedAt: null }, select: { id: true } });
  if (!key) return fail('signed_out');
  return finishSocialConnection(query, input);
}

async function finishSocialConnection(query: URLSearchParams, input: Omit<z.infer<typeof State>, 'apiKeyId'> & { apiKeyId: string | null }) {
  const { platform } = input;
  const fail = (reason: string) => back(input.returnTo, { status: 'error', reason });
  if (query.get('error')) return fail('cancelled');
  const code = query.get('code');
  if (!code) return fail('provider_error');
  try {
    let identities: SocialIdentity[];
    let clientId: string;
    let blueskySession: string | null = null;
    let vkDevice: string | null = null;
    if (platform === 'bluesky') {
      if (!blueskyEnabled(input.userId) || !input.bluesky) return fail('unavailable');
      const result = await finishBlueskyAuthorization(input.bluesky, code, query.get('iss'));
      identities = [result.identity];
      blueskySession = JSON.stringify(result.session);
      clientId = BLUESKY_CLIENT_ID;
    } else if (platform === 'vk') {
      const client = vkConfig(input.userId);
      if (!client || !input.vk) return fail('unavailable');
      // VK ID returns the device_id next to the code; every later token request repeats it.
      const deviceId = query.get('device_id');
      const state = query.get('state');
      if (!vkDeviceId(deviceId) || !state) return fail('provider_error');
      const identity = await exchangeVkCode(client, { code, verifier: input.vk.verifier, deviceId, state });
      identities = [identity];
      vkDevice = identity.deviceId;
      clientId = client.clientId;
    } else if (platform === 'x') {
      const client = xConfig(input.userId);
      if (!client || !input.x) return fail('unavailable');
      // The plan may have ended since the sign-in started; on Free no X request is made.
      if (await xConnectRefusal(input.userId)) return fail('plan_limit');
      // The code is valid for 30 seconds, so it is exchanged right away. Naming the channel reads one billable user.
      const meter = newMeter();
      let identity;
      try { identity = await exchangeXCode(client, { code, verifier: input.x.verifier }, meter); }
      finally { log.info('X billable requests', { step: 'connect', read: meter.read }); }
      // A protected account would show its posts to approved followers only.
      identities = identity ? [identity] : [];
      clientId = client.clientId;
    } else {
      const client = connectClient(platform, input.userId);
      if (!client) return fail('unavailable');
      clientId = client.clientId;
      identities = platform === 'tumblr' ? [await exchangeTumblrCode(client, code)]
        : grantChannelPlatform(platform) ? [await exchangeGrantCode(platform, client, code)]
        : await exchangeSocialCode(platform, code);
    }
    if (identities.length === 0) return fail(platform === 'facebook' ? 'facebook_no_page' : 'social_no_channel');
    const connected: string[] = [];
    await db.$transaction(async (tx) => {
      for (const identity of identities) {
        const id = platform === 'bluesky' ? blueskyChannelId(identity.remoteId)
          : platform === 'tumblr' ? tumblrChannelId(identity.remoteId)
          : platform === 'vk' ? vkChannelId(identity.remoteId)
          : platform === 'x' ? xChannelId(identity.remoteId)
          : grantChannelPlatform(platform) ? grantChannelId(platform, identity.remoteId) : channelId(platform, identity.remoteId);
        const provider = platform === 'bluesky' ? BLUESKY_PROVIDER : platform === 'tumblr' ? TUMBLR_PROVIDER : platform === 'vk' ? VK_PROVIDER
          : platform === 'x' ? X_PROVIDER : grantChannelPlatform(platform) ? 'autopost_' + platform : accountProvider(platform);
        const [existing, account] = await Promise.all([
          tx.channel.findUnique({ where: { id }, select: { userId: true } }),
          tx.account.findUnique({ where: { provider_providerAccountId: { provider, providerAccountId: id } }, select: { userId: true } }),
        ]);
        if ((existing && existing.userId !== input.userId) || (account && account.userId !== input.userId)) throw new Error('channel_taken');
        if (!existing) await assertPlanRoom(input.userId, 'channels', 1, tx);
        const context = `${input.userId}:${platform}:${id}`;
        const tokens = {
          access_token: sealToken(identity.accessToken, `${context}:access`),
          refresh_token: identity.refreshToken ? sealToken(identity.refreshToken, `${context}:refresh`) : null,
          expires_at: identity.expiresAt, scope: identity.scope, token_type: blueskySession ? 'DPoP' : 'Bearer',
          session_state: clientId,
          // Bluesky tokens are bound to this sign-in's DPoP key and authorization server; they travel together, sealed.
          ...(blueskySession ? { id_token: sealToken(blueskySession, `${context}:session`) } : {}),
          // VK tokens are renewed with the device_id of the sign-in; it travels sealed with them.
          ...(vkDevice ? { id_token: sealToken(vkDevice, `${context}:device`) } : {}),
        };
        await tx.channel.upsert({ where: { id },
          create: { id, userId: input.userId, title: identity.title, thumbnail: identity.thumbnail, platform: CHANNEL_PLATFORM[platform] },
          update: { title: identity.title, thumbnail: identity.thumbnail },
        });
        await tx.account.upsert({ where: { provider_providerAccountId: { provider, providerAccountId: id } },
          create: { userId: input.userId, type: 'oauth', provider, providerAccountId: id, ...tokens }, update: tokens,
        });
        await tx.autopostChannel.upsert({ where: { channelId: id },
          create: { channelId: id, timezone: input.timezone }, update: { connectionLostAt: null },
        });
        await tx.auditLog.create({ data: { userId: input.userId, action: `autopost.${platform}.connect`, target: id,
          metadata: input.apiKeyId ? { apiKeyId: input.apiKeyId } : { via: 'studio' } } });
        connected.push(id);
      }
    }, { isolationLevel: 'Serializable' });
    for (const id of connected) await afterReconnect(id).catch(() => undefined);
    return back(input.returnTo, { status: 'ok', channelId: connected[0], count: String(connected.length) });
  } catch (error) {
    // Provider errors can contain secrets in URLs. Never echo or log raw exceptions; the note keeps only step and status.
    log.warn('Channel connection failed', { platform, reason: failureNote(error) });
    return fail(error instanceof Error && (error.message === 'channel_taken' || error.message === 'pinterest_no_board'
      || error.message === 'bluesky_other_account' || error.message === 'tumblr_no_blog') ? error.message
      : error instanceof AutopostError && error.code === 'plan_limit' ? 'plan_limit'
      : error instanceof SocialApiError && error.providerCode === 'scope_missing' ? 'social_scope_missing' : 'provider_error');
  }
}
