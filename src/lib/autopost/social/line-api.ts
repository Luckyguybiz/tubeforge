/**
 * LINE Messaging API for a LINE Official Account: https://developers.line.biz/en/reference/messaging-api/
 * The owner issues a long-lived channel access token in the LINE Developers Console (Messaging API tab); there is no
 * OAuth app and no review. Posts are broadcasts to every friend of the account, and each friend reached counts
 * against the account's monthly message quota (https://developers.line.biz/en/docs/messaging-api/pricing/).
 * Every request goes to api.line.me; the token is never logged.
 */
import { z } from 'zod';

export const LINE_API = 'https://api.line.me/v2/bot/';
const TOKEN = /^[A-Za-z0-9+/=._-]{20,1000}$/;

/** A channel access token as pasted (an opaque string); null for anything else. */
export function parseLineToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const token = raw.trim();
  return TOKEN.test(token) ? token : null;
}

/**
 * A definite answer from LINE. 429 is split by its documented message: "You have reached your monthly limit." is
 * the quota, anything else the rate limit. The message holds only the step and the status.
 */
export class LineApiError extends Error {
  constructor(readonly step: string, readonly status: number, readonly reason: 'monthly_limit' | 'rate_limit' | null = null) {
    super(`LINE ${step} returned HTTP ${status}${reason ? ` (${reason})` : ''}`);
    this.name = 'LineApiError';
  }
}

async function lineError(response: Response, step: string) {
  const body = await response.json().catch(() => null) as { message?: unknown } | null;
  const message = typeof body?.message === 'string' ? body.message : '';
  const reason = response.status !== 429 ? null : /monthly limit/i.test(message) ? 'monthly_limit' : 'rate_limit';
  return new LineApiError(step, response.status, reason);
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const Bot = z.object({
  userId: z.string().regex(/^U[0-9a-f]{32}$/), basicId: z.string().max(40).optional(), displayName: z.string().max(200).optional(),
  pictureUrl: z.string().max(1000).optional(),
}).passthrough();
export interface LineBot { userId: string; basicId: string | null; displayName: string; pictureUrl: string | null }

/** GET /v2/bot/info: the Official Account behind the token. */
export async function readLineBot(token: string, fetcher: typeof fetch = fetch): Promise<LineBot> {
  const response = await fetcher(LINE_API + 'info', { headers: auth(token), redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw await lineError(response, 'GET /info');
  const bot = Bot.parse(await response.json());
  return {
    userId: bot.userId, basicId: bot.basicId && /^@[A-Za-z0-9._-]{1,30}$/.test(bot.basicId) ? bot.basicId : null,
    displayName: bot.displayName?.trim().slice(0, 80) || 'LINE',
    pictureUrl: bot.pictureUrl && /^https:\/\/[^\s"'<>]+$/.test(bot.pictureUrl) ? bot.pictureUrl : null,
  };
}

export type LineMessage =
  | { type: 'video'; originalContentUrl: string; previewImageUrl: string }
  | { type: 'text'; text: string };

/**
 * POST /v2/bot/message/broadcast with X-Line-Retry-Key. LINE keeps the key for 24 hours: a repeat with the same key
 * is answered 409 "The retry key is already accepted" and sends nothing, so a lost answer can be asked again safely.
 * The answer carries no message id; the request id of the accepted broadcast is the receipt.
 */
export async function broadcastLine(token: string, messages: LineMessage[], retryKey: string, fetcher: typeof fetch = fetch) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(retryKey)) throw new Error('Invalid LINE retry key');
  if (!messages.length || messages.length > 5) throw new Error('A broadcast holds one to five messages');
  const response = await fetcher(LINE_API + 'message/broadcast', {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30_000),
    headers: { ...auth(token), 'Content-Type': 'application/json', 'X-Line-Retry-Key': retryKey },
    body: JSON.stringify({ messages, notificationDisabled: false }),
  });
  const id = (name: string) => /^[A-Za-z0-9-]{1,100}$/.exec(response.headers.get(name) ?? '')?.[0] ?? null;
  if (response.status === 409) {
    const accepted = id('x-line-accepted-request-id');
    if (accepted) return { requestId: accepted, repeated: true };
  }
  if (!response.ok) throw await lineError(response, 'POST /message/broadcast');
  return { requestId: id('x-line-request-id'), repeated: false };
}
