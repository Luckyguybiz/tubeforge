import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { clientIp } from '@/lib/autopost/http';
import { metaAppUserChannels } from './meta-app-users';

/**
 * Meta calls a deauthorize URL when a person removes one of our apps (Instagram Login, Facebook Login, Threads) and a
 * data deletion URL when they ask for their data to be deleted. Both arrive as a form field `signed_request`, signed
 * with the secret of that app. https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
 *
 * Either way the grants are deleted, what Meta told us about the account (name, picture, follower count) is cleared and
 * the channel is marked as needing a new sign-in. The channel row stays with the person's own schedule, videos and
 * history until they remove it; every request leaves an audit row.
 */
export type MetaApp = 'instagram' | 'facebook' | 'threads';
export type MetaCallbackKind = 'deauthorize' | 'deletion';

const payload = z.object({ algorithm: z.string(), user_id: z.coerce.string().regex(/^\d{1,90}$/) }).passthrough();

function base64url(value: string) {
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

export function parseMetaSignedRequest(signed: string, secret: string) {
  if (!signed || !secret) return null;
  const [sig, body, extra] = signed.split('.');
  if (!sig || !body || extra !== undefined) return null;
  const expected = createHmac('sha256', secret).update(body).digest();
  const actual = base64url(sig);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  let data: unknown;
  try { data = JSON.parse(base64url(body).toString('utf8')); } catch { return null; }
  const parsed = payload.safeParse(data);
  if (!parsed.success || parsed.data.algorithm.toUpperCase() !== 'HMAC-SHA256') return null;
  return { userId: parsed.data.user_id };
}

/**
 * Per app: its secret and client id, the channels it signs in, and the audit target of a request that matched nothing.
 * Instagram Login and Threads also send the id our channel carries; Facebook Login only sends the person's app-scoped id.
 */
const APP = {
  instagram: { secret: 'AUTOPOST_INSTAGRAM_APP_SECRET', client: 'AUTOPOST_INSTAGRAM_APP_ID', prefixes: ['ig:'], subject: 'ig:', direct: true },
  facebook: { secret: 'AUTOPOST_META_APP_SECRET', client: 'AUTOPOST_META_APP_ID', prefixes: ['fb:', 'ig:'], subject: 'fb-user:', direct: false },
  threads: { secret: 'AUTOPOST_THREADS_CLIENT_SECRET', client: 'AUTOPOST_THREADS_CLIENT_ID', prefixes: ['threads:'], subject: 'threads:', direct: true },
} as const;

const NETWORK = {
  'ig:': { provider: 'autopost_instagram', platform: 'INSTAGRAM', title: 'Instagram account' },
  'fb:': { provider: 'autopost_facebook', platform: 'FACEBOOK', title: 'Facebook Page' },
  'threads:': { provider: 'autopost_threads', platform: 'THREADS', title: 'Threads account' },
} as const;
type Prefix = keyof typeof NETWORK;

const networkOf = (channelId: string) => (Object.keys(NETWORK) as Prefix[]).find(prefix => channelId.startsWith(prefix));

/** Client ids of our other Meta apps: a deauthorize from one app does not end a grant that another one issued. */
function otherClients(app: MetaApp) {
  const own = process.env[APP[app].client];
  return (Object.keys(APP) as MetaApp[]).filter(other => other !== app).map(other => process.env[APP[other].client])
    .filter((id): id is string => !!id && id !== own);
}

/** Reads the form body once; `appUserId` is null unless the signature checks out with the app's secret. */
export async function readMetaSignedRequest(req: Request, app: MetaApp) {
  const contentType = req.headers.get('content-type') ?? '';
  const body = await req.text().catch(() => '');
  const signed = new URLSearchParams(body).get('signed_request') ?? '';
  const appUserId = parseMetaSignedRequest(signed, process.env[APP[app].secret] ?? '')?.userId ?? null;
  return { body, contentType, appUserId };
}

export const invalidSignedRequest = () => NextResponse.json({ error: 'invalid_signed_request' }, { status: 400 });

export function metaCallbackPing(network: string) {
  return new NextResponse(`${network} callback endpoint. POST with signed_request.`, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

/** Ends the grants of the channels a verified request names, clears what Meta told us about them and records it. */
export async function runMetaCallback(req: Request, app: MetaApp, kind: MetaCallbackKind, appUserId: string) {
  const spec = APP[app];
  const code = kind === 'deletion' ? randomBytes(8).toString('hex') : null;
  const now = new Date();
  await db.$transaction(async tx => {
    const linked = app === 'threads' ? [] : await metaAppUserChannels(tx, app, appUserId);
    const candidates = [...new Set([...(spec.direct ? [spec.subject + appUserId] : []), ...linked])]
      .filter(id => spec.prefixes.some(prefix => id.startsWith(prefix)));
    const grants = await tx.account.findMany({
      where: { provider: { in: spec.prefixes.map(prefix => NETWORK[prefix].provider) }, providerAccountId: { in: candidates } },
      select: { id: true, userId: true, providerAccountId: true, session_state: true },
    });
    // A deletion request ends every grant of the account; a deauthorize only those this app issued.
    const others = kind === 'deletion' ? [] : otherClients(app);
    const ended = grants.filter(grant => !grant.session_state || !others.includes(grant.session_state));
    const kept = grants.filter(grant => !ended.includes(grant));
    if (ended.length) await tx.account.deleteMany({ where: { id: { in: ended.map(grant => grant.id) } } });
    const keptIds = new Set(kept.map(grant => grant.providerAccountId));
    const clear = candidates.filter(id => !keptIds.has(id));
    const channels = clear.length
      ? await tx.channel.findMany({ where: { id: { in: clear } }, select: { id: true, userId: true, platform: true } })
      : [];
    const cleaned: { id: string; userId: string }[] = [];
    for (const channel of channels) {
      const prefix = networkOf(channel.id);
      if (!prefix || !clear.includes(channel.id) || channel.platform !== NETWORK[prefix].platform) continue;
      const { platform, title } = NETWORK[prefix];
      await tx.channel.updateMany({ where: { id: channel.id, platform }, data: { title, thumbnail: null, subscribers: 0 } });
      await tx.autopostChannel.updateMany({ where: { channelId: channel.id, connectionLostAt: null }, data: { connectionLostAt: now } });
      cleaned.push(channel);
    }
    // One row per owner and channel, each with the totals of the request; a request that matched nothing still leaves one.
    const rows = new Map<string, { userId: string | null; target: string }>();
    const add = (userId: string | null, target: string) => rows.set(`${userId}|${target}`, { userId, target });
    for (const channel of cleaned) add(channel.userId, channel.id);
    for (const grant of grants) add(grant.userId, grant.providerAccountId);
    if (!rows.size) add(null, spec.subject + appUserId);
    const metadata = { ...(code ? { confirmation: code } : {}), removed: ended.length, channels: cleaned.length, ...(kept.length ? { kept: kept.length } : {}) };
    const action = `autopost.${app}.${kind === 'deletion' ? 'data_deletion' : 'deauthorized'}`;
    await tx.auditLog.createMany({ data: [...rows.values()].map(row => ({
      ...row, action, metadata, ipAddress: clientIp(req), userAgent: req.headers.get('user-agent')?.slice(0, 200) ?? null,
    })) });
  });
  return code
    ? NextResponse.json({ url: 'https://tubeforge.co/delete-account?confirmation=' + code, confirmation_code: code })
    : NextResponse.json({ received: true });
}

async function facebookCallback(req: Request, kind: MetaCallbackKind) {
  const { appUserId } = await readMetaSignedRequest(req, 'facebook');
  if (!appUserId) return invalidSignedRequest();
  return runMetaCallback(req, 'facebook', kind, appUserId);
}

/** The person removed Auto Post Scheduler in Facebook (Business Integrations): its Page and Instagram tokens are dead. */
export function facebookDeauthorize(req: Request) {
  return facebookCallback(req, 'deauthorize');
}

/** The person asked Meta to delete the data Auto Post Scheduler got through Facebook Login. */
export function facebookDataDeletion(req: Request) {
  return facebookCallback(req, 'deletion');
}
