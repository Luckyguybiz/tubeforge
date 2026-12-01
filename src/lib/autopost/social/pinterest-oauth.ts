import { z } from 'zod';
import type { SocialIdentity } from './oauth-api';

const callback = 'https://tubeforge.co/api/v1/auth/pinterest/callback';
// Pinterest v5 lists boards:write for POST /pins even when the destination board already exists.
const baseScopes = ['user_accounts:read','boards:read','boards:write','pins:read','pins:write'];
const privateScopes = ['boards:read_secret','pins:write_secret'];
export function pinterestSecretBoards(scope: string) {
  const granted = new Set(scope.split(/[ ,]+/));
  return privateScopes.every(s=>granted.has(s));
}

export function pinterestAuthorizationUrl(clientId:string,state:string,includeSecretBoards:boolean) {
  if (!clientId || !state) throw new Error('Missing Pinterest connection context');
  const url = new URL('https://www.pinterest.com/oauth/');
  url.search = new URLSearchParams({client_id:clientId,state,response_type:'code',redirect_uri:callback,
    scope:(includeSecretBoards ? [...baseScopes,...privateScopes] : baseScopes).join(',')}).toString();
  return url.toString();
}

export async function exchangePinterestCode(client:{clientId:string;clientSecret:string},code:string,includeSecretBoards = false):Promise<SocialIdentity> {
  if (!client.clientId || !client.clientSecret || !code) throw new Error('Incomplete Pinterest authorization');
  const options = {redirect:'error' as const,signal:AbortSignal.timeout(20_000)};
  const response=await fetch('https://api.pinterest.com/v5/oauth/token',{...options,method:'POST',
    headers:{Authorization:'Basic '+Buffer.from(client.clientId+':'+client.clientSecret).toString('base64')},
    body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:callback}),
  });
  if (!response.ok) throw new Error('Pinterest token exchange returned HTTP '+response.status);
  const token=z.object({access_token:z.string().min(1),token_type:z.string().regex(/^bearer$/i),expires_in:z.number().positive(),
    scope:z.string(),refresh_token:z.string().min(1).optional()}).parse(await response.json());
  const granted=new Set(token.scope.split(/[ ,]+/));
  if (!baseScopes.every(s=>granted.has(s))) throw new Error('Missing Pinterest permissions');
  const profile=await fetch('https://api.pinterest.com/v5/user_account',{redirect:'error',signal:AbortSignal.timeout(20_000),headers:{Authorization:'Bearer '+token.access_token}});
  if (!profile.ok) throw new Error('Pinterest profile lookup returned HTTP '+profile.status);
  const account=z.object({id:z.string().regex(/^\d+$/),username:z.string().min(1),profile_image:z.string().url().nullish()}).parse(await profile.json());
  return {remoteId:account.id,title:account.username,thumbnail:account.profile_image??null,accessToken:token.access_token,
    refreshToken:token.refresh_token??null,expiresAt:Math.floor(Date.now()/1000)+token.expires_in,scope:[...baseScopes, ...(includeSecretBoards ? privateScopes.filter(s=>granted.has(s)) : [])].join(',')};
}

/** Pinterest access tokens last 30 days; the refresh token renews them without the person. */
export async function refreshPinterestToken(client:{clientId:string;clientSecret:string},refreshToken:string) {
  if (!client.clientId || !client.clientSecret || !refreshToken) throw new Error('Incomplete Pinterest renewal');
  const response=await fetch('https://api.pinterest.com/v5/oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20_000),
    headers:{Authorization:'Basic '+Buffer.from(client.clientId+':'+client.clientSecret).toString('base64')},
    body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refreshToken}),
  });
  if (!response.ok) throw new Error('Pinterest token renewal returned HTTP '+response.status);
  const token=z.object({access_token:z.string().min(1),expires_in:z.number().positive(),refresh_token:z.string().min(1).optional()}).parse(await response.json());
  return {accessToken:token.access_token,expiresAt:Math.floor(Date.now()/1000)+token.expires_in,refreshToken:token.refresh_token ?? null};
}
