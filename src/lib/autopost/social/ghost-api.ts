/**
 * Ghost Admin API with a custom integration key: https://docs.ghost.org/admin-api
 * The site owner creates a custom integration (Settings, Integrations) and pastes its API URL and Admin API key
 * (id:secret). Each request carries a JWT signed with the hex-decoded secret (HS256, kid = id, aud /admin/, at most
 * five minutes). Integrations may upload media (POST /media/upload/) and create posts.
 *
 * The site address is chosen by a stranger, so every request goes through the checked HTTPS client of atproto-net:
 * https only, a domain name on the default port, every resolved address public (checked at connect time, so no DNS
 * rebinding), no redirects except the few checked hops of the first site lookup, and small answers.
 */
import { createHmac } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { request } from 'node:https';
import { safeHttpsUrl, safeLookup } from './atproto-net';

const KEY = /^([a-f0-9]{24}):([a-f0-9]{64})$/;
const SEGMENT = /^[A-Za-z0-9._~-]{1,100}$/;
/** Minimum API version we speak; Ghost 5 and 6 answer it. */
export const GHOST_ACCEPT_VERSION = 'v5.0';
const USER_AGENT = 'AutoPost/1.0 (+https://tubeforge.co/autopost)';

export interface GhostKey { id: string; secret: string }

export function parseGhostAdminKey(raw: unknown): GhostKey | null {
  if (typeof raw !== 'string') return null;
  const match = KEY.exec(raw.trim());
  return match ? { id: match[1], secret: match[2] } : null;
}

/**
 * The site's API URL as the integration screen shows it (https://<site>, optionally a subdirectory). A pasted admin
 * address (…/ghost/…) is cut back to the site. The result always ends with "/". Null for anything else: other schemes,
 * IP addresses, ports, credentials, queries, local names.
 */
export function parseGhostSiteUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  let text = raw.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = 'https://' + text;
  const parsed = URL.parse(text);
  if (!parsed) return null;
  parsed.hash = '';
  const url = safeHttpsUrl(parsed);
  if (!url || url.search) return null;
  const segments = url.pathname.split('/').filter(Boolean);
  const admin = segments.findIndex(s => s.toLowerCase() === 'ghost');
  const site = admin >= 0 ? segments.slice(0, admin) : segments;
  if (site.length > 5 || !site.every(s => SEGMENT.test(s))) return null;
  url.pathname = '/' + site.map(s => s + '/').join('');
  return url;
}

function b64url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url');
}

/** Admin API token: HS256 JWT, kid = key id, aud /admin/, valid five minutes. */
export function ghostToken(key: GhostKey, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: key.id }));
  const body = b64url(JSON.stringify({ iat, exp: iat + 300, aud: '/admin/' }));
  const signature = createHmac('sha256', Buffer.from(key.secret, 'hex')).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${signature}`;
}

/** A definite HTTP answer from the site. The message holds the step, the status and Ghost's error type only. */
export class GhostApiError extends Error {
  constructor(readonly step: string, readonly status: number, readonly type: string | null = null) {
    super(`Ghost ${step} returned HTTP ${status}${type ? ` (${type})` : ''}`);
    this.name = 'GhostApiError';
  }
}

export type GhostBody = { parts: (Buffer | { path: string })[]; length: number; type: string };
export interface GhostResponse { status: number; headers: Record<string, string>; body: Buffer }
export type GhostSend = (url: URL, init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: GhostBody;
  timeoutMs: number }) => Promise<GhostResponse>;

/** The real transport: checked address, no redirects followed, answers up to 1 MB, request bodies streamed from disk. */
export const ghostHttps: GhostSend = (target, init) => {
  const url = safeHttpsUrl(target);
  if (!url) return Promise.reject(new Error('Unsafe Ghost address'));
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: init.method, lookup: safeLookup as never, timeout: init.timeoutMs,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...init.headers,
        ...(init.body ? { 'Content-Type': init.body.type, 'Content-Length': String(init.body.length) } : {}) },
    }, res => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 1024 * 1024) { req.destroy(new Error('Ghost answer too large')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => {
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(res.headers)) if (value !== undefined) headers[name.toLowerCase()] = String(value);
        resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Ghost request timed out')));
    req.on('error', reject);
    if (!init.body) { req.end(); return; }
    const parts = [...init.body.parts];
    const next = () => {
      const part = parts.shift();
      if (!part) { req.end(); return; }
      if (Buffer.isBuffer(part)) { req.write(part); next(); return; }
      const stream = createReadStream(part.path);
      stream.on('error', error => req.destroy(error));
      stream.on('end', next);
      stream.pipe(req, { end: false });
    };
    next();
  });
};

function json(response: GhostResponse): Record<string, unknown> | null {
  try {
    const value = JSON.parse(response.body.toString('utf8')) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

function errorOf(response: GhostResponse, step: string) {
  const errors = json(response)?.errors;
  const type = Array.isArray(errors) ? (errors[0] as { type?: unknown } | undefined)?.type : undefined;
  return new GhostApiError(step, response.status, typeof type === 'string' && /^[A-Za-z]{1,40}$/.test(type) ? type : null);
}

const api = (base: URL, path: string) => new URL('ghost/api/admin/' + path, base);
const authed = (key: GhostKey) => ({ Authorization: `Ghost ${ghostToken(key)}`, 'Accept-Version': GHOST_ACCEPT_VERSION });
const https = (value: unknown) => typeof value === 'string' && value.length <= 1000 && /^https:\/\/[^\s"'<>]+$/.test(value) ? value : null;

export interface GhostSite { base: URL; title: string; icon: string | null }

/**
 * GET /ghost/api/admin/site/ (public, no key): proves the address is a Ghost site and names it. A site served from
 * another address (custom domain to ghost.io, www) redirects here; up to three such hops are followed, each one
 * checked like the pasted address and still pointing at the site endpoint.
 */
export async function readGhostSite(base: URL, send: GhostSend = ghostHttps): Promise<GhostSite> {
  let current = base;
  for (let hop = 0; hop <= 3; hop++) {
    const response = await send(api(current, 'site/'), { method: 'GET', headers: { 'Accept-Version': GHOST_ACCEPT_VERSION }, timeoutMs: 15_000 });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = URL.parse(response.headers.location ?? '', api(current, 'site/'));
      const moved = location && /\/ghost\/api\/admin\/site\/?$/.test(location.pathname) && !location.search
        ? parseGhostSiteUrl(location.href.replace(/ghost\/api\/admin\/site\/?$/, '')) : null;
      if (!moved) throw new GhostApiError('GET /site', response.status, 'redirect');
      current = moved;
      continue;
    }
    if (response.status !== 200) throw errorOf(response, 'GET /site');
    const site = json(response)?.site as Record<string, unknown> | undefined;
    if (!site || typeof site !== 'object' || typeof site.version !== 'string') throw new GhostApiError('GET /site', 200, 'not_ghost');
    const title = typeof site.title === 'string' ? site.title.trim().slice(0, 80) : '';
    return { base: current, title: title || current.hostname, icon: https(site.icon) };
  }
  throw new GhostApiError('GET /site', 310, 'redirect');
}

/** The site endpoint takes no key, so the key is proven on a cheap authenticated read. */
export async function verifyGhostKey(base: URL, key: GhostKey, send: GhostSend = ghostHttps): Promise<void> {
  const response = await send(api(base, 'posts/?limit=1&fields=id'), { method: 'GET', headers: authed(key), timeoutMs: 15_000 });
  if (response.status !== 200) throw errorOf(response, 'GET /posts');
}

export interface GhostFile { path: string; size: number; filename: string; type: string }

/** multipart/form-data with the files streamed from disk. */
export function multipart(fields: { name: string; file: GhostFile }[], boundary = 'autopost' + Date.now().toString(36)): GhostBody {
  const parts: (Buffer | { path: string })[] = [];
  let length = 0;
  for (const { name, file } of fields) {
    const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${file.filename}"\r\n`
      + `Content-Type: ${file.type}\r\n\r\n`);
    parts.push(head, { path: file.path }, Buffer.from('\r\n'));
    length += head.length + file.size + 2;
  }
  const tail = Buffer.from(`--${boundary}--\r\n`);
  parts.push(tail);
  return { parts, length: length + tail.length, type: `multipart/form-data; boundary=${boundary}` };
}

/** POST /ghost/api/admin/media/upload/: the video, with its frame as the poster. */
export async function uploadGhostMedia(base: URL, key: GhostKey, video: GhostFile, thumbnail: GhostFile | null,
  send: GhostSend = ghostHttps): Promise<{ url: string; thumbnail: string | null }> {
  const body = multipart([{ name: 'file', file: video }, ...(thumbnail ? [{ name: 'thumbnail', file: thumbnail }] : [])]);
  const response = await send(api(base, 'media/upload/'), { method: 'POST', headers: authed(key), body, timeoutMs: 15 * 60_000 });
  if (response.status !== 200 && response.status !== 201) throw errorOf(response, 'POST /media/upload');
  const media = (json(response)?.media as Record<string, unknown>[] | undefined)?.[0];
  const url = https(media?.url);
  if (!url) throw new GhostApiError('POST /media/upload', response.status, 'invalid_response');
  return { url, thumbnail: https(media?.thumbnail_url) };
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Post body: the description as paragraphs, then a Ghost video card. Koenig turns
 * <figure class="kg-card kg-video-card" data-kg-thumbnail> with a video in .kg-video-container into its video card.
 */
export function ghostPostHtml(description: string | null, video: { url: string; thumbnail: string | null }): string {
  const paragraphs = (description ?? '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`);
  const thumb = video.thumbnail ? ` data-kg-thumbnail="${escape(video.thumbnail)}"` : '';
  const poster = video.thumbnail ? ` poster="${escape(video.thumbnail)}"` : '';
  const card = `<figure class="kg-card kg-video-card"${thumb}><div class="kg-video-container">`
    + `<video src="${escape(video.url)}"${poster} controls playsinline preload="metadata"></video></div></figure>`;
  return [...paragraphs, card].join('\n');
}

/** POST /ghost/api/admin/posts/?source=html, published at once. */
export async function createGhostPost(base: URL, key: GhostKey, post: { title: string; html: string },
  send: GhostSend = ghostHttps): Promise<{ id: string; url: string | null }> {
  const raw = Buffer.from(JSON.stringify({ posts: [{ title: post.title, html: post.html, status: 'published' }] }));
  const response = await send(api(base, 'posts/?source=html'), { method: 'POST', headers: authed(key), timeoutMs: 60_000,
    body: { parts: [raw], length: raw.length, type: 'application/json' } });
  if (response.status !== 200 && response.status !== 201) throw errorOf(response, 'POST /posts');
  const created = (json(response)?.posts as Record<string, unknown>[] | undefined)?.[0];
  const id = typeof created?.id === 'string' && /^[a-f0-9]{24}$/.test(created.id) ? created.id : null;
  if (!id) throw new GhostApiError('POST /posts', response.status, 'invalid_response');
  return { id, url: https(created?.url) };
}
