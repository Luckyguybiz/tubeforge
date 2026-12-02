/**
 * Who the person is on Nostr and where their posts and files go, read from their own lists when they have them:
 * kind 0 (profile, NIP-01), kind 10002 (relays, NIP-65: posts go to the "write" relays) and kind 10063 (Blossom
 * servers, BUD-03: files go to the first one). Defaults fill whatever is missing; AUTOPOST_NOSTR_RELAYS,
 * AUTOPOST_NOSTR_CONNECT_RELAYS and AUTOPOST_NOSTR_BLOSSOM (comma separated) replace them.
 */
import { instanceHost } from './instance-net';
import { bech32Encode, verifyEvent, type NostrEvent } from './nostr-crypto';
import { MAX_RELAYS, relayList, RelayPool, type RelayOpener } from './nostr-relay';

const list = (name: string, fallback: string[]) => {
  const raw = process.env[name]?.split(',').map(s => s.trim()).filter(Boolean);
  return raw?.length ? raw : fallback;
};

/** Popular public relays every post also goes to, and where profiles are looked up. */
export const defaultRelays = () => relayList(list('AUTOPOST_NOSTR_RELAYS', ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net']));
/** Relays a signer app reaches us on for nostrconnect://. */
export const connectRelays = () => relayList(list('AUTOPOST_NOSTR_CONNECT_RELAYS', ['wss://relay.nsec.app', 'wss://relay.primal.net']), 3);
/** Relays that collect relay lists (NIP-65 "indexers"). */
const indexerRelays = () => relayList(['wss://purplepag.es', ...defaultRelays()]);
/** Blossom servers used when the person names none. */
export const defaultBlossom = () => blossomList(list('AUTOPOST_NOSTR_BLOSSOM', ['https://blossom.primal.net']));

/** Blossom server roots as https://host (public domain names, default port, no path). */
export function blossomList(raws: unknown[], max = 4): string[] {
  const out: string[] = [];
  for (const raw of raws) {
    const url = typeof raw === 'string' ? URL.parse(raw.trim()) : null;
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || !/^\/?$/.test(url.pathname)) continue;
    if (instanceHost(url.hostname) !== url.hostname) continue;
    const root = 'https://' + url.hostname;
    if (!out.includes(root)) out.push(root);
    if (out.length >= max) break;
  }
  return out;
}

export interface NostrIdentity {
  title: string;
  thumbnail: string | null;
  /** Where the person's posts go (write relays), at most MAX_RELAYS with the defaults. */
  writeRelays: string[];
  /** The person's Blossom servers, first is preferred; empty when they named none. */
  blossom: string[];
}

function newest(events: NostrEvent[], kind: number, pubkey: string): NostrEvent | null {
  return events.filter(e => e.kind === kind && e.pubkey === pubkey && verifyEvent(e)).sort((a, b) => b.created_at - a.created_at)[0] ?? null;
}

/** The short npub people recognize: npub1abcd…wxyz. */
export function shortNpub(pubkey: string): string {
  const npub = bech32Encode('npub', pubkey);
  return npub.slice(0, 10) + '…' + npub.slice(-4);
}

/** Reads the person's lists; a missing or slow relay only means defaults. */
export async function readNostrIdentity(pubkey: string, hints: string[], opener?: RelayOpener, ms = 6000): Promise<NostrIdentity> {
  const pool = new RelayPool(opener);
  let events: NostrEvent[] = [];
  try {
    await pool.connect(relayList([...hints, ...indexerRelays()]));
    events = await pool.query([{ kinds: [0, 10002, 10063], authors: [pubkey], limit: 10 }], ms);
  } finally { pool.close(); }

  let title = shortNpub(pubkey);
  let thumbnail: string | null = null;
  const profile = newest(events, 0, pubkey);
  if (profile) {
    try {
      const meta = JSON.parse(profile.content) as { name?: unknown; display_name?: unknown; picture?: unknown };
      const name = [meta.display_name, meta.name].find(v => typeof v === 'string' && v.trim()) as string | undefined;
      if (name) title = name.replace(/\s+/g, ' ').trim().slice(0, 80);
      const picture = typeof meta.picture === 'string' && meta.picture.length <= 2000 ? URL.parse(meta.picture) : null;
      if (picture && picture.protocol === 'https:' && !picture.username && !picture.port) thumbnail = picture.toString();
    } catch { /* a profile that is not JSON keeps the npub */ }
  }
  const relays = newest(events, 10002, pubkey);
  const write = (relays?.tags ?? []).filter(t => t[0] === 'r' && (t.length < 3 || t[2] === 'write' || t[2] === '')).map(t => t[1]);
  const servers = newest(events, 10063, pubkey);
  return {
    title, thumbnail,
    writeRelays: relayList([...relayList(write, 5), ...defaultRelays()], MAX_RELAYS),
    blossom: blossomList((servers?.tags ?? []).filter(t => t[0] === 'server').map(t => t[1])),
  };
}
