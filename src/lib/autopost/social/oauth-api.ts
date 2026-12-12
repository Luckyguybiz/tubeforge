import { z } from 'zod';
import { SocialApiError } from './api';
import { channelId, socialConfig, type SocialPlatform } from './config';
import { metaId, rememberMetaAppUser, type MetaLoginApp } from './meta-app-users';

export interface SocialIdentity {
  remoteId: string;
  title: string;
  thumbnail: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
  scope: string;
}

const directScopes = ['instagram_business_basic', 'instagram_business_content_publish'];
const expiringInstagramToken = z.object({ access_token: z.string().min(1), expires_in: z.number().int().positive() });

export async function renewInstagramToken(accessToken: string) {
  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: accessToken }).toString();
  return expiringInstagramToken.parse(await json(url.toString()));
}

const TikToken = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1), open_id: z.string().min(1),
  expires_in: z.number().positive(), scope: z.string(),
});

const META_PAGE_FIELDS = 'id,access_token,instagram_business_account{id,username,profile_picture_url}';
const MetaPage = z.object({
  id: z.string().optional(),
  access_token: z.string().min(1).optional(),
  instagram_business_account: z.object({ id: z.string(), username: z.string(), profile_picture_url: z.string().optional() }).nullish(),
});

function instagramIdentity(page: z.infer<typeof MetaPage>): SocialIdentity | null {
  const ig = page.instagram_business_account;
  if (!ig || !page.access_token) return null;
  return { remoteId: ig.id, title: ig.username, thumbnail: ig.profile_picture_url ?? null,
    accessToken: page.access_token, refreshToken: null, expiresAt: null,
    scope: 'instagram_basic,instagram_content_publish,pages_read_engagement' };
}

async function json(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const res = await fetch(url, { ...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res || res.status >= 500) throw new SocialApiError('network', true);
  if (res.status === 429) throw new SocialApiError('quota', true);
  const body = await res.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new SocialApiError('invalid_response');
  if (!res.ok || (body.error && body.error.code !== 'ok')) {
    const code = typeof body.error === 'string' ? body.error : String(body.error?.code ?? '');
    throw new SocialApiError(res.status === 401 || code === '190' || /invalid_grant|invalid_token|invalid_client|access_denied/.test(code) ? 'auth' : 'rejected');
  }
  return body;
}

/**
 * Records the app-scoped id that Meta's deauthorize and deletion callbacks name the person by (meta-app-users.ts).
 * Never fails the connection: a missing id is filled later by scripts/autopost-meta-app-users.ts.
 */
async function keepAppUser(app: MetaLoginApp, appUserId: unknown, platform: SocialPlatform, identities: SocialIdentity[]) {
  try {
    if (identities.length && metaId(appUserId)) await rememberMetaAppUser(app, appUserId, identities.map(identity => channelId(platform, identity.remoteId)));
  } catch { /* left to the backfill */ }
}

/** The app-scoped Facebook user id when the token inspection did not give it; undefined on any failure. */
async function facebookUserId(graph: string, headers: Record<string, string>): Promise<unknown> {
  const url = new URL(`${graph}/me`);
  url.searchParams.set('fields', 'id');
  return (await json(url.toString(), { headers }).catch(() => null))?.id;
}

export function socialAuthorizationUrl(platform: SocialPlatform, state: string): string {
  const cfg = socialConfig(platform);
  if (!cfg) throw new Error('Social provider is not configured');
  const instagramUrl = cfg.direct ? 'https://www.instagram.com/oauth/authorize' : `https://www.facebook.com/${cfg.graphVersion}/dialog/oauth`;
  const url = new URL(platform === 'tiktok' ? 'https://www.tiktok.com/v2/auth/authorize/' : instagramUrl);
  url.searchParams.set(platform === 'tiktok' ? 'client_key' : 'client_id', cfg.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', cfg.callback);
  url.searchParams.set('state', state);
  const instagramScopes = cfg.direct ? directScopes.join(',') : 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement';
  url.searchParams.set('scope', platform === 'tiktok' ? 'user.info.basic,video.publish'
    : platform === 'facebook' ? FACEBOOK_SCOPES.join(',') : instagramScopes);
  if (platform === 'tiktok') url.searchParams.set('disable_auto_auth', '1');
  else if (cfg.direct) {
    url.searchParams.set('enable_fb_login', 'false');
    url.searchParams.set('force_reauth', 'true');
  } else url.searchParams.set('auth_type', 'rerequest');
  return url.toString();
}

export async function tikTokenRequest(grant: { code: string } | { refresh_token: string }) {
  const cfg = socialConfig('tiktok');
  if (!cfg) throw new Error('TikTok is not configured');
  const params = new URLSearchParams({ client_key: cfg.clientId, client_secret: cfg.clientSecret,
    ...('code' in grant ? { grant_type: 'authorization_code', code: grant.code, redirect_uri: cfg.callback } : { grant_type: 'refresh_token', refresh_token: grant.refresh_token }),
  });
  const raw = await json('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params,
  });
  const token = TikToken.parse(raw);
  if (!token.scope.split(/[ ,]+/).includes('video.publish')) throw new SocialApiError('auth', false, false, 'scope_missing');
  return token;
}

export async function getTikTokProfile(accessToken: string, openId: string) {
  const raw = await json('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const profile = z.object({ data: z.object({ user: z.object({ open_id: z.string(), display_name: z.string(), avatar_url: z.string().optional() }) }) }).parse(raw).data.user;
  if (profile.open_id !== openId) throw new SocialApiError('auth');
  return profile;
}

/** Facebook Login permissions for publishing Reels to a Page the person manages. */
export const FACEBOOK_SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'];
const FacebookPage = z.object({
  id: z.string().regex(/^\d{1,40}$/), name: z.string().min(1), access_token: z.string().min(1).optional(),
  tasks: z.array(z.string()).optional(),
  picture: z.object({ data: z.object({ url: z.string().url().optional() }).optional() }).optional(),
});
function facebookIdentity(page: z.infer<typeof FacebookPage>): SocialIdentity | null {
  // Reels need a Page token of someone allowed to create content on that Page.
  if (!page.access_token || (page.tasks && !page.tasks.includes('CREATE_CONTENT'))) return null;
  return { remoteId: page.id, title: page.name, thumbnail: page.picture?.data?.url ?? null,
    accessToken: page.access_token, refreshToken: null, expiresAt: null, scope: FACEBOOK_SCOPES.join(',') };
}

async function facebookPages(graph: string, userToken: string, appId: string): Promise<{ identities: SocialIdentity[]; appUserId: unknown }> {
  const headers = { Authorization: `Bearer ${userToken}` };
  const fields = 'id,name,access_token,tasks,picture{url}';
  const identities = new Map<string, SocialIdentity>();
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const url = new URL(`${graph}/me/accounts`);
    url.searchParams.set('fields', fields);
    url.searchParams.set('limit', '100');
    if (after) url.searchParams.set('after', after);
    const data = z.object({
      data: z.array(FacebookPage),
      paging: z.object({ next: z.string().optional(), cursors: z.object({ after: z.string().optional() }).optional() }).optional(),
    }).parse(await json(url.toString(), { headers }));
    for (const item of data.data) {
      const identity = facebookIdentity(item);
      if (identity && !identities.has(identity.remoteId)) identities.set(identity.remoteId, identity);
    }
    if (!data.paging?.next || !data.paging.cursors?.after) break;
    after = data.paging.cursors.after;
  }
  // Business-portfolio Pages appear only as explicit targets of the granted permission.
  const debugUrl = new URL(`${graph}/debug_token`);
  debugUrl.searchParams.set('input_token', userToken);
  const inspection = await json(debugUrl.toString(), { headers }).catch(() => null);
  let appUserId: unknown;
  if (inspection) {
    const { data: token } = z.object({ data: z.object({
      app_id: z.string(), is_valid: z.boolean(), user_id: z.unknown().optional(),
      granular_scopes: z.array(z.object({ scope: z.string(), target_ids: z.array(z.string()).optional() })).default([]),
    }) }).parse(inspection);
    if (!token.is_valid || token.app_id !== appId) throw new SocialApiError('auth');
    appUserId = token.user_id;
    const targets = token.granular_scopes.find(grant => grant.scope === 'pages_manage_posts')?.target_ids ?? [];
    for (const pageId of targets.slice(0, 50)) {
      if (identities.has(pageId) || !/^\d{1,40}$/.test(pageId)) continue;
      const url = new URL(`${graph}/${pageId}`);
      url.searchParams.set('fields', fields);
      const raw = await json(url.toString(), { headers }).catch(() => null);
      const parsed = raw ? FacebookPage.safeParse(raw) : null;
      const identity = parsed?.success && parsed.data.id === pageId ? facebookIdentity(parsed.data) : null;
      if (identity) identities.set(identity.remoteId, identity);
    }
  }
  return { identities: [...identities.values()], appUserId };
}

export async function exchangeSocialCode(platform: SocialPlatform, code: string): Promise<SocialIdentity[]> {
  const cfg = socialConfig(platform);
  if (!cfg) throw new Error('Social provider is not configured');
  if (platform === 'tiktok') {
    const token = await tikTokenRequest({ code });
    const profile = await getTikTokProfile(token.access_token, token.open_id);
    return [{ remoteId: token.open_id, title: profile.display_name, thumbnail: profile.avatar_url ?? null,
      accessToken: token.access_token, refreshToken: token.refresh_token,
      expiresAt: Math.floor(Date.now() / 1000) + token.expires_in, scope: token.scope }];
  }
  if (cfg.direct) {
    const raw = await json('https://api.instagram.com/oauth/access_token', {
      method: 'POST', body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret,
        grant_type: 'authorization_code', redirect_uri: cfg.callback, code }),
    });
    const shortToken = z.object({ access_token: z.string().min(1),
      permissions: z.union([z.string(), z.array(z.string())]),
    });
    const short = Array.isArray(raw.data) ? z.array(shortToken).length(1).parse(raw.data)[0] : shortToken.parse(raw);
    const granted = typeof short.permissions === 'string' ? short.permissions.split(/[, ]+/) : short.permissions;
    if (!directScopes.every(scope => granted.includes(scope))) throw new SocialApiError('auth', false, false, 'scope_missing');
    const exchange = new URL('https://graph.instagram.com/access_token');
    exchange.search = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: cfg.clientSecret,
      access_token: short.access_token }).toString();
    const token = expiringInstagramToken.parse(await json(exchange.toString()));
    const me = new URL(`https://graph.instagram.com/${cfg.graphVersion}/me`);
    // `id` is the app-scoped id that Instagram's deauthorize and deletion requests carry; `user_id` names the channel.
    me.searchParams.set('fields', 'id,user_id,username,profile_picture_url');
    const profileBody = await json(me.toString(), { headers: { Authorization: `Bearer ${token.access_token}` } });
    const profile = z.object({ user_id: z.string().regex(/^\d+$/), username: z.string().min(1),
      profile_picture_url: z.string().url().nullish() }).parse(profileBody);
    const identities = [{ remoteId: profile.user_id, title: profile.username, thumbnail: profile.profile_picture_url ?? null,
      accessToken: token.access_token, refreshToken: null, expiresAt: Math.floor(Date.now() / 1000) + token.expires_in,
      scope: directScopes.join(',') }];
    await keepAppUser('instagram', profileBody.id, 'instagram', identities);
    return identities;
  }
  const graph = `https://graph.facebook.com/${cfg.graphVersion}`;
  const metaToken = async (params: Record<string, string>) => z.object({ access_token: z.string().min(1) }).parse(
    await json(`${graph}/oauth/access_token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params }) }));
  const short = await metaToken({ redirect_uri: cfg.callback, code });
  // Page tokens obtained with a long-lived user token do not expire.
  const long = await metaToken({ grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token });
  const headers = { Authorization: `Bearer ${long.access_token}` };
  const permissions = z.object({ data: z.array(z.object({ permission: z.string(), status: z.string() })) })
    .parse(await json(`${graph}/me/permissions`, { headers }));
  const granted = new Set(permissions.data.filter(p => p.status === 'granted').map(p => p.permission));
  if (platform === 'facebook') {
    if (!FACEBOOK_SCOPES.every(p => granted.has(p))) throw new SocialApiError('auth', false, false, 'scope_missing');
    const pages = await facebookPages(graph, long.access_token, cfg.clientId);
    const appUserId = metaId(pages.appUserId) || !pages.identities.length ? pages.appUserId : await facebookUserId(graph, headers);
    await keepAppUser('facebook', appUserId, 'facebook', pages.identities);
    return pages.identities;
  }
  if (!['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement'].every(p => granted.has(p))) {
    throw new SocialApiError('auth', false, false, 'scope_missing');
  }
  const identities = new Map<string, SocialIdentity>();
  const listedPages = new Set<string>();
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const url = new URL(`${graph}/me/accounts`);
    url.searchParams.set('fields', META_PAGE_FIELDS);
    url.searchParams.set('limit', '100');
    if (after) url.searchParams.set('after', after);
    const data = z.object({
      data: z.array(MetaPage),
      paging: z.object({ next: z.string().optional(), cursors: z.object({ after: z.string().optional() }).optional() }).optional(),
    }).parse(await json(url.toString(), { headers }));
    for (const pageAccount of data.data) {
      const identity = instagramIdentity(pageAccount);
      if (!identity) continue;
      if (!identities.has(identity.remoteId)) identities.set(identity.remoteId, identity);
      if (pageAccount.id) listedPages.add(pageAccount.id);
    }
    if (!data.paging?.next || !data.paging.cursors?.after) break;
    after = data.paging.cursors.after;
  }
  // A grant can mix Pages returned above with business-portfolio Pages that
  // Meta only exposes by their explicit target IDs.
  let lookupFailure: SocialApiError | undefined;
  async function readSupplement(url: URL) {
    try {
      return await json(url.toString(), { headers });
    } catch (error) {
      if (!(error instanceof SocialApiError) || (error.code !== 'network' && error.code !== 'rejected')) throw error;
      lookupFailure = error;
      return null;
    }
  }

  const debugUrl = new URL(`${graph}/debug_token`);
  debugUrl.searchParams.set('input_token', long.access_token);
  const inspection = await readSupplement(debugUrl);
  let appUserId: unknown;
  if (inspection) {
    const { data: token } = z.object({ data: z.object({
      app_id: z.string(), is_valid: z.boolean(), user_id: z.unknown().optional(),
      granular_scopes: z.array(z.object({ scope: z.string(), target_ids: z.array(z.string()).optional() })).default([]),
    }) }).parse(inspection);
    if (!token.is_valid || token.app_id !== cfg.clientId) throw new SocialApiError('auth');
    appUserId = token.user_id;

    const targets = new Map(token.granular_scopes.map(grant => [grant.scope, new Set(grant.target_ids)]));
    for (const pageId of targets.get('pages_show_list') ?? []) {
      if (listedPages.has(pageId) || !/^\d+$/.test(pageId) || !targets.get('pages_read_engagement')?.has(pageId)) continue;
      const url = new URL(`${graph}/${pageId}`);
      url.searchParams.set('fields', META_PAGE_FIELDS);
      const raw = await readSupplement(url);
      if (!raw) {
        if (lookupFailure?.code === 'network') break;
        continue;
      }
      const page = MetaPage.parse(raw);
      const identity = instagramIdentity(page);
      if (page.id !== pageId || !identity || identities.has(identity.remoteId)) continue;
      if (targets.get('instagram_basic')?.has(identity.remoteId) && targets.get('instagram_content_publish')?.has(identity.remoteId)) {
        identities.set(identity.remoteId, identity);
      }
    }
  }
  // An unavailable supplemental Page does not discard other confirmed accounts.
  // If nothing was discovered, keep provider failure distinct from an empty grant.
  if (!identities.size && lookupFailure) throw lookupFailure;
  const accounts = [...identities.values()];
  if (!metaId(appUserId) && accounts.length) appUserId = await facebookUserId(graph, headers);
  await keepAppUser('facebook', appUserId, 'instagram', accounts);
  return accounts;
}
