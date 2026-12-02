/**
 * HTTPS to fediverse servers the person names (Misskey and Pixelfed run on any host). Anybody can type any address, so
 * the rules for Bluesky hosts apply (atproto-net.ts): a plain public domain name, https on the default port, every
 * connection checked at connect time against private and reserved addresses (no DNS rebinding), no redirects,
 * a wall-clock deadline per request (and per sign-in step) and a 1 MB response limit.
 */
import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { request, type RequestOptions } from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { domainToASCII } from 'node:url';
import { publicAddress, safeHttpsUrl, safeLookup } from './atproto-net';

/** Why a typed server address cannot be used. The reason is shown to the app as the error code. */
export class InstanceError extends Error {
  constructor(readonly reason: 'instance_invalid' | 'instance_not_found' | 'instance_unsupported') {
    super('Instance ' + reason);
    this.name = 'InstanceError';
  }
}

/** A definite HTTP answer from a server. The message holds the network, the step and the status, never the host. */
export class InstanceHttpError extends Error {
  constructor(readonly network: string, readonly step: string, readonly status: number, readonly code = '') {
    super(`${network} ${step} returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'InstanceHttpError';
  }
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
/** Names that never point to a public server, or that point back to us. */
const RESERVED = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|onion|test|invalid|example|alt)$/;

/**
 * The host of a typed server address: "misskey.io", "https://pixelfed.social/" and "Pixelfed.Social" all give the
 * lower case ASCII host name. Anything else (http, a port, a path, user info, an IP address, a single label, a
 * reserved name) gives null.
 */
export function instanceHost(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let text = raw.trim().toLowerCase();
  if (text.startsWith('https://')) text = text.slice('https://'.length);
  text = text.replace(/\/$/, '');
  if (!text || text.length > 253 || /[\s/?#@:\\[\]%,;*]/.test(text)) return null;
  const ascii = domainToASCII(text);
  if (!ascii || ascii.length > 253 || isIP(ascii) || ascii === 'tubeforge.co' || ascii.endsWith('.tubeforge.co')) return null;
  const labels = ascii.split('.');
  if (labels.length < 2 || !labels.every(label => LABEL.test(label))) return null;
  // A numeric last label would be an IPv4 address in another spelling (127.1, 0x7f.1).
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(labels[labels.length - 1]) || RESERVED.test(ascii)) return null;
  return safeHttpsUrl(`https://${ascii}/`) ? ascii : null;
}

/** The host must resolve, and only to public addresses. Each request checks it again when it connects. */
export async function assertPublicHost(host: string): Promise<void> {
  let addresses: { address: string; family: number }[];
  try { addresses = await lookup(host, { all: true, verbatim: true }); }
  catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === 'ENOTFOUND' || code === 'ENODATA') throw new InstanceError('instance_not_found');
    throw error;
  }
  if (!addresses.length) throw new InstanceError('instance_not_found');
  if (addresses.some(a => !publicAddress(a.address, a.family))) throw new InstanceError('instance_invalid');
}

export interface InstanceResponse { status: number; headers: Record<string, string>; body: Buffer }

export interface InstanceRequest {
  /** PUT carries PeerTube upload chunks and Blossom uploads. */
  method?: 'GET' | 'POST' | 'PUT';
  headers?: Record<string, string>;
  /** A JSON or form string, or a Blob streamed from disk (multipart uploads). */
  body?: string | Blob;
  /** Wall-clock limit of the whole request; defaults to API_DEADLINE_MS, uploads use uploadDeadlineMs. */
  deadlineMs?: number;
  /** Response size limit; capped at MAX_RESPONSE_BYTES. */
  maxBytes?: number;
}

/** A server that trickles bytes keeps a socket alive forever, so every request also has a wall-clock deadline. */
export const API_DEADLINE_MS = 25_000;
/** No answer of these APIs (JSON) is anywhere near this size. */
export const MAX_RESPONSE_BYTES = 1024 * 1024;
/** A silent socket is given up much sooner than the deadline. */
const IDLE_MS = 20_000;

/** Upload budget: two minutes plus one minute per 25 MB (a slow server still takes 400 KB/s), at most one hour. */
export function uploadDeadlineMs(bytes: number): number {
  return Math.min(3_600_000, 120_000 + Math.ceil(Math.max(0, bytes) / 25_000_000) * 60_000);
}

/** The time left for a whole sequence of requests (the start or the finish of a sign-in), see withInstanceBudget. */
const budget = new AsyncLocalStorage<{ deadlineAt: number }>();

/**
 * Runs `run` with every instance request in it bounded by a shared wall-clock budget. The step as a whole (DNS lookups
 * included) also gives up when the budget is spent.
 */
export async function withInstanceBudget<T>(ms: number, run: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Instance budget passed')), ms);
    timer.unref?.();
  });
  try { return await Promise.race([budget.run({ deadlineAt: Date.now() + ms }, run), expired]); }
  finally { clearTimeout(timer); }
}

type Send = (url: URL, options: RequestOptions, callback: (res: IncomingMessage) => void) => ClientRequest;

/**
 * One request with a hard deadline, an idle timeout and a response size limit. `send` is node:https request with the
 * public-address lookup in production; tests pass node:http against a local server.
 */
export function limitedRequest(send: Send, url: URL, init: InstanceRequest & { lookup?: unknown } = {}): Promise<InstanceResponse> {
  const maxBytes = Math.min(init.maxBytes ?? MAX_RESPONSE_BYTES, MAX_RESPONSE_BYTES);
  const left = budget.getStore() ? budget.getStore()!.deadlineAt - Date.now() : Infinity;
  const deadlineMs = Math.max(0, Math.min(init.deadlineMs ?? API_DEADLINE_MS, left));
  const body = init.body;
  const length = body === undefined ? null : typeof body === 'string' ? Buffer.byteLength(body) : body.size;
  return new Promise((resolve, reject) => {
    if (deadlineMs <= 0) { reject(new Error('Instance request deadline passed')); return; }
    const req = send(url, {
      method: init.method ?? 'GET',
      headers: { 'User-Agent': 'AutoPost/1.0 (+https://tubeforge.co/autopost)', Accept: 'application/json', ...init.headers,
        ...(length !== null ? { 'Content-Length': String(length) } : {}) },
      ...(init.lookup ? { lookup: init.lookup as never } : {}), timeout: Math.min(IDLE_MS, deadlineMs),
    }, res => {
      if (Number(res.headers['content-length'] ?? 0) > maxBytes) { req.destroy(new Error('Instance response too large')); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) { req.destroy(new Error('Instance response too large')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => {
        if (req.destroyed && size > maxBytes) return;
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(res.headers)) if (value !== undefined) headers[name.toLowerCase()] = String(value);
        resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
      });
      res.on('error', reject);
      res.on('aborted', () => reject(new Error('Instance response aborted')));
    });
    // The deadline holds however slowly bytes arrive; the idle timeout only catches a silent socket.
    const timer = setTimeout(() => req.destroy(new Error('Instance request deadline passed')), deadlineMs);
    timer.unref?.();
    req.on('close', () => clearTimeout(timer));
    req.on('timeout', () => req.destroy(new Error('Instance request timed out')));
    req.on('error', error => { clearTimeout(timer); reject(error); });
    if (body === undefined) req.end();
    else if (typeof body === 'string') req.end(body);
    else {
      const stream = Readable.fromWeb(body.stream() as never);
      stream.on('error', error => req.destroy(error));
      stream.pipe(req);
    }
  });
}

/** One request to `https://<host><path>`; the host must have passed instanceHost. */
export async function instanceRequest(host: string, path: string, init: InstanceRequest = {}): Promise<InstanceResponse> {
  if (instanceHost(host) !== host || !path.startsWith('/') || path.startsWith('//')) throw new Error('Unsafe instance address');
  const url = safeHttpsUrl(`https://${host}${path}`);
  if (!url) throw new Error('Unsafe instance address');
  return limitedRequest(request as unknown as Send, url, { ...init, lookup: safeLookup });
}

export function instanceJson(response: InstanceResponse): unknown {
  try { return JSON.parse(response.body.toString('utf8')); } catch { return null; }
}

/**
 * multipart/form-data with the text fields first and the file last (Misskey reads only the fields sent before the
 * file). The file stays on disk: the body is a lazy Blob over it.
 */
export function multipartBody(fields: Record<string, string>, file: { field: string; filename: string; blob: Blob }) {
  const boundary = 'TubeForgeBoundary' + randomBytes(12).toString('hex');
  const safe = (value: string) => value.replace(/[\r\n"]/g, ' ');
  let head = '';
  for (const [name, value] of Object.entries(fields)) {
    head += `--${boundary}\r\nContent-Disposition: form-data; name="${safe(name)}"\r\n\r\n${value.replace(/\r?\n/g, '\r\n')}\r\n`;
  }
  head += `--${boundary}\r\nContent-Disposition: form-data; name="${safe(file.field)}"; filename="${safe(file.filename)}"\r\n`
    + `Content-Type: ${file.blob.type || 'application/octet-stream'}\r\n\r\n`;
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    blob: new Blob([head, file.blob, `\r\n--${boundary}--\r\n`]),
  };
}
