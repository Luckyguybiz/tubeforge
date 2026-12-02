/**
 * Ties a channel connection to the person who started it.
 *
 * A provider sends its answer (the authorization code) to whichever browser
 * finished the consent screen. Without a binding, somebody could start a
 * connection under their own key, send the provider link to someone else and
 * receive that person's channel. Two ways close it:
 *
 * - Bound (PKCE style): /start receives `codeChallenge`, the base64url SHA-256
 *   of a random `codeVerifier` the app keeps. The callback does not connect
 *   anything; it parks the provider answer and returns
 *   `<returnTo>?status=confirm&connection=<one-time id>`. The app then calls
 *   POST /api/v1/auth/connect/finish with its key, that id and the verifier.
 *   The id only reaches the device that finished the consent screen, the
 *   verifier only the app that started; both are needed.
 * - Unbound (apps up to 1.2.6, which send no challenge): AUTOPOST_UNBOUND_CONNECT
 *   decides. `confirm` (default) shows a page in the sign-in browser naming
 *   the account the channel will join; only a tap there, carrying a
 *   SameSite=Strict cookie set for that browser, connects. `off` refuses such
 *   starts with 426 app_update_required. `allow` is the old behaviour, kept
 *   only as an emergency switch.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { openToken, sealToken } from './social/security';

export const CodeChallenge = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'codeChallenge must be the base64url SHA-256 of codeVerifier');
export const CodeVerifier = z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/, 'codeVerifier must be 43-128 URL-safe characters');
export const ConnectionId = z.string().regex(/^[a-f0-9]{64}$/);

export type UnboundMode = 'confirm' | 'allow' | 'off';

export function unboundConnectMode(): UnboundMode {
  const value = (process.env.AUTOPOST_UNBOUND_CONNECT ?? '').trim().toLowerCase();
  return value === 'allow' || value === 'off' ? value : 'confirm';
}

/** Answer for a start without codeChallenge while unbound starts are switched off. */
export function updateRequired() {
  return NextResponse.json(
    { error: { code: 'app_update_required', message: 'Update the app to connect channels' } },
    { status: 426, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function verifierMatches(verifier: string, challenge: string): boolean {
  if (!CodeVerifier.safeParse(verifier).success || !CodeChallenge.safeParse(challenge).success) return false;
  const actual = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
  const expected = Buffer.from(challenge);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const PREFIX = 'autopost-connect-parked:';
export const PARKED_MINUTES = 10;
const digest = (id: string) => createHash('sha256').update(id).digest('hex');

const Parked = z.object({
  /** Which flow resumes the connection. */
  flow: z.enum(['social', 'youtube']),
  platform: z.string().min(1),
  userId: z.string().min(1),
  apiKeyId: z.string().min(1),
  returnTo: z.string().min(1),
  challenge: CodeChallenge.optional(),
  code: z.string().min(1),
  iss: z.string().nullable(),
  /** Other callback values the code exchange repeats (VK ID: device_id and state). */
  extra: z.record(z.string(), z.string().max(512)).optional(),
  /** Flow state, validated again by the flow that resumes it. */
  state: z.unknown(),
});
export type ParkedConnection = z.infer<typeof Parked>;

/** Keeps the provider answer server side until the initiator claims it. Returns the one-time id. */
export async function parkConnection(entry: ParkedConnection): Promise<string> {
  const data = Parked.parse(entry);
  const id = randomBytes(32).toString('hex');
  const token = digest(id);
  await db.verificationToken.create({ data: {
    token, expires: new Date(Date.now() + PARKED_MINUTES * 60_000),
    identifier: PREFIX + sealToken(JSON.stringify(data), `connect-parked:${token}`),
  } });
  return id;
}

/** Reads a parked connection without spending it. */
export async function readParked(id: string): Promise<(ParkedConnection & { token: string; identifier: string }) | null> {
  if (!ConnectionId.safeParse(id).success) return null;
  const token = digest(id);
  const row = await db.verificationToken.findUnique({ where: { token } });
  if (!row?.identifier.startsWith(PREFIX) || row.expires.getTime() <= Date.now()) return null;
  try {
    const data = Parked.parse(JSON.parse(openToken(row.identifier.slice(PREFIX.length), `connect-parked:${token}`)));
    return { ...data, token, identifier: row.identifier };
  } catch { return null; }
}

/** Spends a parked connection; false when it was already used or expired. */
export async function spendParked(read: { token: string; identifier: string }): Promise<boolean> {
  const used = await db.verificationToken.deleteMany({ where: { token: read.token, identifier: read.identifier, expires: { gt: new Date() } } });
  return used.count === 1;
}

export function withParams(url: string, params: Record<string, string>) {
  const target = new URL(url);
  for (const [name, value] of Object.entries(params)) target.searchParams.set(name, value);
  return target;
}

export function redirectTo(url: string, params: Record<string, string>) {
  const response = NextResponse.redirect(withParams(url, params), 302);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

/** Bound flow: the app receives the one-time id and finishes with its verifier. */
export function bound(returnTo: string, id: string) {
  return redirectTo(returnTo, { status: 'confirm', connection: id });
}

/* ───────────── confirmation page for apps without the binding ───────────── */

export const CONFIRM_COOKIE = '__Host-autopost-connect';
export const CONFIRM_PATH = '/api/v1/auth/connect/confirm';

const NETWORK_NAMES: Record<string, string> = {
  youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', threads: 'Threads',
  linkedin: 'LinkedIn', pinterest: 'Pinterest', bluesky: 'Bluesky', tumblr: 'Tumblr', blogger: 'Blogger', smugmug: 'SmugMug',
};

const escape = (text: string) => text.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

/** a•••@example.com: enough for the owner to recognise, little for anybody else. */
export function maskEmail(email: string | null | undefined): string | null {
  const at = email?.lastIndexOf('@') ?? -1;
  if (!email || at < 1) return null;
  return `${email[0]}•••${email.slice(at)}`;
}

async function accountLabel(userId: string): Promise<string | null> {
  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
    return maskEmail(user?.email);
  } catch { return null; }
}

function language(req: Request): 'ru' | 'en' {
  const header = req.headers.get('accept-language') ?? '';
  const first = header.split(',')[0]?.trim().toLowerCase() ?? '';
  return /^(ru|uk|be|kk)\b/.test(first) ? 'ru' : 'en';
}

const TEXT = {
  ru: {
    title: (network: string) => `Подключить ${network} к Auto Post Scheduler?`,
    account: (label: string) => `Канал появится в аккаунте ${label}.`,
    noAccount: 'Канал появится в аккаунте, где началось подключение.',
    warning: 'Продолжайте, только если вы сами начали подключение в приложении на своём телефоне. Если ссылку прислал кто-то другой, нажмите «Отмена»: иначе он сможет публиковать в ваш канал.',
    connect: 'Подключить', cancel: 'Отмена',
  },
  en: {
    title: (network: string) => `Connect ${network} to Auto Post Scheduler?`,
    account: (label: string) => `The channel will be added to the account ${label}.`,
    noAccount: 'The channel will be added to the account that started connecting.',
    warning: 'Continue only if you started connecting in the app on your own phone. If somebody else sent you this link, tap Cancel, or they will be able to post to your channel.',
    connect: 'Connect', cancel: 'Cancel',
  },
} as const;

/** Page shown in the sign-in browser instead of connecting straight away. */
export async function confirmPage(req: Request, parked: Pick<ParkedConnection, 'platform' | 'userId'>, id: string) {
  const t = TEXT[language(req)];
  const network = NETWORK_NAMES[parked.platform] ?? parked.platform;
  const label = await accountLabel(parked.userId);
  const link = (decision: 'connect' | 'cancel') => `${CONFIRM_PATH}?connection=${id}&amp;decision=${decision}`;
  const html = `<!doctype html><html lang="${language(req)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>${escape(t.title(network))}</title>
<style>
body{margin:0;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#fff;color:#111;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{max-width:420px;padding:24px}
h1{font-size:22px;line-height:1.25;margin:0 0 12px}
p{margin:0 0 12px;color:#333}
.warn{color:#555;font-size:14px}
.actions{display:flex;flex-direction:column;gap:10px;margin-top:20px}
a{display:block;text-align:center;padding:13px 16px;border-radius:12px;text-decoration:none;font-weight:600}
.go{background:#111;color:#fff}.stop{background:#f1f1f1;color:#111}
</style></head><body><main>
<h1>${escape(t.title(network))}</h1>
<p>${escape(label ? t.account(label) : t.noAccount)}</p>
<p class="warn">${escape(t.warning)}</p>
<div class="actions"><a class="go" rel="noreferrer" href="${link('connect')}">${escape(t.connect)}</a>
<a class="stop" rel="noreferrer" href="${link('cancel')}">${escape(t.cancel)}</a></div>
</main></body></html>`;
  const response = new NextResponse(html, { status: 200, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
  } });
  response.headers.append('Set-Cookie', `${CONFIRM_COOKIE}=${id}; Max-Age=${PARKED_MINUTES * 60}; Path=/; Secure; HttpOnly; SameSite=Strict`);
  return response;
}

export function clearConfirmCookie(response: NextResponse) {
  response.headers.append('Set-Cookie', `${CONFIRM_COOKIE}=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict`);
  return response;
}

/** The tap must come from the confirmation page in the same browser. */
export function confirmedHere(req: Request, id: string): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const cookie = (req.headers.get('cookie') ?? '').split(';').map(part => part.trim())
    .find(part => part.startsWith(CONFIRM_COOKIE + '='))?.slice(CONFIRM_COOKIE.length + 1) ?? '';
  const a = Buffer.from(cookie);
  const b = Buffer.from(id);
  return a.length === b.length && timingSafeEqual(a, b);
}
