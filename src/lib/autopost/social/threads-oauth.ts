import { z } from 'zod';
import type { SocialIdentity } from './oauth-api';

const graph = 'https://graph.threads.com';
const redirect = 'https://tubeforge.co/api/v1/auth/threads/callback';
const expiringToken = z.object({access_token:z.string().min(1),expires_in:z.number().int().positive()});
const scopes = ['threads_basic','threads_content_publish'];

export function threadsAuthorizationUrl(clientId:string,state:string) {
  if (!clientId || !state) throw new Error('Missing Threads authorization context');
  const url = new URL('https://www.threads.com/oauth/authorize');
  url.search = new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',scope:scopes.join(','),state}).toString();
  return url.toString();
}

export class ThreadsTokenRevoked extends Error {}

async function json(url:URL, init:RequestInit) {
  const result = await fetch(url, {...init, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(20_000)});
  if (!result.ok) {
    if (url.pathname==='/refresh_access_token' && (result.status===400 || result.status===401)) {
      const failure=await result.json().catch(()=>null);
      if (failure?.error?.code===190) throw new ThreadsTokenRevoked('Threads token is no longer valid');
    }
    throw new Error('Threads '+url.pathname+' returned HTTP '+result.status);
  }
  return result.json();
}

export async function exchangeThreadsCode(client:{clientId:string;clientSecret:string},code:string):Promise<SocialIdentity> {
  if (!client.clientId || !client.clientSecret || !code) throw new Error('Incomplete Threads authorization');
  const short = z.object({access_token:z.string().min(1)})
    .parse(await json(new URL('/oauth/access_token',graph),{method:'POST',body:new URLSearchParams({
      client_id:client.clientId,client_secret:client.clientSecret,redirect_uri:redirect,grant_type:'authorization_code',code,
    })}));
  const exchange = new URL('/access_token',graph);
  exchange.search = new URLSearchParams({grant_type:'th_exchange_token',client_secret:client.clientSecret,access_token:short.access_token}).toString();
  return verifiedIdentity(client, expiringToken.parse(await json(exchange,{})));
}

export async function renewThreadsToken(client:{clientId:string;clientSecret:string},accessToken:string) {
  const renew = new URL('/refresh_access_token',graph);
  renew.searchParams.set('grant_type','th_refresh_token');
  const token = expiringToken.parse(await json(renew,{headers:{Authorization:'Bearer '+accessToken}}));
  return verifiedIdentity(client,token);
}

async function verifiedIdentity(client:{clientId:string;clientSecret:string},token:z.infer<typeof expiringToken>):Promise<SocialIdentity> {
  const me = new URL('/v1.0/me',graph);
  me.searchParams.set('fields','id,username,threads_profile_picture_url');
  const profile = z.object({id:z.string().regex(/^\d+$/),username:z.string().min(1),threads_profile_picture_url:z.string().url().nullish()})
    .parse(await json(me,{headers:{Authorization:'Bearer '+token.access_token}}));
  const appExchange = new URL('/oauth/access_token',graph);
  appExchange.search = new URLSearchParams({client_id:client.clientId,client_secret:client.clientSecret,grant_type:'client_credentials'}).toString();
  const app = z.object({access_token:z.string().min(1)}).parse(await json(appExchange,{}));
  const inspect = new URL('/debug_token',graph);
  inspect.searchParams.set('input_token',token.access_token);
  // Threads omits app_id (and sometimes user_id) from debug_token. The code exchange already used our client secret,
  // so the token is ours; any identifier Threads does return must still match.
  const { data } = z.object({data:z.object({
    is_valid:z.literal(true),app_id:z.coerce.string().optional(),user_id:z.coerce.string().optional(),scopes:z.array(z.string()),
    expires_at:z.number().int().nonnegative().optional(),data_access_expires_at:z.number().int().nonnegative().optional(),
  })}).parse(await json(inspect,{headers:{Authorization:'Bearer '+app.access_token}}));
  if ((data.app_id!==undefined && data.app_id!==client.clientId) || (data.user_id!==undefined && data.user_id!==profile.id)
      || !data.scopes.includes('threads_basic')) {
    throw new Error('Threads did not confirm this profile grant');
  }
  const now=Math.floor(Date.now()/1000);
  const expiresAt=Math.min(now+token.expires_in,data.expires_at || Infinity,data.data_access_expires_at || Infinity);
  if (expiresAt<=now) throw new Error('Expired Threads grant');
  return {remoteId:profile.id,title:'@'+profile.username,thumbnail:profile.threads_profile_picture_url ?? null,
    accessToken:token.access_token,refreshToken:null,expiresAt,scope:scopes.filter(scope=>data.scopes.includes(scope)).join(' ')};
}
