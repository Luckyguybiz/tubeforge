import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const issuer = 'https://appleid.apple.com';
const publicKeys = createRemoteJWKSet(new URL(issuer + '/auth/keys'));
const encode = (data: unknown) => Buffer.from(JSON.stringify(data)).toString('base64url');
let signingKey: ReturnType<typeof createPrivateKey> | undefined;
let signingPath = '';

export function appleClient(audience: 'ios' | 'web') {
  return audience === 'ios' ? process.env.AUTOPOST_APPLE_IOS_CLIENT_ID : process.env.AUTOPOST_APPLE_WEB_CLIENT_ID;
}

export function appleSecret(client: string) {
  const team = process.env.AUTOPOST_APPLE_TEAM_ID;
  const kid = process.env.AUTOPOST_APPLE_KEY_ID;
  const path = process.env.AUTOPOST_APPLE_KEY_PATH;
  if (!team || !kid || !path || !client || ![appleClient('ios'), appleClient('web')].includes(client)) {
    throw new Error('Apple sign-in configuration missing');
  }
  if (!signingKey || signingPath !== path) {
    signingKey = createPrivateKey(readFileSync(path));
    signingPath = path;
  }
  const now = Math.floor(Date.now() / 1000);
  const body = encode({ alg: 'ES256', kid }) + '.' + encode({ iss: team, sub: client, aud: issuer, iat: now, exp: now + 600 });
  return body + '.' + sign('sha256', Buffer.from(body), { key: signingKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

let cachedWebCredentials: { clientId: string; clientSecret: string; renewAt: number; keyId: string; path: string } | undefined;

export function webAppleCredentials() {
  const clientId = appleClient('web');
  if (!clientId) return null;
  const keyId = process.env.AUTOPOST_APPLE_KEY_ID || '';
  const path = process.env.AUTOPOST_APPLE_KEY_PATH || '';
  if (!cachedWebCredentials || cachedWebCredentials.clientId !== clientId || cachedWebCredentials.keyId !== keyId ||
      cachedWebCredentials.path !== path || cachedWebCredentials.renewAt <= Date.now()) {
    try {
      cachedWebCredentials = { clientId, clientSecret: appleSecret(clientId), renewAt: Date.now() + 5 * 60000, keyId, path };
    } catch {
      return null;
    }
  }
  return { clientId, clientSecret: cachedWebCredentials.clientSecret };
}

export async function appleIdentity(token: string, client: string, nonce?: string) {
  const { payload } = await jwtVerify(token, publicKeys, { issuer, audience: client, algorithms: ['RS256'], requiredClaims: ['sub', 'iat', 'exp'] });
  if (!payload.sub || (nonce !== undefined && payload.nonce !== nonce)) throw new Error('Invalid Apple identity');
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  return { sub: payload.sub, email: verified && typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined };
}

export const appleCallback = 'https://tubeforge.co/api/auth/callback/apple';

export async function exchangeAppleCode(client: string, code: string, web = false) {
  const response = await fetch(issuer + '/auth/token', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: client, client_secret: appleSecret(client), ...(web ? { redirect_uri: appleCallback } : {}) }),
  });
  if (!response.ok) throw new Error('Apple did not accept the code');
  const tokens = await response.json();
  if (typeof tokens.id_token !== 'string' || !tokens.id_token || typeof tokens.refresh_token !== 'string' || !tokens.refresh_token) throw new Error('Incomplete Apple response');
  return { idToken: tokens.id_token as string, refreshToken: tokens.refresh_token as string };
}


export async function revokeAppleGrant(client: string, refreshToken: string) {
  const response = await fetch(issuer + '/auth/revoke', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ client_id: client, client_secret: appleSecret(client), token: refreshToken, token_type_hint: 'refresh_token' }),
  });
  return response.ok;
}
