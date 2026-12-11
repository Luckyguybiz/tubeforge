import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { AutopostError, afterReconnect } from '../service';
import { assertPlanRoom } from '../billing/entitlement';
import { xConnectRefusal } from '../billing/x-quota';
import { accountProvider, bloggerChannelId, bloggerConfig, blueskyEnabled, channelId, grantChannelId, grantChannelPlatform, mastodonAppEnabled,
  misskeyEnabled, pixelfedEnabled, smugmugChannelId, smugmugConfig, socialConfig, studioGrantConfig, tumblrChannelId, tumblrConfig, vkChannelId, vkConfig, okChannelId, okConfig, wordpressConfig, xChannelId, xConfig,
  studioChannelGrant, type ConnectPlatform, type GrantChannelPlatform } from './config';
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
import { exchangeOkCode, okAuthorizationUrl } from './ok-oauth';
import { OK_PROVIDER } from './ok-delivery';
import { exchangeXCode, xAuthorizationUrl, xPkce, X_VERIFIER } from './x-oauth';
import { BLOGGER_VERIFIER, bloggerAuthorizationUrl, bloggerPkce, exchangeBloggerCode } from './blogger-oauth';
import { BLOGGER_PROVIDER } from './blogger-delivery';
import { X_PROVIDER } from './x-delivery';
import { newMeter } from './x-post';
import { assertPublicHost, InstanceError, instanceHost, withInstanceBudget } from './instance-net';
import { sealProfile } from './instance-profile';
import { finishMisskeyAuthorization, MISSKEY_PROVIDER, MISSKEY_SESSION, misskeyAuthorizationUrl, misskeyChannelId,
  MisskeyPendingSchema, misskeyServer, newMisskeySession } from './misskey-auth';
import { exchangePixelfedCode, PIXELFED_PROVIDER, pixelfedAuthorizationUrl, pixelfedChannelId, pixelfedClient, PixelfedPendingSchema,
  pixelfedPkce, pixelfedServer } from './pixelfed-auth';
import { exchangeMastodonInstanceCode, MASTODON_PROVIDER, mastodonChannelId, mastodonClient, mastodonInstanceAuthorizationUrl,
  MastodonPendingSchema, mastodonPkce, mastodonServer } from './mastodon-instance';
import { exchangeWordpressCode, WORDPRESS_PROVIDER, wordpressAuthorizationUrl, wordpressChannelId } from './wordpress-oauth';
import { exchangeSmugmugVerifier, SMUGMUG_PROVIDER, SMUGMUG_REQUEST_TOKEN, smugmugAuthorizationUrl, smugmugKeyId, SmugmugPendingSchema,
  smugmugRequestToken } from './smugmug-api';
import { createLogger } from '@/lib/logger';
import { failureNote } from './failure-note';

const log = createLogger('autopost-social-connect');
import { allowedReturn, openToken, sealToken } from './security';
import { SocialApiError } from './api';
import { consumeStudioState, isStudioState } from '../studio-connection';
import { bound, CodeChallenge, confirmPage, parkConnection, redirectTo, unboundConnectMode, type ParkedConnection } from '../connect-binding';

const State = z.object({
  platform: z.enum(['instagram', 'tiktok', 'facebook', 'threads', 'linkedin', 'pinterest', 'bluesky', 'tumblr', 'vk', 'ok', 'x', 'misskey', 'pixelfed',
    'wordpress', 'blogger', 'mastodon', 'smugmug']), userId: z.string(), apiKeyId: z.string(),
  returnTo: z.string().refine(allowedReturn), timezone: z.string(),
  /** Bluesky: authorization server, PKCE verifier and the DPoP key of this sign-in, kept server side (sealed). */
  bluesky: BlueskyPendingSchema.optional(),
  /** VK ID: the PKCE verifier of this sign-in, kept server side (sealed); VK ID sees only its challenge. */
  vk: z.object({ verifier: z.string().regex(VK_VERIFIER) }).strict().optional(),
  /** X: the PKCE verifier of this sign-in, kept server side (sealed); X sees only its challenge. */
  x: z.object({ verifier: z.string().regex(X_VERIFIER) }).strict().optional(),
  /** Misskey: the server and its limits; the MiAuth session is the connection state itself. */
  misskey: MisskeyPendingSchema.optional(),
  /** Pixelfed: the server, our client there, the PKCE verifier (sealed, server side) and the server limits. */
  pixelfed: PixelfedPendingSchema.optional(),
  /** Mastodon: the server, our client there, the PKCE verifier (sealed, server side) and the server limits. */
  mastodon: MastodonPendingSchema.optional(),
  /** Blogger: the PKCE verifier of this sign-in, kept server side (sealed); Google sees only its challenge. */
  blogger: z.object({ verifier: z.string().regex(BLOGGER_VERIFIER) }).strict().optional(),
  /** SmugMug: the OAuth 1.0a request token and its secret (sealed, server side); the request token is the state. */
  smugmug: SmugmugPendingSchema.optional(),
  /** Bound start: base64url SHA-256 of the app's code verifier (see connect-binding.ts). */
  challenge: CodeChallenge.optional(),
});
type SocialState = z.infer<typeof State>;
/** What the connection outcome sends back: status=ok|error and its details. */
export type ConnectOutcome = Record<string, string> & { status: 'ok' | 'error' };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
/** Wall-clock budgets of a Misskey, Pixelfed or Mastodon sign-in: the start, and the token and account reads that finish it. */
const INSTANCE_START_MS = 45_000;
const INSTANCE_FINISH_MS = 45_000;
const PREFIX = 'autopost-social:';
const CHANNEL_PLATFORM = {
  instagram: 'INSTAGRAM', tiktok: 'TIKTOK', facebook: 'FACEBOOK', threads: 'THREADS', linkedin: 'LINKEDIN', pinterest: 'PINTEREST',
  bluesky: 'BLUESKY', tumblr: 'TUMBLR', vk: 'VK', ok: 'OK', x: 'X', misskey: 'MISSKEY', pixelfed: 'PIXELFED', wordpress: 'WORDPRESS', blogger: 'BLOGGER',
  mastodon: 'MASTODON', smugmug: 'SMUGMUG',
} as const;

/** OAuth client for a network and person; null while the network is closed to them. */
export function connectClient(platform: Exclude<ConnectPlatform, 'bluesky' | 'vk' | 'ok' | 'x' | 'misskey' | 'pixelfed' | 'blogger' | 'mastodon' | 'smugmug'>,
  userId: string) {
  if (platform === 'tumblr') return tumblrConfig(userId);
  if (platform === 'wordpress') return wordpressConfig(userId);
  return grantChannelPlatform(platform) ? studioGrantConfig(platform, userId) : socialConfig(platform);
}

function authorizationUrl(platform: Exclude<ConnectPlatform, 'bluesky' | 'vk' | 'ok' | 'x' | 'misskey' | 'pixelfed' | 'blogger' | 'mastodon' | 'smugmug'>,
  state: string,
  clientId: string) {
  if (platform === 'threads') return threadsAuthorizationUrl(clientId, state);
  if (platform === 'linkedin') return linkedinMemberAuthorizationUrl(clientId, state);
  if (platform === 'pinterest') return pinterestAuthorizationUrl(clientId, state, false);
  if (platform === 'tumblr') return tumblrAuthorizationUrl(clientId, state);
  if (platform === 'wordpress') return wordpressAuthorizationUrl(clientId, state);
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

/**
 * `account` is the Bluesky handle or DID the person typed (empty starts at the bsky.social sign-in), or the Misskey,
 * Pixelfed or Mastodon server address.
 */
export async function startSocialConnection(input: Omit<SocialState, 'bluesky' | 'vk' | 'x' | 'misskey' | 'pixelfed' | 'blogger' | 'mastodon'
  | 'smugmug'>, account: string | null = null) {
  const data = State.parse(input);
  // MiAuth sends back only its session id, so for Misskey the session (a new UUID) is the state. SmugMug (OAuth 1.0a)
  // sends back only oauth_token and oauth_verifier, so its request token is the state.
  let state = data.platform === 'misskey' ? newMisskeySession() : randomBytes(32).toString('hex');
  let url: string;
  if (data.platform === 'smugmug') {
    const client = smugmugConfig(data.userId);
    if (!client) throw new Error('Social provider is not configured');
    data.smugmug = await smugmugRequestToken(client);
    state = data.smugmug.token;
    url = smugmugAuthorizationUrl(state);
  } else if (data.platform === 'misskey' || data.platform === 'pixelfed' || data.platform === 'mastodon') {
    const enabled = { misskey: misskeyEnabled, pixelfed: pixelfedEnabled, mastodon: mastodonAppEnabled }[data.platform];
    if (!enabled(data.userId)) throw new Error('Social provider is not configured');
    const host = instanceHost(account);
    if (!host) throw new InstanceError('instance_invalid');
    // The whole start (lookup, server check, app registration) shares one budget, whatever the server does.
    url = await withInstanceBudget(INSTANCE_START_MS, async () => {
      await assertPublicHost(host);
      if (data.platform === 'misskey') {
        data.misskey = await misskeyServer(host);
        return misskeyAuthorizationUrl(host, state);
      }
      if (data.platform === 'mastodon') {
        const server = await mastodonServer(host);
        const client = await mastodonClient(host);
        const pkce = mastodonPkce();
        data.mastodon = { host, clientId: client.clientId, verifier: pkce.verifier, ...server };
        return mastodonInstanceAuthorizationUrl(host, client.clientId, state, pkce.challenge);
      }
      const limits = await pixelfedServer(host);
      const client = await pixelfedClient(host);
      const pkce = pixelfedPkce();
      data.pixelfed = { host, clientId: client.clientId, verifier: pkce.verifier, ...limits };
      return pixelfedAuthorizationUrl(host, client.clientId, state, pkce.challenge);
    });
  } else if (data.platform === 'bluesky') {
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
  } else if (data.platform === 'ok') {
    const client = okConfig(data.userId);
    if (!client) throw new Error('Social provider is not configured');
    url = okAuthorizationUrl(client.clientId, state);
  } else if (data.platform === 'x') {
    const client = xConfig(data.userId);
    if (!client) throw new Error('Social provider is not configured');
    const pkce = xPkce();
    data.x = { verifier: pkce.verifier };
    url = xAuthorizationUrl(client.clientId, state, pkce.challenge);
  } else if (data.platform === 'blogger') {
    const client = bloggerConfig(data.userId);
    if (!client) throw new Error('Social provider is not configured');
    const pkce = bloggerPkce();
    data.blogger = { verifier: pkce.verifier };
    url = bloggerAuthorizationUrl(client.clientId, state, pkce.challenge);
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

const back = redirectTo;

export async function completeSocialConnection(req: Request, platform: ConnectPlatform) {
  const query = new URL(req.url).searchParams;
  // MiAuth returns ?session=<id>: the session is both the state and what the token check needs. SmugMug returns the
  // request token as oauth_token.
  const state = platform === 'misskey' ? query.get('session') : platform === 'smugmug' ? query.get('oauth_token') : query.get('state');
  // Studio grants for Threads, LinkedIn and Pinterest finish in their own callback routes; the phone-only networks have no studio grant.
  if ((!grantChannelPlatform(platform) || studioChannelGrant(platform)) && platform !== 'bluesky' && platform !== 'tumblr'
    && platform !== 'vk' && platform !== 'ok' && platform !== 'x' && platform !== 'misskey' && platform !== 'pixelfed' && platform !== 'wordpress'
    && platform !== 'blogger' && platform !== 'mastodon' && platform !== 'smugmug' && isStudioState(state, platform)) {
    // The studio state is checked against the signed-in browser session, so it is already bound to its initiator.
    const studio = await consumeStudioState(state, platform);
    if (studio instanceof NextResponse) return studio;
    const studioInput = { ...studio, apiKeyId: null, platform };
    if (query.get('error')) return back(studio.returnTo, { status: 'error', reason: 'cancelled' });
    const studioCode = query.get('code');
    if (!studioCode) return back(studio.returnTo, { status: 'error', reason: 'provider_error' });
    return back(studio.returnTo, await connectChannels(studioInput, { code: studioCode, iss: query.get('iss') }));
  }
  if (platform === 'bluesky' && isStudioState(state, 'bluesky')) {
    // Studio sign-in: the state is bound to the signed-in browser session, the PKCE verifier and DPoP key were sealed to it.
    const studio = await consumeStudioState(state, 'bluesky');
    if (studio instanceof NextResponse) return studio;
    if (query.get('error')) return back(studio.returnTo, { status: 'error', reason: 'cancelled' });
    const studioCode = query.get('code');
    let pending: z.infer<typeof BlueskyPendingSchema> | null = null;
    try { pending = studio.pending ? BlueskyPendingSchema.parse(JSON.parse(studio.pending)) : null; }
    catch { pending = null; }
    if (!pending) return back(studio.returnTo, { status: 'error', reason: 'expired' });
    if (!studioCode) return back(studio.returnTo, { status: 'error', reason: 'provider_error' });
    return back(studio.returnTo, await connectChannels({ ...studio, apiKeyId: null, platform, bluesky: pending },
      { code: studioCode, iss: query.get('iss') }));
  }
  const stateShape = platform === 'misskey' ? MISSKEY_SESSION : platform === 'smugmug' ? SMUGMUG_REQUEST_TOKEN : /^[a-f0-9]{64}$/;
  if (!state || !stateShape.test(state)) return new NextResponse('Invalid connection state', { status: 400 });
  const digest = hash(state);
  const row = await db.verificationToken.findUnique({ where: { token: digest } });
  if (!row?.identifier.startsWith(PREFIX) || row.expires.getTime() <= Date.now()) {
    return new NextResponse('Connection expired. Start again in the app.', { status: 400 });
  }
  let input: SocialState;
  try { input = State.parse(JSON.parse(openToken(row.identifier.slice(PREFIX.length), `oauth:${digest}`))); }
  catch { return new NextResponse('Invalid connection state', { status: 400 }); }
  if (input.platform !== platform) return new NextResponse('Wrong connection provider', { status: 400 });
  const consumed = await db.verificationToken.deleteMany({ where: { token: digest, expires: { gt: new Date() } } });
  if (consumed.count !== 1) return new NextResponse('Connection already used', { status: 400 });
  const fail = (reason: string) => back(input.returnTo, { status: 'error', reason });
  const key = await db.apiKey.findFirst({ where: { id: input.apiKeyId, userId: input.userId, revokedAt: null }, select: { id: true } });
  if (!key) return fail('signed_out');
  if (query.get('error')) return fail('cancelled');
  // SmugMug has no error parameter: a sign-in without the verifier was not approved.
  if (platform === 'smugmug' && !query.get('oauth_verifier')) return fail('cancelled');
  const code = platform === 'misskey' ? state : platform === 'smugmug' ? query.get('oauth_verifier') : query.get('code');
  if (!code) return fail('provider_error');
  const answer = providerAnswer(query, code, platform);
  if (!input.challenge && unboundConnectMode() === 'allow') return back(input.returnTo, await connectChannels(input, answer));
  // Nothing is connected from here: the answer waits for the person who started (connect-binding.ts).
  const parked: ParkedConnection = { flow: 'social', platform, userId: input.userId, apiKeyId: input.apiKeyId,
    returnTo: input.returnTo, challenge: input.challenge, code, iss: answer.iss, state: input,
    ...(answer.extra ? { extra: answer.extra } : {}) };
  const id = await parkConnection(parked);
  return input.challenge ? bound(input.returnTo, id) : confirmPage(req, parked, id);
}

/** Finishes a parked phone connection once its initiator is confirmed. */
export async function resumeSocialConnection(parked: ParkedConnection): Promise<ConnectOutcome> {
  const input = State.safeParse(parked.state);
  if (!input.success || input.data.platform !== parked.platform || input.data.userId !== parked.userId
    || input.data.apiKeyId !== parked.apiKeyId) return { status: 'error', reason: 'expired' };
  const key = await db.apiKey.findFirst({ where: { id: input.data.apiKeyId, userId: input.data.userId, revokedAt: null }, select: { id: true } });
  if (!key) return { status: 'error', reason: 'signed_out' };
  return connectChannels(input.data, { code: parked.code, iss: parked.iss, extra: parked.extra });
}

/** What the provider sent to the callback and the code exchange needs again. */
interface ProviderAnswer {
  code: string;
  iss: string | null;
  /** VK ID: device_id and state of the callback, repeated in the token request. */
  extra?: Record<string, string>;
}

function providerAnswer(query: URLSearchParams, code: string, platform: ConnectPlatform): ProviderAnswer {
  const extra: Record<string, string> = {};
  if (platform === 'vk') {
    for (const name of ['device_id', 'state']) {
      const value = query.get(name);
      if (value) extra[name] = value;
    }
  }
  return { code, iss: query.get('iss'), ...(Object.keys(extra).length ? { extra } : {}) };
}

async function connectChannels(input: Omit<SocialState, 'apiKeyId'> & { apiKeyId: string | null }, answer: ProviderAnswer): Promise<ConnectOutcome> {
  const { platform } = input;
  const { code, iss } = answer;
  const fail = (reason: string): ConnectOutcome => ({ status: 'error', reason });
  try {
    let identities: SocialIdentity[];
    let clientId: string;
    let blueskySession: string | null = null;
    let vkDevice: string | null = null;
    /** Misskey, Pixelfed, Mastodon and WordPress.com: the server or blog and its limits; SmugMug: the album. Sealed with the tokens. */
    let profile: object | null = null;
    if (platform === 'smugmug') {
      const client = smugmugConfig(input.userId);
      if (!client || !input.smugmug) return fail('unavailable');
      const identity = await exchangeSmugmugVerifier(client, input.smugmug, code);
      identities = [identity];
      profile = identity.profile;
      // A fingerprint of the API key stands in for a client id: the token belongs to that key.
      clientId = smugmugKeyId(client);
    } else if (platform === 'misskey') {
      if (!misskeyEnabled(input.userId) || !input.misskey) return fail('unavailable');
      const pending = input.misskey;
      const identity = await withInstanceBudget(INSTANCE_FINISH_MS, () => finishMisskeyAuthorization(pending, code));
      identities = identity ? [identity] : [];
      profile = identity?.profile ?? null;
      // The server stands in for a client id: the token belongs to it.
      clientId = input.misskey.host;
    } else if (platform === 'pixelfed') {
      if (!pixelfedEnabled(input.userId) || !input.pixelfed) return fail('unavailable');
      const pending = input.pixelfed;
      const identity = await withInstanceBudget(INSTANCE_FINISH_MS, () => exchangePixelfedCode(pending, code));
      identities = identity ? [identity] : [];
      profile = identity?.profile ?? null;
      clientId = input.pixelfed.clientId;
    } else if (platform === 'mastodon') {
      if (!mastodonAppEnabled(input.userId) || !input.mastodon) return fail('unavailable');
      const pending = input.mastodon;
      const identity = await withInstanceBudget(INSTANCE_FINISH_MS, () => exchangeMastodonInstanceCode(pending, code));
      identities = [identity];
      profile = identity.profile;
      clientId = input.mastodon.clientId;
    } else if (platform === 'bluesky') {
      if (!blueskyEnabled(input.userId) || !input.bluesky) return fail('unavailable');
      const result = await finishBlueskyAuthorization(input.bluesky, code, iss);
      identities = [result.identity];
      blueskySession = JSON.stringify(result.session);
      clientId = BLUESKY_CLIENT_ID;
    } else if (platform === 'vk') {
      const client = vkConfig(input.userId);
      if (!client || !input.vk) return fail('unavailable');
      // VK ID returns the device_id next to the code; every later token request repeats it.
      const deviceId = answer.extra?.device_id ?? null;
      const state = answer.extra?.state;
      if (!vkDeviceId(deviceId) || !state) return fail('provider_error');
      const identity = await exchangeVkCode(client, { code, verifier: input.vk.verifier, deviceId, state });
      identities = [identity];
      vkDevice = identity.deviceId;
      clientId = client.clientId;
    } else if (platform === 'ok') {
      const client = okConfig(input.userId);
      if (!client) return fail('unavailable');
      // The code lives two minutes: it is exchanged right away, then the rights the uploads need are checked.
      identities = [await exchangeOkCode(client, code)];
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
    } else if (platform === 'blogger') {
      const client = bloggerConfig(input.userId);
      if (!client || !input.blogger) return fail('unavailable');
      // One consent, every blog of the Google account: each blog becomes a channel sharing the grant.
      identities = await exchangeBloggerCode(client, { code, verifier: input.blogger.verifier });
      clientId = client.clientId;
    } else {
      const client = connectClient(platform, input.userId);
      if (!client) return fail('unavailable');
      clientId = client.clientId;
      if (platform === 'wordpress') {
        const identity = await exchangeWordpressCode(client, code);
        identities = identity ? [identity] : [];
        profile = identity?.profile ?? null;
      } else {
        identities = platform === 'tumblr' ? [await exchangeTumblrCode(client, code)]
          : grantChannelPlatform(platform) ? [await exchangeGrantCode(platform, client, code)]
          : await exchangeSocialCode(platform, code);
      }
    }
    if (identities.length === 0) return fail(platform === 'facebook' ? 'facebook_no_page' : 'social_no_channel');
    const connected: string[] = [];
    await db.$transaction(async (tx) => {
      for (const identity of identities) {
        const id = platform === 'bluesky' ? blueskyChannelId(identity.remoteId)
          : platform === 'tumblr' ? tumblrChannelId(identity.remoteId)
          : platform === 'vk' ? vkChannelId(identity.remoteId)
          : platform === 'ok' ? okChannelId(identity.remoteId)
          : platform === 'x' ? xChannelId(identity.remoteId)
          : platform === 'misskey' ? misskeyChannelId(identity.remoteId, input.misskey!.host)
          : platform === 'pixelfed' ? pixelfedChannelId(identity.remoteId, input.pixelfed!.host)
          : platform === 'mastodon' ? mastodonChannelId(identity.remoteId, input.mastodon!.host)
          : platform === 'wordpress' ? wordpressChannelId(identity.remoteId)
          : platform === 'blogger' ? bloggerChannelId(identity.remoteId)
          : platform === 'smugmug' ? smugmugChannelId(identity.remoteId)
          : grantChannelPlatform(platform) ? grantChannelId(platform, identity.remoteId) : channelId(platform, identity.remoteId);
        const provider = platform === 'bluesky' ? BLUESKY_PROVIDER : platform === 'tumblr' ? TUMBLR_PROVIDER : platform === 'vk' ? VK_PROVIDER
          : platform === 'ok' ? OK_PROVIDER
          : platform === 'x' ? X_PROVIDER : platform === 'misskey' ? MISSKEY_PROVIDER : platform === 'pixelfed' ? PIXELFED_PROVIDER
          : platform === 'wordpress' ? WORDPRESS_PROVIDER : platform === 'blogger' ? BLOGGER_PROVIDER : platform === 'mastodon' ? MASTODON_PROVIDER
          : platform === 'smugmug' ? SMUGMUG_PROVIDER
          : grantChannelPlatform(platform) ? 'autopost_' + platform : accountProvider(platform);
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
          expires_at: identity.expiresAt, scope: identity.scope,
          // SmugMug signs every request with OAuth 1.0a: refresh_token holds the access token secret, not a refresh token.
          token_type: blueskySession ? 'DPoP' : platform === 'smugmug' ? 'OAuth1' : 'Bearer',
          session_state: clientId,
          // Bluesky tokens are bound to this sign-in's DPoP key and authorization server; they travel together, sealed.
          ...(blueskySession ? { id_token: sealToken(blueskySession, `${context}:session`) } : {}),
          // VK tokens are renewed with the device_id of the sign-in; it travels sealed with them.
          ...(vkDevice ? { id_token: sealToken(vkDevice, `${context}:device`) } : {}),
          // Misskey, Pixelfed, Mastodon and WordPress.com: the server or blog and the limits it announced (instance-profile.ts).
          ...(profile && (platform === 'misskey' || platform === 'pixelfed' || platform === 'mastodon' || platform === 'wordpress' || platform === 'smugmug')
            ? { id_token: sealProfile(input.userId, platform, id, profile) } : {}),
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
    return { status: 'ok', channelId: connected[0], count: String(connected.length) };
  } catch (error) {
    // Provider errors can contain secrets in URLs. Never echo or log raw exceptions; the note keeps only step and status.
    log.warn('Channel connection failed', { platform, reason: failureNote(error) });
    return fail(error instanceof Error && (error.message === 'channel_taken' || error.message === 'pinterest_no_board'
      || error.message === 'bluesky_other_account' || error.message === 'tumblr_no_blog'
      || error.message === 'blogger_no_blog') ? error.message
      : error instanceof AutopostError && error.code === 'plan_limit' ? 'plan_limit'
      : error instanceof SocialApiError && (error.providerCode === 'smugmug_album_refused' || error.providerCode === 'smugmug_no_album')
        ? error.providerCode
      : error instanceof SocialApiError && error.providerCode === 'scope_missing' ? 'social_scope_missing' : 'provider_error');
  }
}
