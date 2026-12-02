/**
 * Viber Channels Post API: https://developers.viber.com/docs/tools/channels-post-api/
 * A channel super admin copies the channel token from the channel info screen (Developer Tools); there is no OAuth app
 * and no review. Every request is a JSON POST to chatapi.viber.com with the token in the body (auth_token), as the
 * channel examples show; the bot API header X-Viber-Auth-Token is sent as well. Viber answers HTTP 200 with a numeric
 * status: 0 is ok, anything else is a refusal (2 invalid token, 10 webhook not set, 12 too many requests...).
 * Posting needs a webhook set for the channel, and the sender must be a super admin member id (get_account_info).
 */
import { z } from 'zod';

export const VIBER_API = 'https://chatapi.viber.com/pa/';
const TOKEN = /^[A-Za-z0-9-]{20,100}$/;
const MEMBER_ID = /^[A-Za-z0-9+/=_-]{4,64}$/;

/** A Viber channel token as copied from Developer Tools; null for anything else. */
export function parseViberToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const token = raw.trim();
  return TOKEN.test(token) ? token : null;
}

/** A definite answer from Viber. The message holds only the step and the status, never the token. */
export class ViberApiError extends Error {
  constructor(readonly step: string, readonly status: number | null, readonly httpStatus: number) {
    super(`Viber ${step} returned ${status === null ? `HTTP ${httpStatus}` : `status ${status}`}`);
    this.name = 'ViberApiError';
  }
}

/** One call. A thrown non-ViberApiError means no answer arrived (network, timeout, unreadable body). */
async function call(step: string, token: string, body: Record<string, unknown>, fetcher: typeof fetch) {
  const response = await fetcher(VIBER_API + step, {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30_000),
    headers: { 'Content-Type': 'application/json', 'X-Viber-Auth-Token': token },
    body: JSON.stringify({ auth_token: token, ...body }),
  });
  if (!response.ok) throw new ViberApiError(step, null, response.status);
  const text = await response.text();
  const json = JSON.parse(text) as Record<string, unknown> | null;
  if (!json || typeof json !== 'object') throw new Error('Unreadable Viber answer');
  const status = typeof json.status === 'number' && Number.isInteger(json.status) ? json.status : null;
  if (status === null) throw new Error('Unreadable Viber answer');
  if (status !== 0) throw new ViberApiError(step, status, response.status);
  return { json, text };
}

const Member = z.object({ id: z.string(), role: z.string().optional() }).passthrough();
const Account = z.object({
  Id: z.string().optional(), id: z.string().optional(), name: z.string().optional(), chat_hostname: z.string().optional(),
  icon: z.string().optional(), webhook: z.string().optional(), members: z.array(Member).optional(),
}).passthrough();

export interface ViberAccount {
  /** pa:<digits> */
  accountId: string;
  name: string;
  icon: string | null;
  /** The webhook already set for the channel, if Viber reports it. */
  webhook: string | null;
  /** Member ids with the "superadmin" role: the only allowed senders. */
  superadmins: string[];
}

export async function getViberAccount(token: string, fetcher: typeof fetch = fetch): Promise<ViberAccount> {
  const { json } = await call('get_account_info', token, {}, fetcher);
  const info = Account.parse(json);
  // The channel example spells the id "Id"; the bot API spells it "id".
  const accountId = (info.Id ?? info.id ?? '').trim();
  if (!/^pa:\d{1,40}$/.test(accountId)) throw new Error('Unreadable Viber answer');
  const name = (info.name ?? info.chat_hostname ?? '').trim().slice(0, 80) || 'Viber';
  const icon = info.icon && /^https:\/\/[^\s"'<>]{1,500}$/.test(info.icon) ? info.icon : null;
  const superadmins = (info.members ?? []).filter(m => m.role === 'superadmin' && MEMBER_ID.test(m.id)).map(m => m.id);
  return { accountId, name, icon, webhook: info.webhook?.trim() || null, superadmins };
}

/** Viber calls the URL at once and needs HTTP 200 from it; status 1 (invalidUrl) otherwise. */
export async function setViberWebhook(token: string, url: string, fetcher: typeof fetch = fetch): Promise<void> {
  await call('set_webhook', token, { url }, fetcher);
}

/** Where the channels we connect point their webhook; the route only answers 200. */
export function viberWebhookUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co').replace(/\/$/, '') + '/api/v1/mobile/viber/webhook';
}

export type ViberMessage =
  | { type: 'video'; media: string; size: number; duration?: number; thumbnail?: string }
  | { type: 'text'; text: string };

/**
 * Posts one message to the channel as `from` (a super admin). Returns the message token when Viber sends one; it is a
 * 64-bit number, so it is read from the raw text rather than through JSON numbers.
 */
export async function postToViber(token: string, from: string, message: ViberMessage, fetcher: typeof fetch = fetch) {
  if (!MEMBER_ID.test(from)) throw new Error('Invalid Viber sender');
  const { text } = await call('post', token, { from, ...message }, fetcher);
  return { messageToken: /"message_token"\s*:\s*"?(\d{1,25})/.exec(text)?.[1] ?? null };
}
