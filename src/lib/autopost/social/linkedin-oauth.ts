import { z } from 'zod';
import type { SocialIdentity } from './oauth-api';

type Client = { clientId: string; clientSecret: string };
const redirect = 'https://tubeforge.co/api/v1/auth/linkedin/callback';
const required = ['openid', 'profile', 'w_member_social'];
const oauth = 'https://www.linkedin.com/oauth/v2/';

export function linkedinMemberAuthorizationUrl(clientId: string, state: string) {
  if (!clientId || !state) throw new Error('Missing LinkedIn connection context');
  const u = new URL('authorization', oauth);
  u.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirect,
    state, scope: required.join(' ') }).toString();
  return u.toString();
}

async function json(url: string, options: RequestInit) {
  const res = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error('LinkedIn authorization returned HTTP ' + res.status);
  return res.json();
}

export async function linkedInMemberProfile(accessToken:string) {
  return z.object({sub:z.string().regex(/^[\w-]+$/),name:z.string().min(1),picture:z.string().url().optional()})
    .parse(await json('https://api.linkedin.com/v2/userinfo',{headers:{Authorization:'Bearer '+accessToken}}));
}

// The callback must first consume the signed-in member's one-time studio state.
export async function exchangeLinkedInMemberCode(client: Client, code: string): Promise<SocialIdentity> {
  if (!client.clientId || !client.clientSecret || !code) throw new Error('Incomplete LinkedIn authorization');
  const credentials = {client_id:client.clientId, client_secret:client.clientSecret};
  const token = z.object({ access_token:z.string().min(1), expires_in:z.number().positive(),
    refresh_token:z.string().min(1).optional() }).parse(await json(oauth+'accessToken',{
    method:'POST', body:new URLSearchParams({...credentials, redirect_uri:redirect, grant_type:'authorization_code', code}),
  }));
  const grant = z.object({active:z.literal(true), client_id:z.string().optional(), scope:z.string(),
    auth_type:z.literal('3L').optional()}).parse(await json(oauth+'introspectToken',{
    method:'POST', body:new URLSearchParams({...credentials,token:token.access_token}),
  }));
  if (grant.client_id && grant.client_id !== client.clientId) throw new Error('Wrong LinkedIn application');
  const scopes = new Set(grant.scope.split(/[ ,]+/));
  if (!required.every(s=>scopes.has(s))) throw new Error('Missing LinkedIn member permissions');
  const profile = await linkedInMemberProfile(token.access_token);
  return {remoteId:profile.sub, title:profile.name, thumbnail:profile.picture ?? null,accessToken:token.access_token,
    refreshToken:token.refresh_token ?? null, expiresAt:Math.floor(Date.now()/1000)+token.expires_in,scope:grant.scope};
}
