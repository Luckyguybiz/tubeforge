/**
 * Nostr relays (NIP-01) over a small WebSocket client of our own, so the rules for hosts a person can name hold here
 * too (instance-net.ts): wss only, a public domain name on the default port, every connection checked at connect time
 * against private and reserved addresses (safeLookup), no redirects, a size limit per message and deadlines.
 *
 * RelayPool keeps one socket per relay for the length of one sign-in or one delivery step and closes them after.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { request } from 'node:https';
import type { Duplex } from 'node:stream';
import { safeLookup } from './atproto-net';
import { instanceHost } from './instance-net';
import type { NostrEvent } from './nostr-crypto';

/** Relay messages we accept; a NIP-46 answer or a profile is far smaller. */
const MAX_MESSAGE = 512 * 1024;
const CONNECT_MS = 10_000;
export const MAX_RELAYS = 8;

/** A relay address as wss://host[/path], lower case host; null for anything else (ws, ports, credentials, IPs). */
export function relayUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  const url = URL.parse(raw.trim());
  if (!url || url.protocol !== 'wss:' || url.username || url.password || url.port || url.search || url.hash) return null;
  if (instanceHost(url.hostname) !== url.hostname || !/^[A-Za-z0-9/_.~-]{0,200}$/.test(url.pathname)) return null;
  return `wss://${url.hostname}${url.pathname.replace(/\/+$/, '')}`;
}

/** Distinct valid relay addresses, in order, at most `max`. */
export function relayList(raws: unknown[], max = MAX_RELAYS): string[] {
  const out: string[] = [];
  for (const raw of raws) {
    const url = relayUrl(raw);
    if (url && !out.includes(url)) out.push(url);
    if (out.length >= max) break;
  }
  return out;
}

export interface RelaySocket { send(text: string): void; close(): void }
export interface RelayHandlers { message(text: string): void; closed(): void }
export type RelayOpener = (url: string, handlers: RelayHandlers) => Promise<RelaySocket>;

function frame(opcode: number, payload: Buffer): Buffer {
  const mask = randomBytes(4);
  const length = payload.length;
  const head = length < 126 ? Buffer.from([0x80 | opcode, 0x80 | length])
    : length < 65536 ? Buffer.from([0x80 | opcode, 0x80 | 126, length >> 8, length & 0xff])
      : Buffer.concat([Buffer.from([0x80 | opcode, 0x80 | 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(length)); return b; })()]);
  const body = Buffer.alloc(length);
  for (let i = 0; i < length; i++) body[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([head, mask, body]);
}

/** Reads frames from the socket: text messages go to `message`, pings are answered, anything too large closes it. */
function attach(socket: Duplex, handlers: RelayHandlers, initial: Buffer): RelaySocket {
  let buffer = initial;
  let parts: Buffer[] = [];
  let partSize = 0;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try { socket.end(frame(8, Buffer.alloc(0))); } catch { /* already gone */ }
    socket.destroy();
    handlers.closed();
  };
  const read = () => {
    while (buffer.length >= 2) {
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let length = buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        const big = buffer.readBigUInt64BE(2);
        if (big > BigInt(MAX_MESSAGE)) { close(); return; }
        length = Number(big);
        offset = 10;
      }
      if (length > MAX_MESSAGE) { close(); return; }
      const maskAt = offset;
      if (masked) offset += 4;
      if (buffer.length < offset + length) return;
      let payload = buffer.subarray(offset, offset + length);
      if (masked) payload = Buffer.from(payload.map((b, i) => b ^ buffer[maskAt + (i & 3)]));
      buffer = buffer.subarray(offset + length);
      if (opcode === 8) { close(); return; }
      if (opcode === 9) { socket.write(frame(10, Buffer.from(payload))); continue; }
      if (opcode === 10) continue;
      if (opcode === 1 || opcode === 2 || opcode === 0) {
        partSize += payload.length;
        if (partSize > MAX_MESSAGE) { close(); return; }
        parts.push(Buffer.from(payload));
        if (fin) {
          const text = Buffer.concat(parts).toString('utf8');
          parts = [];
          partSize = 0;
          try { handlers.message(text); } catch { /* a bad message never stops the reader */ }
        }
      }
    }
  };
  socket.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > MAX_MESSAGE * 2) { close(); return; }
    read();
  });
  socket.on('error', () => close());
  socket.on('close', () => close());
  if (initial.length) read();
  return {
    send(text) { if (!closed) socket.write(frame(1, Buffer.from(text, 'utf8'))); },
    close,
  };
}

/** Opens wss://... through node:https with the public-address lookup. */
export const openRelaySocket: RelayOpener = (url, handlers) => new Promise((resolve, reject) => {
  const safe = relayUrl(url);
  if (!safe) { reject(new Error('Unsafe relay address')); return; }
  const target = new URL(safe.replace(/^wss:/, 'https:'));
  const key = randomBytes(16).toString('base64');
  const req = request(target, {
    method: 'GET', lookup: safeLookup as never, timeout: CONNECT_MS,
    headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': key,
      'User-Agent': 'AutoPost/1.0 (+https://tubeforge.co/autopost)' },
  });
  const timer = setTimeout(() => req.destroy(new Error('Relay connect deadline passed')), CONNECT_MS);
  timer.unref?.();
  req.on('upgrade', (res: IncomingMessage, socket: Duplex, head: Buffer) => {
    clearTimeout(timer);
    const expected = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    if (res.headers['sec-websocket-accept'] !== expected) { socket.destroy(); reject(new Error('Relay answered a bad handshake')); return; }
    resolve(attach(socket, handlers, head));
  });
  req.on('response', res => { clearTimeout(timer); res.resume(); reject(new Error(`Relay refused the connection (HTTP ${res.statusCode})`)); });
  req.on('timeout', () => req.destroy(new Error('Relay connect timed out')));
  req.on('error', error => { clearTimeout(timer); reject(error); });
  req.end();
});

export interface PublishResult { accepted: string[]; rejected: { relay: string; reason: string }[] }
type Listener = (relay: string, message: unknown[]) => void;

/** Sockets to several relays at once; each relay that fails is simply left out. */
export class RelayPool {
  private sockets = new Map<string, RelaySocket>();
  private listeners = new Set<Listener>();
  constructor(private readonly open: RelayOpener = openRelaySocket) {}

  get connected(): string[] { return [...this.sockets.keys()]; }

  /** Connects to every relay not connected yet; resolves with the ones that answered. */
  async connect(urls: string[]): Promise<string[]> {
    await Promise.all(relayList(urls).filter(url => !this.sockets.has(url)).map(async url => {
      try {
        const socket = await this.open(url, {
          message: text => {
            let parsed: unknown;
            try { parsed = JSON.parse(text); } catch { return; }
            if (Array.isArray(parsed) && typeof parsed[0] === 'string') for (const listen of this.listeners) listen(url, parsed);
          },
          closed: () => { this.sockets.delete(url); },
        });
        this.sockets.set(url, socket);
      } catch { /* this relay stays out */ }
    }));
    return this.connected;
  }

  listen(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  send(message: unknown[], urls: string[] = this.connected) {
    const text = JSON.stringify(message);
    for (const url of urls) this.sockets.get(url)?.send(text);
  }

  /** Events matching the filters until every relay says EOSE or the time is up. */
  async query(filters: object[], ms: number): Promise<NostrEvent[]> {
    const id = 'q' + randomBytes(6).toString('hex');
    const relays = this.connected;
    const events: NostrEvent[] = [];
    const done = new Set<string>();
    await new Promise<void>(resolve => {
      const timer = setTimeout(finish, ms);
      timer.unref?.();
      const stop = this.listen((relay, message) => {
        if (message[1] !== id) return;
        if (message[0] === 'EVENT' && events.length < 200) events.push(message[2] as NostrEvent);
        if (message[0] === 'EOSE' || message[0] === 'CLOSED') { done.add(relay); if (done.size >= relays.length) finish(); }
      });
      function finish() { clearTimeout(timer); stop(); resolve(); }
      if (!relays.length) finish();
      this.send(['REQ', id, ...filters], relays);
    });
    this.send(['CLOSE', id], relays);
    return events;
  }

  /** Sends the event to the relays and waits for their OK answers (NIP-01) until the time is up. */
  async publish(event: NostrEvent, urls: string[], ms: number): Promise<PublishResult> {
    const relays = urls.filter(url => this.sockets.has(url));
    const result: PublishResult = { accepted: [], rejected: [] };
    await new Promise<void>(resolve => {
      const timer = setTimeout(finish, ms);
      timer.unref?.();
      const stop = this.listen((relay, message) => {
        if (message[0] !== 'OK' || message[1] !== event.id || !relays.includes(relay)) return;
        if (result.accepted.includes(relay) || result.rejected.some(r => r.relay === relay)) return;
        // "duplicate:" means the relay already has this very event: it counts as stored.
        const reason = typeof message[3] === 'string' ? message[3].slice(0, 120) : '';
        if (message[2] === true || /^duplicate:/.test(reason)) result.accepted.push(relay);
        else result.rejected.push({ relay, reason });
        if (result.accepted.length + result.rejected.length >= relays.length) finish();
      });
      function finish() { clearTimeout(timer); stop(); resolve(); }
      if (!relays.length) finish();
      this.send(['EVENT', event], relays);
    });
    return result;
  }

  close() {
    for (const socket of this.sockets.values()) socket.close();
    this.sockets.clear();
    this.listeners.clear();
  }
}
