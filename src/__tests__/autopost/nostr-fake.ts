/**
 * An in-memory Nostr network for tests: relays that store subscriptions and answer OK, and a remote signer (NIP-46)
 * holding the person's key. Every message goes through the real event signing and NIP-44 encryption.
 */
import { randomBytes } from 'node:crypto';
import { conversationKey, newSecretKey, nip44Decrypt, nip44Encrypt, publicKeyOf, signEvent, type EventTemplate,
  type NostrEvent } from '@/lib/autopost/social/nostr-crypto';
import type { RelayOpener } from '@/lib/autopost/social/nostr-relay';

export interface FakeOptions {
  /** Relays that refuse the connection. */
  down?: readonly string[];
  /** The signer does not answer these methods. */
  silent?: readonly string[];
  /** The signer refuses these methods with an error text. */
  refuse?: Record<string, string>;
  /** The signer first asks for a web approval of these methods. */
  approval?: readonly string[];
  /** Relay answer to a published event: true stores it, a string refuses it with that reason. */
  accept?: true | string;
  /** Events relays return for profile queries. */
  profile?: (user: { secret: string; pubkey: string }) => NostrEvent[];
}

export function fakeNostr(options: FakeOptions = {}) {
  const userSecret = newSecretKey();
  const signerSecret = newSecretKey();
  const user = { secret: userSecret, pubkey: publicKeyOf(userSecret) };
  const signer = { secret: signerSecret, pubkey: publicKeyOf(signerSecret) };
  const subs: { relay: string; id: string; p: string; deliver: (message: unknown[]) => void }[] = [];
  const requests: { id: string; method: string; params: string[]; client: string }[] = [];
  const published: { relay: string; event: NostrEvent }[] = [];
  const opened: string[] = [];
  const held = new Map<string, () => void>();
  let options_ = options;

  const reply = (client: string, content: object) => {
    const event = signEvent({ kind: 24133, tags: [['p', client]], content: nip44Encrypt(JSON.stringify(content), conversationKey(signer.secret, client)),
      created_at: Math.floor(Date.now() / 1000) }, signer.secret);
    for (const sub of subs) if (sub.p === client) sub.deliver(['EVENT', sub.id, event]);
  };

  const answer = (request: { id: string; method: string; params: string[] }, client: string) => {
    if (options_.refuse?.[request.method]) return reply(client, { id: request.id, result: '', error: options_.refuse[request.method] });
    if (request.method === 'connect') return reply(client, { id: request.id, result: 'ack' });
    if (request.method === 'get_public_key') return reply(client, { id: request.id, result: user.pubkey });
    if (request.method === 'switch_relays') return reply(client, { id: request.id, result: 'null' });
    if (request.method === 'sign_event') {
      const template = JSON.parse(request.params[0]) as EventTemplate;
      return reply(client, { id: request.id, result: JSON.stringify(signEvent(template, user.secret)) });
    }
    return reply(client, { id: request.id, result: '', error: 'unknown method' });
  };

  const handle = (event: NostrEvent) => {
    if (event.tags[0]?.[1] !== signer.pubkey) return;
    const request = JSON.parse(nip44Decrypt(event.content, conversationKey(signer.secret, event.pubkey))) as { id: string; method: string; params: string[] };
    // The same request may arrive through several relays: it is answered once.
    if (requests.some(r => r.id === request.id)) return;
    requests.push({ ...request, client: event.pubkey });
    if (options_.silent?.includes(request.method)) return;
    if (options_.approval?.includes(request.method)) {
      reply(event.pubkey, { id: request.id, result: 'auth_url', error: 'https://signer.example/approve?req=' + request.id });
      held.set(request.method, () => answer(request, event.pubkey));
      return;
    }
    answer(request, event.pubkey);
  };

  const opener: RelayOpener = async (url, handlers) => {
    if (options_.down?.includes(url)) throw new Error('connect ECONNREFUSED');
    opened.push(url);
    const deliver = (message: unknown[]) => queueMicrotask(() => handlers.message(JSON.stringify(message)));
    return {
      send(text) {
        const message = JSON.parse(text) as unknown[];
        if (message[0] === 'REQ') {
          const filter = message[2] as { kinds?: number[]; '#p'?: string[]; authors?: string[] };
          if (filter.kinds?.includes(24133)) subs.push({ relay: url, id: message[1] as string, p: filter['#p']![0], deliver });
          else {
            for (const event of options_.profile?.(user) ?? []) deliver(['EVENT', message[1], event]);
            deliver(['EOSE', message[1]]);
          }
        } else if (message[0] === 'EVENT') {
          const event = message[1] as NostrEvent;
          if (event.kind === 24133) handle(event);
          else {
            published.push({ relay: url, event });
            const accept = options_.accept ?? true;
            deliver(['OK', event.id, accept === true, accept === true ? '' : accept]);
          }
        }
      },
      close() { /* nothing to free */ },
    };
  };

  return {
    user, signer, subs, requests, published, opened, opener,
    set options(next: FakeOptions) { options_ = next; },
    /** The person approved in the web page: the held answer follows. */
    approve(method: string) { held.get(method)?.(); },
    /** A signer app opened our nostrconnect:// link: it answers connect with our secret. */
    scan(uri: string) {
      const url = new URL(uri.replace(/^nostrconnect:/, 'https:'));
      reply(url.hostname, { id: randomBytes(8).toString('hex'), result: url.searchParams.get('secret') });
    },
  };
}
