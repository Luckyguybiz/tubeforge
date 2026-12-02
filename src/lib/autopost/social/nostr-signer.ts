/**
 * Remote signing (NIP-46, https://github.com/nostr-protocol/nips/blob/master/46.md). The person's key stays in their
 * signer app (Amber on Android, nsec.app in a browser, a bunker); we hold only a disposable client key pair.
 *
 * - Requests and answers are kind 24133 events between the client key and the signer key, NIP-44 encrypted and
 *   p-tagged to each other, sent through the signer's relays.
 * - bunker://<signer key>?relay=...&secret=... starts from the signer: we send `connect` with the secret.
 * - nostrconnect://<client key>?relay=...&secret=...&perms=... starts from us: the signer answers `connect` with the
 *   secret, which must match (connection spoofing).
 * - After connecting, `get_public_key` names the person's key, which may differ from the signer key.
 * - An answer `auth_url` asks the person to approve in a web page; the real answer follows with the same request id.
 */
import { randomBytes } from 'node:crypto';
import { conversationKey, isPublicKey, nip44Decrypt, nip44Encrypt, publicKeyOf, signEvent, verifyEvent, type EventTemplate,
  type NostrEvent } from './nostr-crypto';
import { relayList, type RelayPool } from './nostr-relay';

export const NOSTR_APP = { name: 'Auto Post Scheduler', url: 'https://tubeforge.co/autopost' };
/** What we ask the signer to allow: notes (kind 1) and Blossom upload authorizations (kind 24242). */
export const NOSTR_PERMS = 'sign_event:1,sign_event:24242';

export class SignerError extends Error {
  constructor(readonly reason: 'unreachable' | 'timeout' | 'rejected' | 'invalid', message: string) {
    super(message);
    this.name = 'SignerError';
  }
}

export interface SignerLink {
  /** Our client secret key (hex). Sealed when stored; never logged. */
  clientSecret: string;
  signerPubkey: string;
  relays: string[];
}

const SECRET = /^[\x21-\x7e]{1,200}$/;

/** bunker://<signer key>?relay=wss://...&secret=...; null for anything else. */
export function parseBunkerUrl(raw: unknown): { signerPubkey: string; relays: string[]; secret: string | null } | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  const text = raw.trim();
  const match = /^bunker:\/\/([0-9a-fA-F]{64})(?:\?(.*))?$/.exec(text);
  if (!match) return null;
  const signerPubkey = match[1].toLowerCase();
  if (!isPublicKey(signerPubkey)) return null;
  const params = new URLSearchParams(match[2] ?? '');
  const relays = relayList(params.getAll('relay'));
  const secret = params.get('secret');
  if (!relays.length || (secret !== null && !SECRET.test(secret))) return null;
  return { signerPubkey, relays, secret: secret || null };
}

/** The link a signer app opens or scans to connect to us. */
export function nostrConnectUri(clientPubkey: string, relays: string[], secret: string): string {
  const params = new URLSearchParams();
  for (const relay of relays) params.append('relay', relay);
  params.set('secret', secret);
  params.set('perms', NOSTR_PERMS);
  params.set('name', NOSTR_APP.name);
  params.set('url', NOSTR_APP.url);
  return `nostrconnect://${clientPubkey}?${params.toString()}`;
}

/** Signer error texts are free text: kept short and without links or long tokens before they reach a log. */
function safeText(raw: unknown): string {
  return String(raw ?? '').replace(/https?:\/\/\S+/g, '[url]').replace(/[A-Za-z0-9_\-.+/=]{40,}/g, '[redacted]').slice(0, 120);
}

/** An https approval page from an auth_url answer; anything else is ignored. */
function approvalUrl(raw: unknown): string | null {
  const url = typeof raw === 'string' && raw.length <= 2000 ? URL.parse(raw) : null;
  return url && url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
}

interface Waiting { resolve(result: string): void; reject(error: Error): void; onApproval?: (url: string) => void }

/** A live NIP-46 session over a relay pool. */
export class RemoteSigner {
  private readonly clientPubkey: string;
  private readonly key: Buffer;
  private readonly waiting = new Map<string, Waiting>();
  private stop: (() => void) | null = null;
  private readonly subscription = 's' + randomBytes(6).toString('hex');

  constructor(private readonly pool: RelayPool, private readonly link: SignerLink) {
    this.clientPubkey = publicKeyOf(link.clientSecret);
    this.key = conversationKey(link.clientSecret, link.signerPubkey);
  }

  /** Connects to the signer's relays and listens for answers. */
  async open(): Promise<void> {
    if (this.stop) return;
    const connected = await this.pool.connect(this.link.relays);
    if (!connected.some(url => this.link.relays.includes(url))) throw new SignerError('unreachable', 'No signer relay answered');
    this.stop = this.pool.listen((_relay, message) => {
      if (message[0] !== 'EVENT' || message[1] !== this.subscription) return;
      this.receive(message[2]);
    });
    this.pool.send(['REQ', this.subscription, { kinds: [24133], '#p': [this.clientPubkey], since: Math.floor(Date.now() / 1000) - 10 }],
      this.link.relays);
  }

  private receive(raw: unknown) {
    const event = raw as NostrEvent;
    if (!verifyEvent(event) || event.kind !== 24133 || event.pubkey !== this.link.signerPubkey) return;
    let answer: { id?: unknown; result?: unknown; error?: unknown };
    try { answer = JSON.parse(nip44Decrypt(event.content, this.key)); } catch { return; }
    if (typeof answer?.id !== 'string') return;
    const waiting = this.waiting.get(answer.id);
    if (!waiting) return;
    if (answer.result === 'auth_url') {
      const url = approvalUrl(answer.error);
      if (url) waiting.onApproval?.(url);
      return;
    }
    this.waiting.delete(answer.id);
    if (typeof answer.error === 'string' && answer.error) waiting.reject(new SignerError('rejected', 'Signer refused: ' + safeText(answer.error)));
    else if (typeof answer.result === 'string') waiting.resolve(answer.result);
    else waiting.reject(new SignerError('invalid', 'Signer answered without a result'));
  }

  /** One request; resolves with the result string or rejects with SignerError. */
  async request(method: string, params: string[], ms: number, onApproval?: (url: string) => void): Promise<string> {
    await this.open();
    const id = randomBytes(12).toString('hex');
    const content = nip44Encrypt(JSON.stringify({ id, method, params }), this.key);
    const event = signEvent({ kind: 24133, tags: [['p', this.link.signerPubkey]], content, created_at: Math.floor(Date.now() / 1000) },
      this.link.clientSecret);
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new SignerError('timeout', `Signer did not answer ${method}`));
      }, ms);
      timer.unref?.();
      this.waiting.set(id, {
        resolve: result => { clearTimeout(timer); resolve(result); },
        reject: error => { clearTimeout(timer); reject(error); },
        onApproval,
      });
      this.pool.send(['EVENT', event], this.link.relays.filter(url => this.pool.connected.includes(url)));
    });
  }

  /**
   * Asks the signer to sign the template and checks the answer: a valid signature by the person's key over exactly
   * what we asked (the signer may only move created_at by a few minutes).
   */
  async signEvent(template: EventTemplate, userPubkey: string, ms: number, onApproval?: (url: string) => void): Promise<NostrEvent> {
    const result = await this.request('sign_event', [JSON.stringify(template)], ms, onApproval);
    let event: unknown;
    try { event = JSON.parse(result); } catch { throw new SignerError('invalid', 'Signer returned no event'); }
    if (!verifyEvent(event) || event.pubkey !== userPubkey || event.kind !== template.kind || event.content !== template.content
      || JSON.stringify(event.tags) !== JSON.stringify(template.tags) || Math.abs(event.created_at - template.created_at) > 600) {
      throw new SignerError('invalid', 'Signer returned a different event');
    }
    return event;
  }

  close() {
    this.stop?.();
    this.stop = null;
    for (const waiting of this.waiting.values()) waiting.reject(new SignerError('timeout', 'Signer session closed'));
    this.waiting.clear();
  }
}

/**
 * nostrconnect: waits on our relays for the signer's `connect` answer carrying our secret, and returns the signer key
 * (the author of that answer).
 */
export function awaitSignerConnect(pool: RelayPool, clientSecret: string, secret: string, ms: number): Promise<string> {
  const clientPubkey = publicKeyOf(clientSecret);
  const subscription = 'c' + randomBytes(6).toString('hex');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop(); reject(new SignerError('timeout', 'No signer connected')); }, ms);
    timer.unref?.();
    const stop = pool.listen((_relay, message) => {
      if (message[0] !== 'EVENT' || message[1] !== subscription) return;
      const event = message[2] as NostrEvent;
      if (!verifyEvent(event) || event.kind !== 24133 || !isPublicKey(event.pubkey)) return;
      let answer: { result?: unknown };
      try { answer = JSON.parse(nip44Decrypt(event.content, conversationKey(clientSecret, event.pubkey))); } catch { return; }
      // Only our secret proves that this signer is the one the person connected.
      if (answer?.result !== secret) return;
      clearTimeout(timer);
      stop();
      pool.send(['CLOSE', subscription]);
      resolve(event.pubkey);
    });
    pool.send(['REQ', subscription, { kinds: [24133], '#p': [clientPubkey], since: Math.floor(Date.now() / 1000) - 10 }]);
  });
}
