/**
 * PeerTube on any server the person names (REST API reference: https://docs.joinpeertube.org/api-rest-reference.html,
 * openapi.yaml of https://github.com/Chocobozzz/PeerTube, 8.x):
 *
 * - GET /api/v1/config confirms the server runs PeerTube (serverVersion) and names the accepted video extensions and the
 *   resumable upload chunk limits (client.videos.resumableUpload).
 * - PeerTube has no OAuth authorization screen for apps: GET /api/v1/oauth-clients/local gives the server's own client,
 *   POST /api/v1/users/token takes the password grant once (x-peertube-otp header for two-factor accounts). The password
 *   is used for that one request: it is never stored, logged or put into an error. The access token lasts a day, the
 *   refresh token two weeks by default; both are kept sealed and renewed with the refresh_token grant.
 * - GET /api/v1/users/me names the account, its video channels, its quota and whether it is blocked.
 * - Videos go up with the resumable protocol (POST, then PUT chunks with Content-Range, 308 until the last chunk).
 *
 * Every request goes through instance-net.ts (public https hosts only, checked at connect time, no redirects).
 */
import { z } from 'zod';
import { InstanceError, InstanceHttpError, instanceJson, instanceRequest, type InstanceResponse } from './instance-net';

export const PEERTUBE_PROVIDER = 'autopost_peertube';
/** VideoUploadRequestCommon.name: 3 to 120 characters; description up to 10000. */
export const PEERTUBE_NAME_MIN = 3;
export const PEERTUBE_NAME_MAX = 120;
export const PEERTUBE_DESCRIPTION_MAX = 10_000;
/** Chunk size when the server names no limits; PeerTube's own web client uses about 1 to 10 MB. */
const DEFAULT_CHUNK = 8 * 1024 * 1024;

const CODE = /^[a-z0-9_]{1,60}$/;

/** One call; a non-2xx answer becomes InstanceHttpError with PeerTube's error `code` (never the body text). */
export async function peertubeCall(host: string, path: string, step: string, init: {
  method?: 'GET' | 'POST' | 'PUT'; json?: object; form?: Record<string, string>; token?: string; headers?: Record<string, string>;
  body?: Blob | string; deadlineMs?: number; accept?: number[];
} = {}): Promise<InstanceResponse> {
  const body = init.json ? JSON.stringify(init.json) : init.form ? new URLSearchParams(init.form).toString() : init.body;
  const response = await instanceRequest(host, path, {
    method: init.method ?? (body === undefined ? 'GET' : 'POST'), body, deadlineMs: init.deadlineMs,
    headers: {
      ...(init.json ? { 'Content-Type': 'application/json' } : init.form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(init.token ? { Authorization: 'Bearer ' + init.token } : {}), ...init.headers,
    },
  });
  const accepted = init.accept ?? [];
  if ((response.status < 200 || response.status >= 300) && !accepted.includes(response.status)) {
    const code = (instanceJson(response) as { code?: unknown } | null)?.code;
    throw new InstanceHttpError('PeerTube', step, response.status, typeof code === 'string' && CODE.test(code) ? code : '');
  }
  return response;
}

const Config = z.object({
  serverVersion: z.string().min(1).max(100),
  instance: z.object({ name: z.string().max(300).optional() }).passthrough().optional(),
  client: z.object({ videos: z.object({ resumableUpload: z.object({
    // 0 means no limit (framatube.org announces maxChunkSize 0).
    maxChunkSize: z.number().int().nonnegative().optional(), minChunkSize: z.number().int().nonnegative().optional(),
  }).passthrough().optional() }).passthrough().optional() }).passthrough().optional(),
  video: z.object({ file: z.object({ extensions: z.array(z.string().max(20)).max(500).optional() }).passthrough().optional() }).passthrough().optional(),
}).passthrough();

export interface PeertubeServer {
  host: string;
  /** Lower case extensions with the dot (".mp4"); null when the server does not say. */
  extensions: string[] | null;
  chunkBytes: number;
}

/** Confirms the host runs PeerTube and reads its upload rules. */
export async function peertubeServer(host: string): Promise<PeertubeServer> {
  let raw: unknown;
  try { raw = instanceJson(await peertubeCall(host, '/api/v1/config', '/api/v1/config')); }
  catch (error) {
    // Mastodon, Lemmy and plain websites answer 404 here.
    if (error instanceof InstanceHttpError && error.status >= 400 && error.status < 500) throw new InstanceError('instance_unsupported');
    throw error;
  }
  const config = Config.safeParse(raw);
  if (!config.success) throw new InstanceError('instance_unsupported');
  const limits = config.data.client?.videos?.resumableUpload;
  let chunk = DEFAULT_CHUNK;
  if (limits?.maxChunkSize) chunk = Math.min(chunk, limits.maxChunkSize);
  if (limits?.minChunkSize) chunk = Math.max(chunk, limits.minChunkSize);
  const extensions = config.data.video?.file?.extensions?.map(e => e.toLowerCase()) ?? null;
  return { host, extensions: extensions?.length ? extensions : null, chunkBytes: chunk };
}

const Client = z.object({ client_id: z.string().regex(/^[A-Za-z0-9]{1,64}$/), client_secret: z.string().regex(/^[A-Za-z0-9]{1,64}$/) }).passthrough();
export type PeertubeClient = { clientId: string; clientSecret: string };

export async function peertubeClient(host: string): Promise<PeertubeClient> {
  const client = Client.parse(instanceJson(await peertubeCall(host, '/api/v1/oauth-clients/local', '/api/v1/oauth-clients/local')));
  return { clientId: client.client_id, clientSecret: client.client_secret };
}

const Token = z.object({
  access_token: z.string().min(1).max(512), refresh_token: z.string().min(1).max(512),
  expires_in: z.number().int().nonnegative().optional(), refresh_token_expires_in: z.number().int().nonnegative().optional(),
}).passthrough();
export interface PeertubeTokens { accessToken: string; refreshToken: string; expiresAt: number; refreshExpiresAt: number }

function tokens(raw: unknown, now = Math.floor(Date.now() / 1000)): PeertubeTokens {
  const t = Token.parse(raw);
  return { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: now + (t.expires_in ?? 86_400),
    refreshExpiresAt: now + (t.refresh_token_expires_in ?? 14 * 86_400) };
}

/**
 * The password grant. `password` and `otp` go to the server in this one request body and header only. PeerTube answers
 * 400 invalid_grant for a wrong login, 401 missing_two_factor when the account needs the code.
 */
export async function peertubeLogin(host: string, client: PeertubeClient, login: { username: string; password: string; otp?: string }) {
  const response = await peertubeCall(host, '/api/v1/users/token', '/api/v1/users/token', {
    form: { client_id: client.clientId, client_secret: client.clientSecret, grant_type: 'password', username: login.username,
      password: login.password },
    headers: login.otp ? { 'x-peertube-otp': login.otp } : {},
  });
  return tokens(instanceJson(response));
}

export async function peertubeRefresh(host: string, client: PeertubeClient, refreshToken: string) {
  const response = await peertubeCall(host, '/api/v1/users/token', '/api/v1/users/token (refresh)', {
    form: { client_id: client.clientId, client_secret: client.clientSecret, grant_type: 'refresh_token', refresh_token: refreshToken },
  });
  return tokens(instanceJson(response));
}

const Avatar = z.object({ path: z.string().max(500).optional(), fileUrl: z.string().max(1000).optional(), width: z.number().optional() }).passthrough();
const Channel = z.object({
  id: z.number().int().positive(), name: z.string().regex(/^[A-Za-z0-9_.:-]{1,100}$/), displayName: z.string().max(200).optional(),
  avatars: z.array(Avatar).max(20).optional(),
}).passthrough();
const Me = z.object({
  id: z.number().int().positive(), username: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/),
  blocked: z.boolean().optional(), videoQuota: z.number().int().optional(), videoQuotaDaily: z.number().int().optional(),
  account: z.object({ displayName: z.string().max(200).optional(), avatars: z.array(Avatar).max(20).optional() }).passthrough().optional(),
  videoChannels: z.array(Channel).max(100).optional(),
}).passthrough();
export type PeertubeMe = z.infer<typeof Me>;

export async function peertubeMe(host: string, token: string): Promise<PeertubeMe> {
  return Me.parse(instanceJson(await peertubeCall(host, '/api/v1/users/me', '/api/v1/users/me', { token })));
}

/** An avatar of the server itself, as an https link; the largest one up to 600 px. */
export function peertubeAvatar(host: string, avatars: z.infer<typeof Avatar>[] | undefined): string | null {
  const best = [...(avatars ?? [])].filter(a => (a.width ?? 0) <= 600).sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0] ?? avatars?.[0];
  const raw = best?.fileUrl ?? (best?.path ? `https://${host}${best.path}` : null);
  const url = raw ? URL.parse(raw) : null;
  return url && url.protocol === 'https:' && !url.username && !url.port && url.toString().length <= 2000 ? url.toString() : null;
}

/** Name and description as PeerTube takes them: a title over 120 characters is cut and kept whole in the description. */
export function peertubeText(title: string, description: string | null): { name: string; description: string | null } {
  const clean = title.trim();
  let name = clean;
  if (name.length > PEERTUBE_NAME_MAX) {
    const points = Array.from(name);
    while (points.join('').length > PEERTUBE_NAME_MAX - 1) points.pop();
    name = points.join('').trimEnd() + '…';
  }
  const parts = [name === clean ? '' : clean, description?.trim() ?? ''].filter(Boolean);
  const text = parts.join('\n\n').slice(0, PEERTUBE_DESCRIPTION_MAX);
  // PeerTube refuses descriptions under 3 characters.
  return { name, description: text.length >= 3 ? text : null };
}

const UploadId = /^[A-Za-z0-9_-]{1,200}$/;

/** The upload id from the Location of the resumable start; the address must stay on the same server and route. */
export function peertubeUploadId(location: string | undefined, host: string): string | null {
  if (!location) return null;
  const url = URL.parse(location, `https://${host}`);
  if (!url || url.protocol !== 'https:' || url.hostname !== host || url.port || url.pathname !== '/api/v1/videos/upload-resumable') return null;
  const id = url.searchParams.get('upload_id');
  return id && UploadId.test(id) ? id : null;
}

export const uploadPath = (uploadId: string) => {
  if (!UploadId.test(uploadId)) throw new Error('Invalid PeerTube upload id');
  return '/api/v1/videos/upload-resumable?upload_id=' + uploadId;
};

/** Bytes the server holds from a 308 answer: "Range: bytes=0-262143" means 262144. No Range means none. */
export function receivedBytes(range: string | undefined): number {
  const match = /^bytes=0-(\d{1,15})$/.exec(range?.trim() ?? '');
  return match ? Number(match[1]) + 1 : 0;
}

export const VideoUploaded = z.object({ video: z.object({
  id: z.number().int().positive(), uuid: z.string().regex(/^[0-9a-f-]{36}$/), shortUUID: z.string().regex(/^[A-Za-z0-9]{1,40}$/).optional(),
}).passthrough() }).passthrough();
