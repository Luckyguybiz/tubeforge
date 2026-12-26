/**
 * SSRF protection for user-supplied outbound URLs (webhooks, remote video URLs).
 *
 * Enforces:
 *   - HTTPS only, no embedded userinfo credentials
 *   - Rejects trailing-dot FQDNs, empty DNS labels, localhost, reserved/internal TLDs,
 *     and single-label hostnames
 *   - Rejects literal private/loopback/link-local/metadata/6to4/NAT64 IPv4 & IPv6 ranges
 *   - Resolves DNS right before outbound fetch AND enforces connect-time DNS validation
 *     via an `undici` Agent dispatcher (`connect.lookup`), eliminating TTL=0 DNS rebinding
 *   - Validates redirect hops against the same rules (no redirect-to-localhost)
 */

import { lookup as dnsLookupCb, type LookupAddress, type LookupAllOptions } from 'node:dns';
import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { Agent } from 'undici';
import { publicAddress } from '@/lib/autopost/social/atproto-net';

const RESERVED_HOST_RE =
  /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|onion|test|invalid|example|alt)$/i;

/** Additional IPv6 transition/translation ranges that can encapsulate private IPv4 targets. */
const extraBlocked = new BlockList();
extraBlocked.addSubnet('2002::', 16, 'ipv6');       // 6to4 (RFC 3056)
extraBlocked.addSubnet('64:ff9b:1::', 48, 'ipv6');  // Local-use NAT64 (RFC 8215)

export function isPublicIpAddress(address: string, family: number): boolean {
  if (!publicAddress(address, family)) return false;
  if (family === 6 && extraBlocked.check(address, 'ipv6')) return false;
  return true;
}

/**
 * Connect-time DNS lookup callback for `undici.Agent({ connect: { lookup } })`.
 * Every socket open resolves via this hook and refuses any host with non-public A/AAAA records.
 */
export function safeConnectLookup(
  hostname: string,
  options: LookupAllOptions | { all?: boolean; family?: number } | number | undefined,
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
): void {
  const opts: LookupAllOptions =
    typeof options === 'number'
      ? { family: options, all: true }
      : { ...(options ?? {}), all: true };
  const wantAll = typeof options === 'object' && options !== null && Boolean(options.all);
  dnsLookupCb(
    hostname,
    opts,
    (error, addresses: LookupAddress[]) => {
      if (error) return callback(error, '');
      if (!addresses.length || addresses.some((a) => !isPublicIpAddress(a.address, a.family))) {
        return callback(
          Object.assign(new Error('Blocked connection to non-public IP address'), { code: 'EBLOCKED' }),
          '',
        );
      }
      if (wantAll) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    },
  );
}

let cachedDispatcher: Agent | null = null;

/** Singleton undici Agent enforcing connect-time public-IP DNS resolution (blocks DNS rebinding). */
export function getSafeDispatcher(): Agent {
  if (!cachedDispatcher) {
    cachedDispatcher = new Agent({
      connect: {
        lookup: safeConnectLookup as never,
      },
    });
  }
  return cachedDispatcher;
}

function unwrapHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
}

/**
 * Synchronous syntactic + static hostname/IP check for user-supplied HTTPS URLs.
 * Returns normalized URL string on success, or null if disallowed.
 */
export function isSafeExternalHttpsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = unwrapHost(parsed.hostname);
  if (!host || host.length > 253) return null;

  // Reject trailing-dot FQDNs (e.g. "localhost.", "service.internal.") and leading dots
  if (host.startsWith('.') || host.endsWith('.')) return null;

  const ipFamily = isIP(host);
  if (ipFamily) {
    if (!isPublicIpAddress(host, ipFamily)) return null;
    return parsed.toString();
  }

  if (RESERVED_HOST_RE.test(host)) return null;
  const labels = host.split('.');
  if (labels.length < 2 || labels.some((l) => l.length === 0)) return null;
  // Block alternate IPv4 notations like 127.1 or 0x7f.1 (numeric trailing label)
  if (/^(?:\d+|0x[0-9a-f]+)$/i.test(labels[labels.length - 1])) return null;

  return parsed.toString();
}

/**
 * Async DNS-aware SSRF check. Verifies URL syntax/host AND confirms that every
 * DNS record resolves exclusively to publicly routable IP addresses.
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const safe = isSafeExternalHttpsUrl(raw);
  if (!safe) {
    throw new Error('Unsafe URL: only public https:// URLs are allowed');
  }
  const parsed = new URL(safe);
  const host = unwrapHost(parsed.hostname);

  if (!isIP(host)) {
    let addresses: Array<{ address: string; family: number }>;
    try {
      addresses = await dnsLookup(host, { all: true, verbatim: true });
    } catch {
      throw new Error(`Unable to resolve host: ${host}`);
    }
    if (!addresses.length || addresses.some((a) => !isPublicIpAddress(a.address, a.family))) {
      throw new Error('Blocked request to non-public IP address');
    }
  }

  return parsed;
}

type FetchInitWithDispatcher = RequestInit & { dispatcher?: Agent };

/**
 * Single-hop outbound fetch for webhooks: validates URL/DNS, enforces connect-time
 * public-IP lookup via undici Agent (blocks DNS rebinding), and forbids redirects.
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const validated = await assertPublicUrl(rawUrl);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const fetchInit: FetchInitWithDispatcher = {
      ...init,
      redirect: 'error',
      signal: ctrl.signal,
      dispatcher: getSafeDispatcher(),
    };
    return await fetch(validated.toString(), fetchInit);
  } finally {
    clearTimeout(timer);
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Fetch a remote user-supplied URL with SSRF + connect-time DNS rebinding protection
 * on the initial request and every redirect hop (manual redirect handling).
 */
export async function fetchPublicUrl(
  rawUrl: string,
  init: RequestInit,
  timeoutMs: number,
  maxRedirects = 3,
): Promise<Response> {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await assertPublicUrl(currentUrl);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      const fetchInit: FetchInitWithDispatcher = {
        ...init,
        redirect: 'manual',
        signal: ctrl.signal,
        dispatcher: getSafeDispatcher(),
      };
      res = await fetch(validated.toString(), fetchInit);
    } finally {
      clearTimeout(timer);
    }

    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get('location');
      if (!location) return res;
      if (hop === maxRedirects) {
        res.body?.cancel().catch(() => {});
        throw new Error('Too many redirects fetching remote URL');
      }
      res.body?.cancel().catch(() => {});
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    return res;
  }

  throw new Error('Too many redirects fetching remote URL');
}
