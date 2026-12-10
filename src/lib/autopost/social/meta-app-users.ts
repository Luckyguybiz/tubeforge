import type { PrismaClient } from '@prisma/client';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';
import { socialConfig } from './config';
import { openToken } from './security';

const log = createLogger('meta-app-users');

/**
 * Meta's deauthorize and data deletion callbacks name a person by the id that one of our Meta apps sees, not by the
 * account id our channels carry. Instagram Login sends the app-scoped `id` of /me (the channel holds `user_id`, the
 * professional account id), Facebook Login sends the app-scoped Facebook user id (the channels hold Page and Instagram
 * account ids). The connection between the two is written at connect as an audit row with the channel id as target:
 * it outlives the token, so a deletion request that follows a deauthorize still finds the channel.
 * https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started
 */
export type MetaLoginApp = 'instagram' | 'facebook';
export const APP_USER_ACTION = { instagram: 'autopost.instagram.app_user', facebook: 'autopost.facebook.app_user' } as const;

const META_ID = /^\d{1,64}$/;
/** Channels each login app can sign in: Instagram Login only Instagram accounts, Facebook Login Pages and Instagram accounts. */
const CHANNEL = { instagram: /^ig:\d{1,64}$/, facebook: /^(fb|ig):\d{1,64}$/ } as const;

export function metaId(value: unknown): value is string {
  return typeof value === 'string' && META_ID.test(value);
}

async function recordMetaAppUser(app: MetaLoginApp, appUserId: string, channelIds: string[]) {
  const targets = [...new Set(channelIds.filter(id => CHANNEL[app].test(id)))];
  if (!targets.length) return;
  const action = APP_USER_ACTION[app];
  const known = await db.auditLog.findMany({ where: { action, target: { in: targets }, metadata: { path: ['appUserId'], equals: appUserId } }, select: { target: true } });
  const fresh = targets.filter(target => !known.some(row => row.target === target));
  if (fresh.length) await db.auditLog.createMany({ data: fresh.map(target => ({ userId: null, action, target, metadata: { appUserId } })) });
}

/** Records that `appUserId` signed in the channels. Never throws: a failure here must not cost the person the connection. */
export async function rememberMetaAppUser(app: MetaLoginApp, appUserId: unknown, channelIds: string[]): Promise<void> {
  if (!metaId(appUserId)) return;
  try {
    await recordMetaAppUser(app, appUserId, channelIds);
  } catch (error) {
    log.warn('Meta app user not recorded', { app, reason: error instanceof Error ? error.name : 'unknown' });
  }
}

type AuditReader = Pick<PrismaClient, 'auditLog'>;

/** Channel ids recorded for an app-scoped id of one of our Meta login apps. */
export async function metaAppUserChannels(client: AuditReader, app: MetaLoginApp, appUserId: string): Promise<string[]> {
  const rows = await client.auditLog.findMany({ where: { action: APP_USER_ACTION[app], metadata: { path: ['appUserId'], equals: appUserId } }, select: { target: true } });
  return [...new Set(rows.map(row => row.target).filter((target): target is string => !!target && CHANNEL[app].test(target)))];
}

type Lookup = { kind: 'id'; id: string } | { kind: 'rejected' } | { kind: 'failed' };

async function graphJson(url: URL, authorization: string): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const res = await fetch(url, { headers: { Authorization: authorization }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000) });
  const body = await res.json().catch(() => null);
  return { status: res.status, body: body && typeof body === 'object' ? body : null };
}

const revoked = (status: number, body: Record<string, unknown> | null) =>
  status === 401 || status === 403 || (status === 400 && (body?.error as { code?: unknown } | undefined)?.code === 190);

/** Instagram Login token: /me answers with both ids; the account id must be the channel's. */
async function instagramAppUser(token: string, channel: string): Promise<Lookup> {
  const version = socialConfig('instagram', 'instagram')?.graphVersion;
  if (!version) return { kind: 'failed' };
  const url = new URL(`https://graph.instagram.com/${version}/me`);
  url.searchParams.set('fields', 'id,user_id');
  const { status, body } = await graphJson(url, 'Bearer ' + token);
  if (revoked(status, body)) return { kind: 'rejected' };
  if (status !== 200 || !body || !metaId(body.id) || 'ig:' + String(body.user_id) !== channel) return { kind: 'failed' };
  return { kind: 'id', id: body.id };
}

/** Facebook Login token (a Page token): the inspection names the person who granted it, as our Facebook app sees them. */
async function facebookAppUser(token: string): Promise<Lookup> {
  const config = socialConfig('facebook');
  if (!config) return { kind: 'failed' };
  const url = new URL(`https://graph.facebook.com/${config.graphVersion}/debug_token`);
  url.searchParams.set('input_token', token);
  const { status, body } = await graphJson(url, `Bearer ${config.clientId}|${config.clientSecret}`);
  const data = body?.data as { is_valid?: unknown; app_id?: unknown; user_id?: unknown } | undefined;
  if (revoked(status, body) || (status === 200 && data?.is_valid === false)) return { kind: 'rejected' };
  if (status !== 200 || data?.is_valid !== true || String(data.app_id) !== config.clientId || !metaId(data.user_id)) return { kind: 'failed' };
  return { kind: 'id', id: data.user_id };
}

/** otherApp: grants issued by a Meta app that is no longer configured here; neither its token nor its callbacks reach us. */
export interface MetaAppUserBackfill { dryRun: boolean; grants: number; linked: number; filled: number; rejected: number; otherApp: number; failed: number }

/**
 * Fills the app-scoped id for Instagram and Facebook channels connected before connect recorded it, reading it with the
 * stored token. With dryRun nothing is written; the counts say what a real run would do.
 */
export async function backfillMetaAppUsers({ dryRun }: { dryRun: boolean }): Promise<MetaAppUserBackfill> {
  const summary: MetaAppUserBackfill = { dryRun, grants: 0, linked: 0, filled: 0, rejected: 0, otherApp: 0, failed: 0 };
  const grants = await db.account.findMany({
    where: { provider: { in: ['autopost_instagram', 'autopost_facebook'] }, access_token: { not: null } },
    select: { userId: true, provider: true, providerAccountId: true, access_token: true, scope: true, session_state: true },
    orderBy: { providerAccountId: 'asc' },
  });
  for (const grant of grants) {
    summary.grants++;
    const platform = grant.provider === 'autopost_facebook' ? 'facebook' : 'instagram';
    const app: MetaLoginApp = platform === 'instagram' && !!grant.scope?.split(/[, ]+/).includes('instagram_business_basic') ? 'instagram' : 'facebook';
    if (await db.auditLog.findFirst({ where: { action: APP_USER_ACTION[app], target: grant.providerAccountId }, select: { id: true } })) {
      summary.linked++;
      continue;
    }
    const client = process.env[app === 'instagram' ? 'AUTOPOST_INSTAGRAM_APP_ID' : 'AUTOPOST_META_APP_ID'];
    if (grant.session_state && grant.session_state !== client) {
      summary.otherApp++;
      continue;
    }
    let found: Lookup;
    try {
      const token = openToken(grant.access_token!, `${grant.userId}:${platform}:${grant.providerAccountId}:access`);
      found = app === 'instagram' ? await instagramAppUser(token, grant.providerAccountId) : await facebookAppUser(token);
      if (found.kind === 'id' && !dryRun) await recordMetaAppUser(app, found.id, [grant.providerAccountId]);
    } catch {
      found = { kind: 'failed' };
    }
    if (found.kind === 'id') summary.filled++;
    else summary[found.kind]++;
  }
  return summary;
}
