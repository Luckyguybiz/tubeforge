import { z } from 'zod';
import type { SocialIdentity } from './oauth-api';

const graph = 'https://graph.threads.com';
const redirect = 'https://tubeforge.co/api/v1/auth/threads/callback';
const scopes = ['threads_basic','threads_content_publish'];

export function threadsAuthorizationUrl(clientId:string,state:string) {
  if (!clientId || !state) throw new Error('Missing Threads authorization context');
  const url = new URL('https://www.threads.com/oauth/authorize');
  url.search = new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',scope:scopes.join(','),state}).toString();
  return url.toString();
}

async function json(url:URL, init:RequestInit) {
  const result = await fetch(url, {...init, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(20_000)});
  if (!result.ok) throw new Error('Threads authorization returned HTTP '+result.status);
  return result.json();
}

export async function exchangeThreadsCode(client:{clientId:string;clientSecret:string},code:string):Promise<SocialIdentity> {
  if (!client.clientId || !client.clientSecret || !code) throw new Error('Incomplete Threads authorization');
  const short = z.object({access_token:z.string().min(1),permissions:z.array(z.string()).optional()})
    .parse(await json(new URL('/oauth/access_token',graph),{method:'POST',body:new URLSearchParams({
      client_id:client.clientId,client_secret:client.clientSecret,redirect_uri:redirect,grant_type:'authorization_code',code,
    })}));
  const exchange = new URL('/access_token',graph);
  exchange.search = new URLSearchParams({grant_type:'th_exchange_token',client_secret:client.clientSecret,access_token:short.access_token}).toString();
  const token = z.object({access_token:z.string().min(1),expires_in:z.number().int().positive()}).parse(await json(exchange,{}));
  const me = new URL('/v1.0/me',graph);
  me.searchParams.set('fields','id,username,threads_profile_picture_url');
  const profile = z.object({id:z.string().regex(/^\d+$/),username:z.string().min(1),threads_profile_picture_url:z.string().url().nullish()})
    .parse(await json(me,{headers:{Authorization:'Bearer '+token.access_token}}));
  return {remoteId:profile.id,title:profile.username,thumbnail:profile.threads_profile_picture_url ?? null,
    accessToken:token.access_token,refreshToken:null,expiresAt:Math.floor(Date.now()/1000)+token.expires_in,scope:(short.permissions??[]).join(' ')};
}
