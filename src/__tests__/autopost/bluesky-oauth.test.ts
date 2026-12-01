// @vitest-environment node
import { createPublicKey, generateKeyPairSync, verify, type JsonWebKey } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ atRequest: vi.fn(), resolveTxt: vi.fn(), fetch: vi.fn() }));
vi.mock('node:dns/promises', () => ({ resolveTxt: m.resolveTxt }));
vi.mock('@/lib/autopost/social/atproto-net', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/autopost/social/atproto-net')>(), atRequest: m.atRequest,
}));

const oauth = await import('@/lib/autopost/social/bluesky-oauth');
const { SocialApiError } = await import('@/lib/autopost/social/api');

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const PDS = 'https://pds.example.com';
const ISSUER = 'https://auth.example.com';
const clientKey = { ...generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }), kid: 'k1' };

type Reply = { status?: number; json?: unknown; headers?: Record<string, string> };
const reply = ({ status = 200, json = {}, headers = {} }: Reply) => ({ status, headers, body: Buffer.from(JSON.stringify(json)) });
const jwt = (token: string) => {
  const [header, payload, signature] = token.split('.');
  const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  return { header: decode(header), payload: decode(payload), data: header + '.' + payload, signature: Buffer.from(signature, 'base64url') };
};
const signedBy = (token: string, jwk: JsonWebKey) => {
  const t = jwt(token);
  return verify('sha256', Buffer.from(t.data), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, t.signature);
};
const form = (body: string) => Object.fromEntries(new URLSearchParams(body));

const metadata = {
  issuer: ISSUER, authorization_endpoint: ISSUER + '/oauth/authorize', token_endpoint: ISSUER + '/oauth/token',
  pushed_authorization_request_endpoint: ISSUER + '/oauth/par', revocation_endpoint: ISSUER + '/oauth/revoke',
  require_pushed_authorization_requests: true, authorization_response_iss_parameter_supported: true,
  client_id_metadata_document_supported: true, scopes_supported: ['atproto', 'transition:generic'],
  dpop_signing_alg_values_supported: ['ES256'], token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
  token_endpoint_auth_signing_alg_values_supported: ['ES256'],
};
let routes: Record<string, Reply[]>;
const calls: { url: string; init: { method?: string; headers?: Record<string, string>; body?: string } }[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  process.env.AUTOPOST_BLUESKY_CLIENT_KEYS = JSON.stringify(clientKey);
  m.resolveTxt.mockResolvedValue([['did=' + DID]]);
  routes = {
    ['https://plc.directory/' + DID]: [{ json: { id: DID, alsoKnownAs: ['at://alice.example.com'],
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] } }],
    [PDS + '/.well-known/oauth-protected-resource']: [{ json: { authorization_servers: [ISSUER] } }],
    [ISSUER + '/.well-known/oauth-authorization-server']: [{ json: metadata }],
  };
  m.atRequest.mockImplementation(async (url: string | URL, init = {}) => {
    calls.push({ url: String(url), init });
    const queue = routes[String(url)];
    if (!queue?.length) throw new Error('unexpected request ' + String(url));
    return reply(queue.length > 1 ? queue.shift()! : queue[0]);
  });
  vi.stubGlobal('fetch', m.fetch.mockResolvedValue(new Response(JSON.stringify({
    did: DID, handle: 'alice.example.com', displayName: 'Alice', avatar: 'https://cdn.bsky.app/a.jpg',
  }))));
});

describe('Bluesky client metadata', () => {
  it('publishes a confidential DPoP client with public keys only', () => {
    const doc = oauth.blueskyClientMetadata()!;
    expect(doc).toMatchObject({
      client_id: 'https://tubeforge.co/api/v1/auth/bluesky/client-metadata.json', application_type: 'web',
      redirect_uris: ['https://tubeforge.co/api/v1/auth/bluesky/callback'], scope: 'atproto transition:generic',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], dpop_bound_access_tokens: true,
      token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_signing_alg: 'ES256',
    });
    expect(doc.jwks.keys).toEqual([expect.objectContaining({ kid: 'k1', kty: 'EC', crv: 'P-256', alg: 'ES256' })]);
    expect(doc.jwks.keys[0]).not.toHaveProperty('d');
  });

  it('is closed without a valid private key', () => {
    process.env.AUTOPOST_BLUESKY_CLIENT_KEYS = JSON.stringify({ kty: 'EC', crv: 'P-256', kid: 'k1' });
    expect(oauth.blueskyClientMetadata()).toBeNull();
  });
});

describe('Bluesky authorization request', () => {
  it('resolves the handle both ways, then pushes a PKCE request with DPoP and repeats it once with the server nonce', async () => {
    routes[ISSUER + '/oauth/par'] = [
      { status: 400, json: { error: 'use_dpop_nonce' }, headers: { 'dpop-nonce': 'nonce-1' } },
      { status: 201, json: { request_uri: 'urn:ietf:params:oauth:request_uri:req-1', expires_in: 300 }, headers: { 'dpop-nonce': 'nonce-1' } },
    ];
    const started = await oauth.startBlueskyAuthorization('@Alice.Example.com', 'state-1');
    expect(m.resolveTxt).toHaveBeenCalledWith('_atproto.alice.example.com');
    const url = new URL(started.authorizationUrl);
    expect(url.origin + url.pathname).toBe(ISSUER + '/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: oauth.BLUESKY_CLIENT_ID, request_uri: 'urn:ietf:params:oauth:request_uri:req-1' });
    expect(started.pending).toMatchObject({ issuer: ISSUER, did: DID, kid: 'k1', tokenEndpoint: ISSUER + '/oauth/token' });

    const pars = calls.filter(c => c.url === ISSUER + '/oauth/par');
    expect(pars).toHaveLength(2);
    const sent = form(pars[1].init.body!);
    expect(sent).toMatchObject({ response_type: 'code', code_challenge_method: 'S256', state: 'state-1', login_hint: 'alice.example.com',
      redirect_uri: 'https://tubeforge.co/api/v1/auth/bluesky/callback', scope: 'atproto transition:generic', client_id: oauth.BLUESKY_CLIENT_ID });
    expect(sent).not.toHaveProperty('client_secret');
    const assertion = jwt(sent.client_assertion);
    expect(assertion.header).toMatchObject({ alg: 'ES256', kid: 'k1' });
    expect(assertion.payload).toMatchObject({ iss: oauth.BLUESKY_CLIENT_ID, sub: oauth.BLUESKY_CLIENT_ID, aud: ISSUER });
    expect(signedBy(sent.client_assertion, clientKey)).toBe(true);
    // A fresh assertion and proof for the repeated request, the second one carrying the nonce.
    expect(form(pars[0].init.body!).client_assertion).not.toBe(sent.client_assertion);
    const proof = jwt(pars[1].init.headers!.DPoP);
    expect(proof.header.typ).toBe('dpop+jwt');
    expect(proof.payload).toMatchObject({ htm: 'POST', htu: ISSUER + '/oauth/par', nonce: 'nonce-1' });
    expect(jwt(pars[0].init.headers!.DPoP).payload.nonce).toBeUndefined();
    expect(signedBy(pars[1].init.headers!.DPoP, proof.header.jwk)).toBe(true);
  });

  it('refuses a handle whose DID document names another handle', async () => {
    routes['https://plc.directory/' + DID][0] = { json: { id: DID, alsoKnownAs: ['at://mallory.example.com'],
      service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] } };
    await expect(oauth.startBlueskyAuthorization('alice.example.com', 's')).rejects.toThrow('handle_mismatch');
  });

  it('starts at the bsky.social sign-in when no handle is given', async () => {
    routes['https://bsky.social/.well-known/oauth-authorization-server'] = [{ json: { ...metadata, issuer: 'https://bsky.social',
      pushed_authorization_request_endpoint: 'https://bsky.social/oauth/par', authorization_endpoint: 'https://bsky.social/oauth/authorize' } }];
    routes['https://bsky.social/oauth/par'] = [{ status: 201, json: { request_uri: 'urn:x' } }];
    const started = await oauth.startBlueskyAuthorization(null, 's');
    expect(started.pending).toMatchObject({ issuer: 'https://bsky.social', did: null });
    expect(form(calls.at(-1)!.init.body!)).not.toHaveProperty('login_hint');
  });
});

describe('Bluesky code exchange', () => {
  const pending = () => ({ issuer: ISSUER, tokenEndpoint: ISSUER + '/oauth/token', revocationEndpoint: ISSUER + '/oauth/revoke',
    did: DID, verifier: 'verifier-1', kid: 'k1', dpopKey: oauth.newDpopKey() });
  const token = (patch: object = {}) => ({ json: { access_token: 'at-1', token_type: 'DPoP', expires_in: 900, refresh_token: 'rt-1',
    scope: 'atproto transition:generic', sub: DID, ...patch } });

  it('checks issuer and account, then returns the identity and the DPoP session', async () => {
    const p = pending();
    routes[ISSUER + '/oauth/token'] = [token()];
    const result = await oauth.finishBlueskyAuthorization(p, 'code-1', ISSUER);
    expect(form(calls.find(c => c.url === ISSUER + '/oauth/token')!.init.body!)).toMatchObject({
      grant_type: 'authorization_code', code: 'code-1', code_verifier: 'verifier-1', redirect_uri: 'https://tubeforge.co/api/v1/auth/bluesky/callback',
    });
    expect(result.identity).toMatchObject({ remoteId: DID, title: 'Alice', thumbnail: 'https://cdn.bsky.app/a.jpg',
      accessToken: 'at-1', refreshToken: 'rt-1', scope: 'atproto transition:generic' });
    expect(result.session).toMatchObject({ v: 1, did: DID, pds: PDS, issuer: ISSUER, kid: 'k1', dpopKey: p.dpopKey });
  });

  it('refuses an answer from another issuer before spending the code', async () => {
    await expect(oauth.finishBlueskyAuthorization(pending(), 'code-1', 'https://evil.example.com')).rejects.toThrow('issuer mismatch');
    expect(calls).toHaveLength(0);
  });

  it('refuses a different account than the one typed', async () => {
    routes[ISSUER + '/oauth/token'] = [token({ sub: 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz' })];
    await expect(oauth.finishBlueskyAuthorization(pending(), 'code-1', ISSUER)).rejects.toThrow('bluesky_other_account');
  });

  it('refuses an account whose PDS uses another authorization server', async () => {
    const p = { ...pending(), did: null };
    routes[ISSUER + '/oauth/token'] = [token()];
    routes[PDS + '/.well-known/oauth-protected-resource'] = [{ json: { authorization_servers: ['https://other.example.com'] } }];
    await expect(oauth.finishBlueskyAuthorization(p, 'code-1', ISSUER)).rejects.toThrow('issuer_mismatch');
  });

  it('needs the publishing scope and a DPoP token', async () => {
    routes[ISSUER + '/oauth/token'] = [token({ scope: 'atproto' })];
    const missing = await oauth.finishBlueskyAuthorization(pending(), 'c', ISSUER).catch(e => e);
    expect(missing).toBeInstanceOf(SocialApiError);
    expect(missing.providerCode).toBe('scope_missing');
    routes[ISSUER + '/oauth/token'] = [token({ token_type: 'Bearer' })];
    await expect(oauth.finishBlueskyAuthorization(pending(), 'c', ISSUER)).rejects.toThrow('not an atproto session');
  });

  it('treats a refused refresh as an ended session and keeps the account check', async () => {
    const session = { v: 1 as const, did: DID, pds: PDS, issuer: ISSUER, tokenEndpoint: ISSUER + '/oauth/token',
      revocationEndpoint: null, kid: 'k1', dpopKey: oauth.newDpopKey() };
    routes[ISSUER + '/oauth/token'] = [{ status: 400, json: { error: 'invalid_grant' } }];
    await expect(oauth.refreshBlueskyTokens(session, 'rt')).rejects.toBeInstanceOf(oauth.BlueskySessionRevoked);
    routes[ISSUER + '/oauth/token'] = [token({ refresh_token: 'rt-2' })];
    await expect(oauth.refreshBlueskyTokens(session, 'rt')).resolves.toMatchObject({ access_token: 'at-1', refresh_token: 'rt-2' });
    routes[ISSUER + '/oauth/token'] = [token({ sub: 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz' })];
    await expect(oauth.refreshBlueskyTokens(session, 'rt')).rejects.toBeInstanceOf(oauth.BlueskySessionRevoked);
  });

  it('sends the access token hash with PDS calls', async () => {
    const session = { v: 1 as const, did: DID, pds: PDS, issuer: ISSUER, tokenEndpoint: '', revocationEndpoint: null, kid: 'k1', dpopKey: oauth.newDpopKey() };
    routes[PDS + '/xrpc/com.atproto.server.getServiceAuth?aud=did%3Aweb%3Avideo.bsky.app'] = [{ json: { token: 't' } }];
    await oauth.pdsXrpc(session, 'access-1', 'GET', 'com.atproto.server.getServiceAuth', { query: { aud: 'did:web:video.bsky.app' } });
    const sent = calls.at(-1)!.init.headers!;
    expect(sent.Authorization).toBe('DPoP access-1');
    const proof = jwt(sent.DPoP).payload;
    expect(proof.htu).toBe(PDS + '/xrpc/com.atproto.server.getServiceAuth');
    expect(proof.ath).toBe(Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('access-1'))).toString('base64url'));
  });
});
