/**
 * SSRF protection for user-supplied outbound URLs (webhooks, remote video URLs).
 *
 * Enforces:
 *   - HTTPS only, no embedded userinfo credentials
 *   - Rejects localhost, reserved/internal TLDs, and single-label hostnames
 *   - Rejects literal private/loopback/link-local/metadata IPv4 & IPv6 ranges
 *   - Resolves DNS right before outbound fetch and verifies every A/AAAA record
 *     is publicly routable (reusing Node BlockList from atproto-net.ts)
 *   - Validates redirect hops against the same rules (no redirect-to-localhost)
 */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { publicAddress } from '@/lib/autopost/social/atproto-net';

const RESERVED_HOST_RE =
  /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|onion|test|invalid|example|alt)$/i;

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

  const ipFamily = isIP(host);
  if (ipFamily) {
    if (!publicAddress(host, ipFamily)) return null;
    return parsed.toString();
  }

  if (RESERVED_HOST_RE.test(host)) return null;
  const labels = host.split('.');
  if (labels.length < 2) return null;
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
      addresses = await lookup(host, { all: true, verbatim: true });
    } catch {
      throw new Error(`Unable to resolve host: ${host}`);
    }
    if (!addresses.length || addresses.some((a) => !publicAddress(a.address, a.family))) {
      throw new Error('Blocked request to non-public IP address');
    }
  }

  return parsed;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Fetch a remote user-supplied URL with SSRF validation on the initial request
 * and every redirect hop (manual redirect handling).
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
      res = await fetch(validated.toString(), {
        ...init,
        redirect: 'manual',
        signal: ctrl.signal,
      });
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
