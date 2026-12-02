/**
 * OAuth 1.0a request signing with HMAC-SHA1 (RFC 5849, section 3), for networks that still use it (SmugMug).
 * Only the oauth_* values travel in the Authorization header; query parameters and form fields are signed but stay
 * where they are. A raw body (an upload) is not part of the signature (section 3.4.1.3.1).
 */
import { createHmac, randomBytes } from 'node:crypto';

export interface OAuth1Client { key: string; secret: string }
export interface OAuth1Token { token: string; secret: string }

/** RFC 3986 percent-encoding as section 3.6 requires: everything but ALPHA, DIGIT, "-", ".", "_" and "~". */
export function percentEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
}

/** Scheme and host in lower case, default port dropped, no query or fragment (section 3.4.1.2). */
export function baseStringUri(url: URL): string {
  const port = url.port && !((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) ? ':' + url.port : '';
  return `${url.protocol.toLowerCase()}//${url.hostname.toLowerCase()}${port}${url.pathname}`;
}

/** Section 3.4.1: method, base URI and the sorted, encoded parameters, each part encoded once more. */
export function signatureBaseString(method: string, url: URL, params: [string, string][]): string {
  const normalized = params.map(([name, value]) => [percentEncode(name), percentEncode(value)] as const)
    .sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)
    .map(([name, value]) => `${name}=${value}`).join('&');
  return [method.toUpperCase(), percentEncode(baseStringUri(url)), percentEncode(normalized)].join('&');
}

export function hmacSha1Signature(base: string, clientSecret: string, tokenSecret = ''): string {
  return createHmac('sha1', `${percentEncode(clientSecret)}&${percentEncode(tokenSecret)}`).update(base).digest('base64');
}

export interface SignInput {
  method: string;
  url: string;
  client: OAuth1Client;
  token?: OAuth1Token | null;
  /** Other protocol values for this request: oauth_callback (request token) or oauth_verifier (access token). */
  oauth?: Record<string, string>;
  /** application/x-www-form-urlencoded body fields, which are signed too. */
  form?: Record<string, string>;
  /** Fixed in tests only. */
  nonce?: string;
  timestamp?: number;
}

/** The Authorization header value for one request. */
export function oauth1Header(input: SignInput): string {
  const url = new URL(input.url);
  const oauth: Record<string, string> = {
    oauth_consumer_key: input.client.key,
    oauth_nonce: input.nonce ?? randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(input.timestamp ?? Math.floor(Date.now() / 1000)),
    oauth_version: '1.0',
    ...(input.token ? { oauth_token: input.token.token } : {}),
    ...input.oauth,
  };
  const params: [string, string][] = [...Object.entries(oauth), ...url.searchParams.entries(), ...Object.entries(input.form ?? {})];
  oauth.oauth_signature = hmacSha1Signature(signatureBaseString(input.method, url, params), input.client.secret, input.token?.secret);
  return 'OAuth ' + Object.entries(oauth).map(([name, value]) => `${percentEncode(name)}="${percentEncode(value)}"`).join(', ');
}
