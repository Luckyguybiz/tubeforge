import { z } from 'zod';
import type { SocialIdentity } from './oauth-api';

const callback = 'https://tubeforge.co/api/v1/auth/vimeo/callback';
export const VIMEO_ACCEPT = 'application/vnd.vimeo.*+json;version=3.4';
export const vimeoScopes = ['public', 'private', 'upload'];
/** Thrown when Vimeo issues a token without upload, which it does until the app is approved for uploads. */
export const VIMEO_UPLOAD_SCOPE_MISSING = 'vimeo_upload_scope_missing';

export function vimeoCanUpload(scope: string | null | undefined) {
  return (scope ?? '').split(/[ ,]+/).includes('upload');
}

export function vimeoAuthorizationUrl(clientId: string, state: string) {
  if (!clientId || !state) throw new Error('Missing Vimeo connection context');
  const url = new URL('https://api.vimeo.com/oauth/authorize');
  url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: callback, state, scope: vimeoScopes.join(' ') }).toString();
  return url.toString();
}

const token = z.object({
  access_token: z.string().min(1),
  token_type: z.string().regex(/^bearer$/i),
  scope: z.string(),
  user: z.object({ uri: z.string().regex(/^\/users\/\d{1,90}$/), name: z.string().nullish() }),
});

export async function exchangeVimeoCode(client: { clientId: string; clientSecret: string }, code: string): Promise<SocialIdentity> {
  if (!client.clientId || !client.clientSecret || !code) throw new Error('Incomplete Vimeo authorization');
  const response = await fetch('https://api.vimeo.com/oauth/access_token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: {
      Authorization: 'Basic ' + Buffer.from(client.clientId + ':' + client.clientSecret).toString('base64'),
      Accept: VIMEO_ACCEPT, 'Content-Type': 'application/json',
    },
    body: JSON.stringify({ grant_type: 'authorization_code', code, redirect_uri: callback }),
  });
  if (!response.ok) throw new Error('Vimeo token exchange returned HTTP ' + response.status);
  const granted = token.parse(await response.json());
  if (!vimeoCanUpload(granted.scope)) throw new Error(VIMEO_UPLOAD_SCOPE_MISSING);
  const scope = granted.scope.split(/[ ,]+/).filter(s => vimeoScopes.includes(s)).join(' ');
  return {
    remoteId: granted.user.uri.slice('/users/'.length), title: granted.user.name || 'Vimeo', thumbnail: null,
    // Vimeo authorization-code tokens do not expire and have no refresh token.
    accessToken: granted.access_token, refreshToken: null, expiresAt: null, scope,
  };
}
