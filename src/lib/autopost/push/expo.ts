/**
 * Expo Push Service client (https://docs.expo.dev/push-notifications/sending-notifications/, checked 2 Dec 2026).
 * Send: at most 100 messages per request, tickets come back in the same order.
 * Receipts: at most 1000 ids per request, ready about 15 minutes after sending, kept by Expo for 24 hours.
 * EXPO_ACCESS_TOKEN is sent only when set: it becomes required once "enhanced push security" is on in Expo.
 */
export const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
export const SEND_CHUNK = 100;
export const RECEIPT_CHUNK = 1000;
const TIMEOUT_MS = 15_000;

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default';
  /** Android channel. It must exist on the phone, otherwise Android does not show the notification. */
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
  /** Seconds the push service keeps trying to reach a phone that is offline. */
  ttl?: number;
}

export type ExpoTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

export type ExpoReceipt = { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };

/** The whole request failed (network, 4xx, or 429/5xx after retries): the messages were most likely not accepted. */
export const REQUEST_FAILED = 'RequestFailed';

export interface ExpoDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
}

export const defaultExpoDeps: ExpoDeps = {
  fetch: (...args) => fetch(...args),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** Expo tokens look like ExponentPushToken[...] (older apps: ExpoPushToken[...]). */
export function isExpoPushToken(value: unknown): value is string {
  return typeof value === 'string' && /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/.test(value);
}

class ExpoHttpError extends Error {
  constructor(readonly status: number) {
    super(`Expo push HTTP ${status}`);
  }
}

/**
 * One POST with up to three tries on 429 and 5xx (Expo asks for exponential backoff).
 * A network error is retried only when `retryNetwork` is set: a send whose answer was lost may already have gone out.
 */
async function post(url: string, body: unknown, deps: ExpoDeps, retryNetwork: boolean): Promise<unknown> {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'accept-encoding': 'gzip, deflate',
    'content-type': 'application/json',
  };
  const token = process.env.EXPO_ACCESS_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;
  let last: Error = new Error('Expo push not sent');
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await deps.sleep(1000 * 2 ** attempt);
    let res: Response;
    try {
      res = await deps.fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      last = new Error('Expo push network error');
      if (retryNetwork) continue;
      throw last;
    }
    if (res.status === 429 || res.status >= 500) {
      last = new ExpoHttpError(res.status);
      continue;
    }
    if (!res.ok) throw new ExpoHttpError(res.status);
    return res.json();
  }
  throw last;
}

/** Sends the messages and returns one ticket per message, in order. A failed chunk yields REQUEST_FAILED tickets. */
export async function sendExpoMessages(messages: ExpoMessage[], deps: ExpoDeps = defaultExpoDeps): Promise<ExpoTicket[]> {
  const tickets: ExpoTicket[] = [];
  for (let i = 0; i < messages.length; i += SEND_CHUNK) {
    const chunk = messages.slice(i, i + SEND_CHUNK);
    let data: unknown[] = [];
    let failed = false;
    try {
      const json = (await post(EXPO_SEND_URL, chunk, deps, false)) as { data?: unknown };
      data = Array.isArray(json?.data) ? json.data : [];
    } catch {
      failed = true;
    }
    chunk.forEach((_, index) => {
      const ticket = data[index] as ExpoTicket | undefined;
      if (!failed && ticket && (ticket.status === 'ok' ? typeof ticket.id === 'string' : ticket.status === 'error')) tickets.push(ticket);
      else tickets.push({ status: 'error', details: { error: REQUEST_FAILED } });
    });
  }
  return tickets;
}

/** Receipts that are ready. Ids without a receipt yet are simply missing from the result. */
export async function getExpoReceipts(ids: string[], deps: ExpoDeps = defaultExpoDeps): Promise<Record<string, ExpoReceipt>> {
  const out: Record<string, ExpoReceipt> = {};
  for (let i = 0; i < ids.length; i += RECEIPT_CHUNK) {
    try {
      const json = (await post(EXPO_RECEIPTS_URL, { ids: ids.slice(i, i + RECEIPT_CHUNK) }, deps, true)) as { data?: unknown };
      const data = json?.data;
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const [id, receipt] of Object.entries(data as Record<string, ExpoReceipt>)) {
          if (receipt && (receipt.status === 'ok' || receipt.status === 'error')) out[id] = receipt;
        }
      }
    } catch {
      // This chunk is asked again on the next check.
    }
  }
  return out;
}
