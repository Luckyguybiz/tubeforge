/**
 * HTTPS client for hosts named by a Bluesky account: handle domains, did:web documents, PDS and authorization servers.
 * Any of them can be chosen by a stranger, so every connection is checked at connect time (no DNS rebinding):
 * public addresses only, default port, no redirects, short timeouts and a small response limit.
 */
import { lookup, type LookupAddress, type LookupAllOptions } from 'node:dns';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) blocked.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of [
  ['::', 127], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) blocked.addSubnet(net, prefix, 'ipv6');

export function publicAddress(address: string, family: number): boolean {
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) is judged by its IPv4 address. BlockList checks IPv4 against mapped ranges itself,
  // so no ::ffff:0:0/96 rule is listed (it would block every IPv4 address).
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped) return !blocked.check(mapped[1], 'ipv4');
  return !blocked.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

/** A refused or failed request; the message holds only the path and status, never tokens or hosts' answers. */
export class AtprotoHttpError extends Error {
  constructor(readonly status: number, readonly code = '', path = '') {
    super('atproto ' + (path || 'request') + ' returned HTTP ' + status + (code ? ' (' + code + ')' : ''));
    this.name = 'AtprotoHttpError';
  }
}

type Lookup = (hostname: string, options: { all?: boolean; family?: number }, callback: (...args: unknown[]) => void) => void;
/** DNS lookup that refuses any name with a non-public address; used for every host a person can name (instance-net.ts, Ghost). */
export const safeLookup: Lookup = (hostname, options, callback) => {
  lookup(hostname, { ...(options as LookupAllOptions), all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error);
    if (!addresses.length || addresses.some(a => !publicAddress(a.address, a.family))) {
      return callback(Object.assign(new Error('Address is not public'), { code: 'EBLOCKED' }));
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** Only plain https origins with a domain name and the default port. */
export function safeHttpsUrl(raw: string | URL): URL | null {
  const url = URL.parse(String(raw));
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
  const host = url.hostname;
  if (isIP(host.replace(/^\[|\]$/g, '')) || !host.includes('.') || host.length > 253 || /\.(local|internal|localhost)$/i.test(host)) return null;
  return url;
}

export interface AtResponse { status: number; headers: Record<string, string>; body: Buffer }

export async function atRequest(target: string | URL, init: {
  method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string; timeoutMs?: number; maxBytes?: number;
} = {}): Promise<AtResponse> {
  const url = safeHttpsUrl(target);
  if (!url) throw new Error('Unsafe atproto address');
  const maxBytes = init.maxBytes ?? 256 * 1024;
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: init.method ?? 'GET',
      headers: { 'User-Agent': 'AutoPost/1.0 (+https://tubeforge.co/autopost)', Accept: 'application/json', ...init.headers,
        ...(init.body !== undefined ? { 'Content-Length': String(Buffer.byteLength(init.body)) } : {}) },
      lookup: safeLookup as never, timeout: init.timeoutMs ?? 15_000,
    }, res => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) { req.destroy(new Error('atproto response too large')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => {
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(res.headers)) if (value !== undefined) headers[name.toLowerCase()] = String(value);
        resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('atproto request timed out')));
    req.on('error', reject);
    if (init.body !== undefined) req.write(init.body);
    req.end();
  });
}

export function jsonOf(response: AtResponse): unknown {
  try { return JSON.parse(response.body.toString('utf8')); } catch { return null; }
}

export function errorCode(body: unknown): string {
  const value = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
  return typeof value === 'string' && /^[A-Za-z0-9_:.-]{1,60}$/.test(value) ? value : '';
}
