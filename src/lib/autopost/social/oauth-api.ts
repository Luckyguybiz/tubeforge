import { z } from 'zod';
import { SocialApiError } from './api';
import { socialConfig, type SocialPlatform } from './config';

export interface SocialIdentity {
  remoteId: string;
  title: string;
  thumbnail: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
  scope: string;
}

const TikToken = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1), open_id: z.string().min(1),
  expires_in: z.number().positive(), scope: z.string(),
});

async function json(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res) throw new SocialApiError('network', true);
  const body = await res.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new SocialApiError('invalid_response');
  if (!res.ok || (body.error && body.error.code !== 'ok')) {
    const code = typeof body.error === 'string' ? body.error : String(body.error?.code ?? '');
    throw new SocialApiError(res.status === 401 || /invalid_grant|invalid_token|invalid_client|access_denied/.test(code) ? 'auth' : 'rejected');
  }
  return body;
}

export function socialAuthorizationUrl(platform: SocialPlatform, state: string): string {
  const cfg = socialConfig(platform);
  if (!cfg) throw new Error('Social provider is not configured');
  const url = new URL(platform === 'tiktok' ? 'https://www.tiktok.com/v2/auth/authorize/' : `https://www.facebook.com/${cfg.graphVersion}/dialog/oauth`);
  url.searchParams.set(platform === 'tiktok' ? 'client_key' : 'client_id', cfg.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', cfg.callback);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', platform === 'tiktok' ? 'user.info.basic,video.publish' : 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement');
  if (platform === 'instagram') url.searchParams.set('auth_type', 'rerequest');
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

export async function exchangeSocialCode(platform: SocialPlatform, code: string): Promise<SocialIdentity[]> {
  const cfg = socialConfig(platform);
  if (!cfg) throw new Error('Social provider is not configured');
  if (platform === 'tiktok') {
    const token = await tikTokenRequest({ code });
    const raw = await json('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    const profile = z.object({ data: z.object({ user: z.object({ open_id: z.string(), display_name: z.string(), avatar_url: z.string().optional() }) }) }).parse(raw).data.user;
    if (profile.open_id !== token.open_id) throw new SocialApiError('auth');
    return [{ remoteId: token.open_id, title: profile.display_name, thumbnail: profile.avatar_url ?? null,
      accessToken: token.access_token, refreshToken: token.refresh_token,
      expiresAt: Math.floor(Date.now() / 1000) + token.expires_in, scope: token.scope }];
  }
  const graph = `https://graph.facebook.com/${cfg.graphVersion}`;
  const metaToken = async (params: Record<string, string>) => z.object({ access_token: z.string().min(1) }).parse(
    await json(`${graph}/oauth/access_token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params }) }));
  const short = await metaToken({ redirect_uri: cfg.callback, code });
  const long = await metaToken({ grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token });
  const permissions = z.object({ data: z.array(z.object({ permission: z.string(), status: z.string() })) })
    .parse(await json(`${graph}/me/permissions`, { headers: { Authorization: `Bearer ${long.access_token}` } }));
  const granted = new Set(permissions.data.filter(p => p.status === 'granted').map(p => p.permission));
  if (!['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement'].every(p => granted.has(p))) {
    throw new SocialApiError('auth', false, false, 'scope_missing');
  }
  const identities: SocialIdentity[] = [];
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const url = new URL(`${graph}/me/accounts`);
    url.searchParams.set('fields', 'id,name,access_token,instagram_business_account{id,username,profile_picture_url}');
    url.searchParams.set('limit', '100');
    if (after) url.searchParams.set('after', after);
    const data = z.object({
      data: z.array(z.object({ access_token: z.string(), instagram_business_account: z.object({ id: z.string(), username: z.string(), profile_picture_url: z.string().optional() }).optional() })),
      paging: z.object({ next: z.string().optional(), cursors: z.object({ after: z.string().optional() }).optional() }).optional(),
    }).parse(await json(url.toString(), { headers: { Authorization: `Bearer ${long.access_token}` } }));
    for (const pageAccount of data.data) {
      const ig = pageAccount.instagram_business_account;
      if (ig) identities.push({ remoteId: ig.id, title: ig.username, thumbnail: ig.profile_picture_url ?? null,
        accessToken: pageAccount.access_token, refreshToken: null, expiresAt: null,
        scope: 'instagram_basic,instagram_content_publish,pages_read_engagement' });
    }
    if (!data.paging?.next || !data.paging.cursors?.after) break;
    after = data.paging.cursors.after;
  }
  return identities;
}
