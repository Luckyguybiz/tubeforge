/**
 * Bluesky through atproto OAuth as a confidential web client: client metadata document, PAR, PKCE,
 * DPoP-bound tokens with server nonces and private_key_jwt client assertions (ES256).
 * https://atproto.com/specs/oauth
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, type JsonWebKey, type KeyObject } from 'node:crypto';
import { z } from 'zod';
import { SocialApiError } from './api';
import { AtprotoHttpError, atRequest, errorCode, jsonOf, type AtResponse } from './atproto-net';
import { authServerMetadata, authServerOrigin, confirmAccountIssuer, IdentityError, normalizeAccount, resolveAccount } from './atproto-identity';

export const BLUESKY_CLIENT_ID = 'https://tubeforge.co/api/v1/auth/bluesky/client-metadata.json';
export const BLUESKY_CALLBACK = 'https://tubeforge.co/api/v1/auth/bluesky/callback';
/** transition:generic covers getServiceAuth for the video service, blob upload and creating the post record. */
export const BLUESKY_SCOPE = 'atproto transition:generic';
/** Sign-in without a handle starts at the Bluesky entryway that hosts most accounts. */
export const BLUESKY_ENTRYWAY = 'https://bsky.social';
const ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';

interface ClientKey { kid: string; key: KeyObject; jwk: Record<string, string> }
let keyCache: { raw: string; keys: ClientKey[] | null } | undefined;

/**
 * AUTOPOST_BLUESKY_CLIENT_KEYS: one private EC P-256 JWK with a kid, or {"keys":[...]}.
 * The first key signs new sessions; keep older keys listed until their sessions are gone (key rotation).
 */
export function blueskyClientKeys(): ClientKey[] | null {
  const raw = process.env.AUTOPOST_BLUESKY_CLIENT_KEYS ?? '';
  if (keyCache?.raw === raw) return keyCache.keys;
  let keys: ClientKey[] | null;
  try {
    const parsed = JSON.parse(raw) as { keys?: unknown };
    const list = (Array.isArray(parsed.keys) ? parsed.keys : [parsed]) as Record<string, unknown>[];
    keys = list.map(jwk => {
      if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.d !== 'string' || typeof jwk.kid !== 'string' || !/^[\w.-]{1,64}$/.test(jwk.kid)) {
        throw new Error('Invalid Bluesky client key');
      }
      const key = createPrivateKey({ key: jwk as JsonWebKey, format: 'jwk' });
      const pub = createPublicKey(key).export({ format: 'jwk' });
      return { kid: jwk.kid, key, jwk: { kty: 'EC', crv: 'P-256', x: String(pub.x), y: String(pub.y), kid: jwk.kid, alg: 'ES256', use: 'sig' } };
    });
    if (!keys.length || new Set(keys.map(k => k.kid)).size !== keys.length) keys = null;
  } catch { keys = null; }
  keyCache = { raw, keys };
  return keys;
}

/** Served at BLUESKY_CLIENT_ID. Authorization servers fetch it during PAR and later to re-check the keys. */
export function blueskyClientMetadata() {
  const keys = blueskyClientKeys();
  if (!keys) return null;
  return {
    client_id: BLUESKY_CLIENT_ID,
    application_type: 'web',
    client_name: 'Auto Post Scheduler',
    // Authorization servers require client_uri to be a parent URL of client_id (the product page is linked from there).
    client_uri: 'https://tubeforge.co',
    logo_uri: 'https://tubeforge.co/autopost/icon.png',
    tos_uri: 'https://tubeforge.co/autopost/en/terms',
    policy_uri: 'https://tubeforge.co/autopost/en/privacy',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    redirect_uris: [BLUESKY_CALLBACK],
    scope: BLUESKY_SCOPE,
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: 'ES256',
    dpop_bound_access_tokens: true,
    jwks: { keys: keys.map(k => k.jwk) },
  };
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');
function signJwt(header: Record<string, unknown>, payload: Record<string, unknown>, key: KeyObject) {
  const data = b64(header) + '.' + b64(payload);
  return data + '.' + sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

const PrivateJwk = z.object({ kty: z.literal('EC'), crv: z.literal('P-256'), x: z.string(), y: z.string(), d: z.string() });
export type DpopKey = z.infer<typeof PrivateJwk>;

export function newDpopKey(): DpopKey {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return PrivateJwk.parse(privateKey.export({ format: 'jwk' }));
}

/** RFC 9449 proof, unique per request; htu is the URL without query and fragment. */
export function dpopProof(dpopKey: DpopKey, method: string, url: string, nonce?: string, accessToken?: string) {
  const target = new URL(url);
  const { kty, crv, x, y } = dpopKey;
  return signJwt({ typ: 'dpop+jwt', alg: 'ES256', jwk: { kty, crv, x, y } }, {
    jti: randomBytes(16).toString('base64url'), htm: method, htu: target.origin + target.pathname, iat: Math.floor(Date.now() / 1000),
    ...(nonce ? { nonce } : {}), ...(accessToken ? { ath: sha256(accessToken) } : {}),
  }, createPrivateKey({ key: dpopKey, format: 'jwk' }));
}

/** RFC 7523 client authentication; the audience is the authorization server issuer. */
function clientAssertion(kid: string, issuer: string) {
  const key = blueskyClientKeys()?.find(k => k.kid === kid);
  if (!key) throw new SocialApiError('auth', false, false, 'client_changed');
  const now = Math.floor(Date.now() / 1000);
  return { client_id: BLUESKY_CLIENT_ID, client_assertion_type: ASSERTION_TYPE, client_assertion: signJwt(
    { alg: 'ES256', kid, typ: 'JWT' },
    { iss: BLUESKY_CLIENT_ID, sub: BLUESKY_CLIENT_ID, aud: issuer, jti: randomBytes(16).toString('base64url'), iat: now, exp: now + 60 },
    key.key,
  ) };
}

/** Server nonces rotate every few minutes; one per server origin is enough for this process. */
const nonces = new Map<string, string>();

/** One request with DPoP. A use_dpop_nonce refusal was not processed, so it is repeated once with the new nonce. */
export async function dpopRequest(dpopKey: DpopKey, url: string, init: {
  method: 'GET' | 'POST'; form?: () => Record<string, string>; json?: unknown; accessToken?: string; query?: Record<string, string>;
}): Promise<AtResponse> {
  const target = new URL(url);
  for (const [name, value] of Object.entries(init.query ?? {})) target.searchParams.set(name, value);
  for (let attempt = 0; ; attempt++) {
    const nonce = nonces.get(target.origin);
    const headers: Record<string, string> = { DPoP: dpopProof(dpopKey, init.method, target.toString(), nonce, init.accessToken) };
    if (init.accessToken) headers.Authorization = 'DPoP ' + init.accessToken;
    let body: string | undefined;
    if (init.form) { body = new URLSearchParams(init.form()).toString(); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
    else if (init.json !== undefined) { body = JSON.stringify(init.json); headers['Content-Type'] = 'application/json'; }
    const response = await atRequest(target, { method: init.method, headers, body });
    const fresh = response.headers['dpop-nonce'];
    if (fresh && /^[\x21-\x7e]{1,512}$/.test(fresh)) nonces.set(target.origin, fresh);
    const nonceRefused = (response.status === 400 && errorCode(jsonOf(response)) === 'use_dpop_nonce')
      || (response.status === 401 && /use_dpop_nonce/.test(response.headers['www-authenticate'] ?? ''));
    if (!nonceRefused || !fresh || fresh === nonce || attempt >= 1) return response;
  }
}

const TokenAnswer = z.object({
  access_token: z.string().min(1).max(8192), token_type: z.string(), expires_in: z.number().int().positive(),
  refresh_token: z.string().min(1).max(8192), scope: z.string(), sub: z.string(),
});

function tokenAnswer(response: AtResponse, step: string) {
  const body = jsonOf(response);
  if (response.status !== 200) throw new AtprotoHttpError(response.status, errorCode(body), step);
  const token = TokenAnswer.parse(body);
  const scopes = token.scope.split(' ');
  if (token.token_type.toLowerCase() !== 'dpop' || !scopes.includes('atproto') || !/^did:(plc|web):/.test(token.sub)) {
    throw new Error('Bluesky ' + step + ' answer is not an atproto session');
  }
  // Without the broad grant the video service token and the post cannot be created.
  if (!scopes.includes('transition:generic')) throw new SocialApiError('auth', false, false, 'scope_missing');
  return { ...token, expiresAt: Math.floor(Date.now() / 1000) + token.expires_in };
}

const Pending = z.object({
  issuer: z.string(), tokenEndpoint: z.string(), revocationEndpoint: z.string().nullable(),
  did: z.string().nullable(), verifier: z.string(), kid: z.string(), dpopKey: PrivateJwk,
});
export type BlueskyPending = z.infer<typeof Pending>;
export const BlueskyPendingSchema = Pending;

export const BlueskySession = z.object({
  v: z.literal(1), did: z.string(), pds: z.string(), issuer: z.string(), tokenEndpoint: z.string(),
  revocationEndpoint: z.string().nullable(), kid: z.string(), dpopKey: PrivateJwk,
});
export type BlueskySession = z.infer<typeof BlueskySession>;

/** Resolves the account (or the entryway), then pushes the authorization request. */
export async function startBlueskyAuthorization(account: string | null, state: string) {
  const keys = blueskyClientKeys();
  if (!keys) throw new SocialApiError('auth', false, false, 'client_changed');
  let expected: string | null = null;
  let hint: string | null = null;
  let issuer = BLUESKY_ENTRYWAY;
  if (account?.trim()) {
    const parsed = normalizeAccount(account);
    if (!parsed) throw new IdentityError('handle_invalid');
    const doc = await resolveAccount(parsed);
    expected = doc.did;
    hint = 'handle' in parsed ? parsed.handle : parsed.did;
    issuer = await authServerOrigin(doc.pds);
  }
  const server = await authServerMetadata(issuer);
  const verifier = randomBytes(32).toString('base64url');
  const dpopKey = newDpopKey();
  const kid = keys[0].kid;
  const response = await dpopRequest(dpopKey, server.parEndpoint, { method: 'POST', form: () => ({
    response_type: 'code', code_challenge: sha256(verifier), code_challenge_method: 'S256', state,
    redirect_uri: BLUESKY_CALLBACK, scope: BLUESKY_SCOPE, ...(hint ? { login_hint: hint } : {}), ...clientAssertion(kid, server.issuer),
  }) });
  const body = jsonOf(response);
  if (response.status !== 201 && response.status !== 200) throw new AtprotoHttpError(response.status, errorCode(body), 'par');
  const { request_uri: requestUri } = z.object({ request_uri: z.string().min(1).max(2048) }).parse(body);
  const url = new URL(server.authorizationEndpoint);
  url.searchParams.set('client_id', BLUESKY_CLIENT_ID);
  url.searchParams.set('request_uri', requestUri);
  const pending: BlueskyPending = {
    issuer: server.issuer, tokenEndpoint: server.tokenEndpoint, revocationEndpoint: server.revocationEndpoint,
    did: expected, verifier, kid, dpopKey,
  };
  return { authorizationUrl: url.toString(), pending };
}

async function publicProfile(did: string) {
  try {
    const url = new URL('https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile');
    url.searchParams.set('actor', did);
    const response = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const profile = z.object({ did: z.literal(did), handle: z.string().max(253), displayName: z.string().max(640).optional(),
      avatar: z.string().url().optional() }).parse(await response.json());
    const avatar = profile.avatar && URL.parse(profile.avatar)?.protocol === 'https:' ? profile.avatar : null;
    return { handle: profile.handle, name: profile.displayName?.trim() || null, avatar };
  } catch { return null; }
}

/** Code exchange. The account in `sub` must belong to the authorization server that issued the code. */
export async function finishBlueskyAuthorization(pending: BlueskyPending, code: string, iss: string | null) {
  if (!code || iss !== pending.issuer) throw new Error('Bluesky issuer mismatch');
  const token = tokenAnswer(await dpopRequest(pending.dpopKey, pending.tokenEndpoint, { method: 'POST', form: () => ({
    grant_type: 'authorization_code', code, redirect_uri: BLUESKY_CALLBACK, code_verifier: pending.verifier,
    ...clientAssertion(pending.kid, pending.issuer),
  }) }), 'token');
  // The person typed one account and signed in with another: say so instead of connecting the wrong one.
  if (pending.did && token.sub !== pending.did) throw new Error('bluesky_other_account');
  const doc = await confirmAccountIssuer(token.sub, pending.issuer);
  const profile = await publicProfile(doc.did);
  const handle = profile?.handle ?? doc.handle;
  const session: BlueskySession = {
    v: 1, did: doc.did, pds: doc.pds, issuer: pending.issuer, tokenEndpoint: pending.tokenEndpoint,
    revocationEndpoint: pending.revocationEndpoint, kid: pending.kid, dpopKey: pending.dpopKey,
  };
  return {
    identity: {
      remoteId: doc.did, title: (profile?.name || handle || doc.did).slice(0, 200), thumbnail: profile?.avatar ?? null,
      accessToken: token.access_token, refreshToken: token.refresh_token, expiresAt: token.expiresAt, scope: token.scope,
    },
    session,
  };
}

export class BlueskySessionRevoked extends Error {}

/** Refresh tokens are single use: the caller holds a row lock so two workers never spend the same one. */
export async function refreshBlueskyTokens(session: BlueskySession, refreshToken: string) {
  const response = await dpopRequest(session.dpopKey, session.tokenEndpoint, { method: 'POST', form: () => ({
    grant_type: 'refresh_token', refresh_token: refreshToken, ...clientAssertion(session.kid, session.issuer),
  }) });
  const code = errorCode(jsonOf(response));
  if ((response.status === 400 || response.status === 401) && ['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_dpop_proof'].includes(code)) {
    throw new BlueskySessionRevoked('Bluesky session ended');
  }
  const token = tokenAnswer(response, 'refresh');
  if (token.sub !== session.did) throw new BlueskySessionRevoked('Bluesky session changed account');
  return token;
}

/** Best effort on disconnect: ends the session at the authorization server. */
export async function revokeBlueskyToken(session: BlueskySession, refreshToken: string): Promise<boolean> {
  if (!session.revocationEndpoint) return false;
  try {
    const response = await dpopRequest(session.dpopKey, session.revocationEndpoint, { method: 'POST', form: () => ({
      token: refreshToken, token_type_hint: 'refresh_token', ...clientAssertion(session.kid, session.issuer),
    }) });
    return response.status === 200;
  } catch { return false; }
}

/** An XRPC call on the account PDS with the DPoP-bound access token. */
export function pdsXrpc(session: BlueskySession, accessToken: string, method: 'GET' | 'POST', nsid: string,
  options: { query?: Record<string, string>; json?: unknown } = {}) {
  return dpopRequest(session.dpopKey, session.pds + '/xrpc/' + nsid, { method, accessToken, ...options });
}
