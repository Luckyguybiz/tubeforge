/**
 * atproto identity: handle to DID (both directions), DID document to PDS, PDS to its OAuth authorization server.
 * https://atproto.com/specs/handle, https://atproto.com/specs/did, https://atproto.com/specs/oauth
 */
import { resolveTxt } from 'node:dns/promises';
import { z } from 'zod';
import { atRequest, jsonOf, safeHttpsUrl } from './atproto-net';

const HANDLE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;
const DID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]{3,253})$/;
/** Handles that never resolve (atproto handle spec, reserved TLDs). */
const RESERVED = /\.(alt|arpa|example|internal|invalid|local|localhost|onion|test)$/;

export class IdentityError extends Error {
  constructor(message: string) { super(message); this.name = 'IdentityError'; }
}

export const isDid = (value: string) => DID.test(value);

/** What the person typed: "@name.bsky.social", "Name.Bsky.Social" or a DID. */
export function normalizeAccount(raw: string): { handle: string } | { did: string } | null {
  const value = raw.trim().replace(/^@/, '').replace(/^at:\/\//, '');
  if (DID.test(value)) return { did: value };
  const handle = value.toLowerCase();
  return HANDLE.test(handle) && !RESERVED.test(handle) ? { handle } : null;
}

async function handleFromDns(handle: string): Promise<string | null> {
  try {
    const records = (await resolveTxt('_atproto.' + handle)).map(parts => parts.join('')).filter(r => r.startsWith('did='));
    return records.length === 1 ? records[0].slice(4) : null;
  } catch { return null; }
}

async function handleFromHttps(handle: string): Promise<string | null> {
  try {
    const response = await atRequest('https://' + handle + '/.well-known/atproto-did', { maxBytes: 2048, timeoutMs: 8000 });
    return response.status === 200 ? response.body.toString('utf8').trim() : null;
  } catch { return null; }
}

export async function resolveHandle(handle: string): Promise<string> {
  const did = (await handleFromDns(handle)) ?? (await handleFromHttps(handle));
  if (!did || !DID.test(did)) throw new IdentityError('handle_not_found');
  return did;
}

const DidDoc = z.object({
  id: z.string(),
  alsoKnownAs: z.array(z.string()).optional(),
  service: z.array(z.object({ id: z.string(), type: z.string(), serviceEndpoint: z.unknown() })).optional(),
});

export async function didDocument(did: string) {
  if (!DID.test(did)) throw new IdentityError('invalid_did');
  const url = did.startsWith('did:plc:') ? 'https://plc.directory/' + did : 'https://' + did.slice(8) + '/.well-known/did.json';
  const response = await atRequest(url, { timeoutMs: 10_000 });
  if (response.status !== 200) throw new IdentityError('did_not_found');
  const doc = DidDoc.parse(jsonOf(response));
  if (doc.id !== did) throw new IdentityError('did_mismatch');
  const service = doc.service?.find(s => (s.id === '#atproto_pds' || s.id === did + '#atproto_pds') && s.type === 'AtprotoPersonalDataServer');
  const pds = typeof service?.serviceEndpoint === 'string' ? safeHttpsUrl(service.serviceEndpoint) : null;
  if (!pds || pds.pathname !== '/' || pds.search) throw new IdentityError('no_pds');
  const handle = doc.alsoKnownAs?.find(aka => aka.startsWith('at://'))?.slice(5).toLowerCase() ?? null;
  return { did, pds: pds.origin, handle: handle && HANDLE.test(handle) ? handle : null };
}

const ServerMetadata = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string(),
  token_endpoint: z.string(),
  pushed_authorization_request_endpoint: z.string(),
  revocation_endpoint: z.string().optional(),
  require_pushed_authorization_requests: z.literal(true),
  authorization_response_iss_parameter_supported: z.literal(true),
  client_id_metadata_document_supported: z.literal(true),
  scopes_supported: z.array(z.string()),
  dpop_signing_alg_values_supported: z.array(z.string()),
  token_endpoint_auth_methods_supported: z.array(z.string()),
  token_endpoint_auth_signing_alg_values_supported: z.array(z.string()),
});
export interface AuthServer {
  issuer: string; authorizationEndpoint: string; tokenEndpoint: string; parEndpoint: string; revocationEndpoint: string | null;
}

/** RFC 8414 metadata with the atproto profile requirements. The issuer must be the origin it was read from. */
export async function authServerMetadata(origin: string): Promise<AuthServer> {
  const base = safeHttpsUrl(origin);
  if (!base || base.origin !== origin) throw new IdentityError('invalid_issuer');
  const response = await atRequest(origin + '/.well-known/oauth-authorization-server', { timeoutMs: 10_000 });
  if (response.status !== 200) throw new IdentityError('no_auth_server');
  const meta = ServerMetadata.parse(jsonOf(response));
  const endpoint = (raw: string) => {
    const url = safeHttpsUrl(raw);
    if (!url) throw new IdentityError('invalid_endpoint');
    return url.toString();
  };
  if (meta.issuer !== origin || !meta.scopes_supported.includes('atproto') || !meta.dpop_signing_alg_values_supported.includes('ES256')
    || !meta.token_endpoint_auth_methods_supported.includes('private_key_jwt')
    || !meta.token_endpoint_auth_signing_alg_values_supported.includes('ES256')) {
    throw new IdentityError('unsupported_auth_server');
  }
  return {
    issuer: meta.issuer, authorizationEndpoint: endpoint(meta.authorization_endpoint), tokenEndpoint: endpoint(meta.token_endpoint),
    parEndpoint: endpoint(meta.pushed_authorization_request_endpoint),
    revocationEndpoint: meta.revocation_endpoint ? endpoint(meta.revocation_endpoint) : null,
  };
}

/** RFC 9728: the PDS names exactly one authorization server (itself or an entryway such as bsky.social). */
export async function authServerOrigin(pds: string): Promise<string> {
  const response = await atRequest(pds + '/.well-known/oauth-protected-resource', { timeoutMs: 10_000 });
  if (response.status !== 200) throw new IdentityError('no_protected_resource');
  const meta = z.object({ authorization_servers: z.array(z.string()).length(1) }).parse(jsonOf(response));
  const url = safeHttpsUrl(meta.authorization_servers[0]);
  if (!url || url.pathname !== '/' || url.search) throw new IdentityError('invalid_issuer');
  return url.origin;
}

/** The account named by the person, checked both ways when it starts from a handle. */
export async function resolveAccount(input: { handle: string } | { did: string }) {
  const did = 'did' in input ? input.did : await resolveHandle(input.handle);
  const doc = await didDocument(did);
  if ('handle' in input && doc.handle !== input.handle) throw new IdentityError('handle_mismatch');
  return doc;
}

/** Only accounts whose PDS really delegates to this authorization server may finish a sign-in started there. */
export async function confirmAccountIssuer(did: string, issuer: string) {
  const doc = await didDocument(did);
  if (await authServerOrigin(doc.pds) !== issuer) throw new IdentityError('issuer_mismatch');
  return doc;
}
