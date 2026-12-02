/**
 * Misskey sign-in with MiAuth, on any Misskey server the person names:
 * https://misskey-hub.net/en/docs/for-developers/api/token/miauth/
 *
 * 1. The browser opens https://<host>/miauth/<session>?name=...&callback=...&permission=... (session: a new UUID).
 * 2. After the person allows access, Misskey redirects to the callback with ?session=<session>.
 * 3. POST https://<host>/api/miauth/<session>/check answers { ok, token, user } once (the token is marked fetched).
 *
 * The session is our connection state: only its hash is stored, and the callback is matched by it.
 * MiAuth tokens do not expire; the person revokes them in the Misskey settings.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { SocialApiError } from './api';
import { InstanceError, InstanceHttpError, instanceJson, instanceRequest } from './instance-net';
import type { SocialIdentity } from './oauth-api';

export const MISSKEY_PROVIDER = 'autopost_misskey';
export const MISSKEY_CALLBACK = 'https://tubeforge.co/api/v1/auth/misskey/callback';
/** Post notes, upload to the drive, read the account (its id, name and role policies). */
export const MISSKEY_PERMISSIONS = ['write:notes', 'write:drive', 'read:account'];
/** Misskey's own note limit (MAX_NOTE_TEXT_LENGTH); servers announce theirs as maxNoteTextLength in /api/meta. */
export const MISSKEY_TEXT_DEFAULT = 3000;
export const MISSKEY_SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const APP_NAME = 'Auto Post Scheduler';

/** Limits of the server and of the person's roles, kept with the channel (instance-profile.ts). */
export const MisskeyProfile = z.object({
  host: z.string().min(1).max(253),
  textMax: z.number().int().positive(),
  /** Largest upload in bytes: the server limit and the person's role limit (maxFileSizeMb), whichever is lower. */
  fileBytes: z.number().int().positive().nullable(),
  /** MIME types the person's roles may upload (uploadableFileTypes, may hold wildcards); null when not announced. */
  types: z.array(z.string().max(100)).max(100).nullable(),
}).strict();
export type MisskeyProfile = z.infer<typeof MisskeyProfile>;

/** What the start keeps (sealed) for the callback. */
export const MisskeyPendingSchema = z.object({
  host: z.string().min(1).max(253), textMax: z.number().int().positive(), fileBytes: z.number().int().positive().nullable(),
}).strict();
export type MisskeyPending = z.infer<typeof MisskeyPendingSchema>;

const ErrorBody = z.object({ error: z.object({ code: z.string().regex(/^[A-Z0-9_]{1,80}$/).optional() }).passthrough() }).passthrough();

/** POST https://<host>/api/<endpoint> with a JSON body, as every Misskey API call is made. */
export async function misskeyApi(host: string, endpoint: string, body: object, token?: string, step = endpoint) {
  const response = await instanceRequest(host, '/api/' + endpoint, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  });
  const json = instanceJson(response);
  if (response.status < 200 || response.status >= 300) {
    const parsed = ErrorBody.safeParse(json);
    throw new InstanceHttpError('Misskey', step, response.status, parsed.success ? parsed.data.error.code ?? '' : '');
  }
  return json;
}

const Meta = z.object({
  version: z.string().max(200),
  maxNoteTextLength: z.number().int().positive().optional(),
  maxFileSize: z.number().int().positive().optional(),
}).passthrough();

/** Confirms the host runs Misskey (or a fork that speaks its API) and reads its note and file limits. */
export async function misskeyServer(host: string): Promise<MisskeyPending> {
  let raw: unknown;
  try { raw = await misskeyApi(host, 'meta', { detail: false }, undefined, 'meta'); }
  catch (error) {
    // Mastodon, Pixelfed and plain websites answer 404 or 405 here.
    if (error instanceof InstanceHttpError && error.status >= 400 && error.status < 500) throw new InstanceError('instance_unsupported');
    throw error;
  }
  const meta = Meta.safeParse(raw);
  if (!meta.success) throw new InstanceError('instance_unsupported');
  return { host, textMax: meta.data.maxNoteTextLength ?? MISSKEY_TEXT_DEFAULT, fileBytes: meta.data.maxFileSize ?? null };
}

export function newMisskeySession(): string {
  return randomUUID();
}

export function misskeyAuthorizationUrl(host: string, session: string): string {
  if (!MISSKEY_SESSION.test(session)) throw new Error('Invalid MiAuth session');
  const url = new URL(`https://${host}/miauth/${session}`);
  url.search = new URLSearchParams({ name: APP_NAME, callback: MISSKEY_CALLBACK, permission: MISSKEY_PERMISSIONS.join(',') }).toString();
  return url.toString();
}

const User = z.object({
  id: z.string().regex(/^[A-Za-z0-9]{1,32}$/),
  username: z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/),
  host: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
}).passthrough();
const Check = z.object({ ok: z.literal(true), token: z.string().min(1).max(512), user: User.optional() }).passthrough();
const Me = User.extend({
  isSuspended: z.boolean().optional(),
  policies: z.object({
    maxFileSizeMb: z.number().positive().optional(),
    canPublicNote: z.boolean().optional(),
    uploadableFileTypes: z.array(z.string().max(100)).max(100).optional(),
  }).passthrough().optional(),
}).passthrough();

export type MisskeyIdentity = SocialIdentity & { profile: MisskeyProfile };

/**
 * Collects the token for the session, then names the channel after the account. Returns null for an account that
 * cannot post publicly (a role without canPublicNote, or a suspended account).
 */
export async function finishMisskeyAuthorization(pending: MisskeyPending, session: string): Promise<MisskeyIdentity | null> {
  if (!MISSKEY_SESSION.test(session)) throw new Error('Invalid MiAuth session');
  const response = await instanceRequest(pending.host, `/api/miauth/${session}/check`, {
    method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' },
  });
  if (response.status !== 200) throw new InstanceHttpError('Misskey', 'miauth/check', response.status);
  const check = Check.safeParse(instanceJson(response));
  // ok: false means the person did not allow access, or the token was collected already.
  if (!check.success) throw new SocialApiError('auth', false, false, 'misskey_not_granted');
  const token = check.data.token;
  const me = Me.parse(await misskeyApi(pending.host, 'i', {}, token, 'i'));
  if (check.data.user && check.data.user.id !== me.id) throw new SocialApiError('invalid_response');
  // A remote user cannot sign in here; host is null for accounts of this server.
  if (me.host) throw new SocialApiError('invalid_response');
  if (me.isSuspended || me.policies?.canPublicNote === false) return null;
  const roleBytes = me.policies?.maxFileSizeMb ? Math.floor(me.policies.maxFileSizeMb * 1024 * 1024) : null;
  const limits = [pending.fileBytes, roleBytes].filter((n): n is number => typeof n === 'number' && n > 0);
  const avatar = me.avatarUrl && me.avatarUrl.startsWith('https://') && me.avatarUrl.length <= 2000 ? me.avatarUrl : null;
  return {
    remoteId: me.id, title: `@${me.username}@${pending.host}`, thumbnail: avatar,
    accessToken: token, refreshToken: null, expiresAt: null, scope: MISSKEY_PERMISSIONS.join(','),
    profile: { host: pending.host, textMax: pending.textMax, fileBytes: limits.length ? Math.min(...limits) : null,
      types: me.policies?.uploadableFileTypes ?? null },
  };
}

/** A Misskey channel is the account on its server: misskey:<user id>@<host>. Channel ids stay within 100 characters. */
export function misskeyChannelId(userId: string, host: string): string {
  const id = `misskey:${userId}@${host}`;
  if (!/^[A-Za-z0-9]{1,32}$/.test(userId) || id.length > 100) throw new Error('Invalid Misskey account identifier');
  return id;
}

export function misskeyHostOf(channelId: string): string | null {
  const match = /^misskey:[A-Za-z0-9]{1,32}@([a-z0-9.-]{3,253})$/.exec(channelId);
  return match ? match[1] : null;
}
