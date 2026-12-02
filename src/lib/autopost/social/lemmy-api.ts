/**
 * Lemmy on any server the person names. API v3 (Lemmy 0.19, the current stable line; Lemmy 1.0 keeps a v3
 * compatibility layer): https://join-lemmy.org/api and crates/api/routes_v3 of https://github.com/LemmyNet/lemmy.
 *
 * - GET /api/v3/site confirms the server runs Lemmy (version) and, signed in, names the person (my_user).
 * - POST /api/v3/user/login { username_or_email, password, totp_2fa_token? } answers { jwt }. The password is used for
 *   that one request and never stored or logged. Lemmy keeps the session until logout or a password change.
 * - GET /api/v3/community?name= (resolve_object for a community the server has not seen yet) finds the community.
 * - Files go to pict-rs through Lemmy: POST /pictrs/image (multipart field images[]) on 0.19, POST /api/v4/image on 1.0.
 *   Video is accepted only where the admin allows it; otherwise the upload is refused.
 * - POST /api/v3/post { name, community_id, url, body } publishes. Titles are 3 to 200 characters on one line, bodies
 *   up to 50000 characters (crates/utils/src/utils/validation.rs).
 */
import { z } from 'zod';
import { InstanceError, InstanceHttpError, instanceHost, instanceJson, instanceRequest, multipartBody, uploadDeadlineMs,
  type InstanceResponse } from './instance-net';

export const LEMMY_PROVIDER = 'autopost_lemmy';
export const LEMMY_TITLE_MIN = 3;
export const LEMMY_TITLE_MAX = 200;
export const LEMMY_BODY_MAX = 50_000;

const CODE = /^[a-z0-9_]{1,60}$/;

export async function lemmyCall(host: string, path: string, step: string, init: {
  method?: 'GET' | 'POST'; json?: object; token?: string; body?: Blob; contentType?: string; deadlineMs?: number;
} = {}): Promise<InstanceResponse> {
  const response = await instanceRequest(host, path, {
    method: init.method ?? (init.json || init.body ? 'POST' : 'GET'),
    body: init.json ? JSON.stringify(init.json) : init.body, deadlineMs: init.deadlineMs,
    headers: {
      ...(init.json ? { 'Content-Type': 'application/json' } : init.contentType ? { 'Content-Type': init.contentType } : {}),
      ...(init.token ? { Authorization: 'Bearer ' + init.token } : {}),
    },
  });
  if (response.status < 200 || response.status >= 300) {
    const json = instanceJson(response) as { error?: unknown; code?: unknown } | null;
    const code = typeof json?.error === 'string' ? json.error : typeof json?.code === 'string' ? json.code : '';
    throw new InstanceHttpError('Lemmy', step, response.status, CODE.test(code) ? code : '');
  }
  return response;
}

const Person = z.object({
  id: z.number().int().positive(), name: z.string().regex(/^[A-Za-z0-9_]{1,100}$/), display_name: z.string().max(200).nullable().optional(),
  avatar: z.string().max(2000).nullable().optional(), banned: z.boolean().optional(), deleted: z.boolean().optional(),
}).passthrough();
const Site = z.object({
  version: z.string().min(1).max(100),
  my_user: z.object({ local_user_view: z.object({ person: Person }).passthrough() }).passthrough().nullable().optional(),
}).passthrough();

/** Confirms the host runs Lemmy. */
export async function lemmyServer(host: string): Promise<{ version: string }> {
  let raw: unknown;
  try { raw = instanceJson(await lemmyCall(host, '/api/v3/site', '/api/v3/site')); }
  catch (error) {
    if (error instanceof InstanceHttpError && error.status >= 400 && error.status < 500) throw new InstanceError('instance_unsupported');
    throw error;
  }
  const site = Site.safeParse(raw);
  if (!site.success) throw new InstanceError('instance_unsupported');
  return { version: site.data.version };
}

const Login = z.object({ jwt: z.string().min(20).max(2000) }).passthrough();

/**
 * Lemmy answers 400 with incorrect_login, missing_totp_token or incorrect_totp_token, and also with email_not_verified,
 * registration_application_is_pending or a ban. The code is kept, the password goes nowhere else.
 */
export async function lemmyLogin(host: string, login: { username: string; password: string; totp?: string }): Promise<string> {
  const response = await lemmyCall(host, '/api/v3/user/login', '/api/v3/user/login', {
    json: { username_or_email: login.username, password: login.password, ...(login.totp ? { totp_2fa_token: login.totp } : {}) },
  });
  return Login.parse(instanceJson(response)).jwt;
}

export async function lemmyMe(host: string, jwt: string) {
  const site = Site.parse(instanceJson(await lemmyCall(host, '/api/v3/site', '/api/v3/site (signed in)', { token: jwt })));
  const person = site.my_user?.local_user_view.person;
  if (!person) throw new InstanceHttpError('Lemmy', '/api/v3/site (signed in)', 401);
  return person;
}

/**
 * The community the person typed: "!videos@lemmy.world", "videos@lemmy.world", "videos" (on the person's own server) or
 * a link https://lemmy.world/c/videos. Returns the name as Lemmy looks it up ("videos" or "videos@lemmy.world").
 */
export function lemmyCommunityName(raw: unknown, home: string): string | null {
  if (typeof raw !== 'string') return null;
  let text = raw.trim().replace(/^!/, '');
  const link = /^https:\/\/([^/?#]+)\/c\/([A-Za-z0-9_]{1,100})(?:@([^/?#]+))?\/?$/i.exec(text);
  if (link) text = link[3] ? `${link[2]}@${link[3]}` : `${link[2]}@${link[1]}`;
  const match = /^([A-Za-z0-9_]{1,100})(?:@(.+))?$/.exec(text);
  if (!match) return null;
  const host = match[2] ? instanceHost(match[2]) : home;
  if (!host) return null;
  return host === home ? match[1].toLowerCase() : `${match[1].toLowerCase()}@${host}`;
}

const Community = z.object({
  id: z.number().int().positive(), name: z.string().regex(/^[A-Za-z0-9_]{1,100}$/), title: z.string().max(300).optional(),
  icon: z.string().max(2000).nullable().optional(), actor_id: z.string().max(2000).optional(), ap_id: z.string().max(2000).optional(),
  removed: z.boolean().optional(), deleted: z.boolean().optional(), posting_restricted_to_mods: z.boolean().optional(),
}).passthrough();
const CommunityView = z.object({ community: Community, banned_from_community: z.boolean().optional() }).passthrough();
const GetCommunity = z.object({
  community_view: CommunityView,
  moderators: z.array(z.object({ moderator: z.object({ id: z.number().int() }).passthrough() }).passthrough()).max(1000).optional(),
}).passthrough();
const Resolved = z.object({ community: CommunityView.nullable().optional() }).passthrough();

export interface LemmyCommunity {
  id: number; name: string; title: string; host: string; icon: string | null; restricted: boolean; moderator: boolean; banned: boolean;
}

/** Finds the community, asking the server to fetch a remote one it has not seen yet. Null when there is none. */
export async function lemmyCommunity(host: string, jwt: string, name: string, personId: number): Promise<LemmyCommunity | null> {
  let found: z.infer<typeof GetCommunity> | null = null;
  try {
    found = GetCommunity.parse(instanceJson(await lemmyCall(host, '/api/v3/community?name=' + encodeURIComponent(name),
      '/api/v3/community', { token: jwt })));
  } catch (error) {
    if (!(error instanceof InstanceHttpError && (error.status === 404 || error.status === 400))) throw error;
  }
  if (!found && name.includes('@')) {
    try {
      const resolved = Resolved.parse(instanceJson(await lemmyCall(host, '/api/v3/resolve_object?q=' + encodeURIComponent('!' + name),
        '/api/v3/resolve_object', { token: jwt })));
      if (resolved.community) {
        found = GetCommunity.parse(instanceJson(await lemmyCall(host, '/api/v3/community?id=' + resolved.community.community.id,
          '/api/v3/community', { token: jwt })));
      }
    } catch (error) {
      if (!(error instanceof InstanceHttpError && (error.status === 404 || error.status === 400))) throw error;
    }
  }
  if (!found) return null;
  const c = found.community_view.community;
  if (c.removed || c.deleted) return null;
  const actor = URL.parse(c.actor_id ?? c.ap_id ?? '');
  const icon = c.icon ? URL.parse(c.icon) : null;
  return {
    id: c.id, name: c.name, title: c.title?.trim() || c.name, host: actor?.hostname || host,
    icon: icon && icon.protocol === 'https:' && !icon.username && !icon.port ? icon.toString() : null,
    restricted: c.posting_restricted_to_mods === true,
    moderator: (found.moderators ?? []).some(m => m.moderator.id === personId),
    banned: found.community_view.banned_from_community === true,
  };
}

/** Title and body as Lemmy takes them: a title over 200 characters is cut and kept whole at the top of the body. */
export function lemmyText(title: string, description: string | null): { name: string; body: string | null } {
  const clean = title.replace(/\s+/g, ' ').trim();
  let name = clean;
  if (Array.from(name).length > LEMMY_TITLE_MAX) name = Array.from(name).slice(0, LEMMY_TITLE_MAX - 1).join('').trimEnd() + '…';
  const body = [name === clean ? '' : title.trim(), description?.trim() ?? ''].filter(Boolean).join('\n\n');
  return { name, body: body ? Array.from(body).slice(0, LEMMY_BODY_MAX).join('') : null };
}

const Pictrs = z.object({ files: z.array(z.object({ file: z.string().regex(/^[A-Za-z0-9._-]{1,200}$/) }).passthrough()).min(1) }).passthrough();
const ImageV4 = z.object({ image_url: z.string().max(2000) }).passthrough();

/**
 * Uploads the video to the server's pict-rs. 0.19 serves POST /pictrs/image; 1.0 moved it to POST /api/v4/image. Both
 * pass the multipart body to pict-rs, which takes the file in images[]. Returns the public https link of the file.
 */
export async function lemmyUpload(host: string, jwt: string, file: { filename: string; blob: Blob }): Promise<string> {
  const send = (path: string) => {
    const form = multipartBody({}, { field: 'images[]', filename: file.filename, blob: file.blob });
    return lemmyCall(host, path, path, { token: jwt, body: form.blob, contentType: form.contentType, deadlineMs: uploadDeadlineMs(form.blob.size) });
  };
  let link: string;
  try {
    const answer = Pictrs.parse(instanceJson(await send('/pictrs/image')));
    link = `https://${host}/pictrs/image/${answer.files[0].file}`;
  } catch (error) {
    if (!(error instanceof InstanceHttpError && (error.status === 404 || error.status === 405))) throw error;
    link = ImageV4.parse(instanceJson(await send('/api/v4/image'))).image_url;
  }
  const url = URL.parse(link);
  if (!url || url.protocol !== 'https:' || url.username || url.port || instanceHost(url.hostname) !== url.hostname) {
    throw new InstanceHttpError('Lemmy', 'image upload', 502);
  }
  return url.toString();
}

const Created = z.object({ post_view: z.object({ post: z.object({ id: z.number().int().positive() }).passthrough() }).passthrough() }).passthrough();

export async function lemmyCreatePost(host: string, jwt: string, post: { name: string; communityId: number; url: string; body: string | null }) {
  const answer = await lemmyCall(host, '/api/v3/post', '/api/v3/post', {
    token: jwt, json: { name: post.name, community_id: post.communityId, url: post.url, ...(post.body ? { body: post.body } : {}) },
  });
  return Created.parse(instanceJson(answer)).post_view.post.id;
}
