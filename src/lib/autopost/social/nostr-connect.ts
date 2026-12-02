/**
 * Phone app: connecting a Nostr account through a remote signer (NIP-46). No private key (nsec) ever reaches us.
 *
 *   POST /api/v1/mobile/nostr/connect { bunker?, timezone? }
 *     bunker://... (from Amber, nsec.app or a bunker): we send `connect` to the signer.
 *     no bunker: we answer with a nostrconnect:// link for the signer app to open or scan.
 *     -> { pending: { id, uri, approvalUrl: null, expiresAt } }
 *   POST /api/v1/mobile/nostr/connect/status { id }
 *     waits up to 20 seconds -> the same pending object (approvalUrl when the signer asks for approval in a web page),
 *     the saved channel once the signer answered, or the error.
 *
 * The handshake lives in this process for up to five minutes (PM2 runs one process; a restart only means trying
 * again). It needs the person's approval in the signer app, so it cannot be a single request. Our client key is sealed
 * in the channel's Account row with the signer and relay addresses; the bunker secret is used once and dropped.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { nostrChannelId, openNetworkEnabled } from './config';
import { failureNote } from './failure-note';
import { isPublicKey, newSecretKey, publicKeyOf } from './nostr-crypto';
import { sealNostrGrant } from './nostr-delivery';
import { connectRelays, readNostrIdentity, type NostrIdentity } from './nostr-identity';
import { relayList, RelayPool, type RelayOpener } from './nostr-relay';
import { awaitSignerConnect, NOSTR_APP, NOSTR_PERMS, nostrConnectUri, parseBunkerUrl, RemoteSigner, SignerError,
  type SignerLink } from './nostr-signer';
import { saveTokenChannel } from './token-channel';

const log = createLogger('autopost-nostr-connect');
const SESSION_MS = 5 * 60_000;
/** Shorter than the phone app request timeout (25 seconds). */
const POLL_MS = 20_000;
const MAX_SESSIONS = 300;

interface Failure { status: number; code: string; message: string }
interface Session {
  id: string; userId: string; apiKeyId: string | null; timezone: string; expiresAt: number;
  clientSecret: string; uri: string | null; approvalUrl: string | null;
  state: 'waiting' | 'connected' | 'failed';
  failure?: Failure;
  result?: { link: SignerLink; userPubkey: string; identity: NostrIdentity };
  saved?: Promise<NextResponse>;
  wake: Set<() => void>;
  /** Ends a running handshake at once (its relay sockets close). */
  stop?: () => void;
}

const sessions = new Map<string, Session>();

/** Tests start from an empty store. */
export function resetNostrSessions() { sessions.clear(); }

function wake(session: Session) {
  for (const resolve of session.wake) resolve();
  session.wake.clear();
}

function sweep(now: number) {
  for (const [id, s] of sessions) if (s.expiresAt + 60_000 < now) sessions.delete(id);
}

const Start = z.object({ bunker: z.string().max(2000).optional(), timezone: z.string().refine(isValidTimeZone).default('UTC') }).strict();
const Status = z.object({ id: z.string().uuid() }).strict();

function failureOf(error: unknown): Failure {
  if (error instanceof SignerError) {
    if (error.reason === 'unreachable') return { status: 502, code: 'nostr_relays_unreachable', message: 'The signer relays did not answer. Try again in a minute.' };
    if (error.reason === 'timeout') return { status: 400, code: 'nostr_signer_timeout', message: 'The signer app did not answer in time. Open it and try again.' };
    if (error.reason === 'rejected') return { status: 400, code: 'nostr_signer_rejected', message: 'The signer app declined the connection' };
    return { status: 400, code: 'nostr_signer_invalid', message: 'The signer app answered in a way we cannot use' };
  }
  return { status: 502, code: 'nostr_relays_unreachable', message: 'The signer relays did not answer. Try again in a minute.' };
}

type Bunker = NonNullable<ReturnType<typeof parseBunkerUrl>>;

async function handshake(session: Session, bunker: Bunker | null, relays: string[], secret: string, opener?: RelayOpener) {
  const pool = new RelayPool(opener);
  let signer: RemoteSigner | null = null;
  const left = () => Math.max(1000, session.expiresAt - Date.now());
  const approval = (url: string) => { session.approvalUrl = url; wake(session); };
  session.stop = () => { signer?.close(); pool.close(); };
  try {
    let link: SignerLink;
    if (bunker) {
      link = { clientSecret: session.clientSecret, signerPubkey: bunker.signerPubkey, relays: bunker.relays };
      signer = new RemoteSigner(pool, link);
      const answer = await signer.request('connect', [bunker.signerPubkey, bunker.secret ?? '', NOSTR_PERMS, JSON.stringify(NOSTR_APP)],
        left(), approval);
      if (answer !== 'ack' && answer !== bunker.secret) throw new SignerError('invalid', 'Unexpected connect answer');
    } else {
      if (!(await pool.connect(relays)).length) throw new SignerError('unreachable', 'No relay answered');
      const signerPubkey = await awaitSignerConnect(pool, session.clientSecret, secret, left());
      link = { clientSecret: session.clientSecret, signerPubkey, relays };
      signer = new RemoteSigner(pool, link);
    }
    const userPubkey = (await signer.request('get_public_key', [], Math.min(left(), 60_000), approval)).trim().toLowerCase();
    if (!isPublicKey(userPubkey)) throw new SignerError('invalid', 'The signer named no valid public key');
    // The signer may move the session to its own relays (switch_relays); older signers do not know the method.
    try {
      const switched = JSON.parse(await signer.request('switch_relays', [], 8000)) as unknown;
      const moved = Array.isArray(switched) ? relayList(switched) : [];
      if (moved.length) link = { ...link, relays: moved };
    } catch { /* keep the relays we have */ }
    const identity = await readNostrIdentity(userPubkey, link.relays, opener);
    session.result = { link, userPubkey, identity };
    session.state = 'connected';
  } catch (error) {
    log.warn('Nostr signer handshake failed', { reason: failureNote(error) });
    session.failure = failureOf(error);
    session.state = 'failed';
  } finally {
    signer?.close();
    pool.close();
    wake(session);
  }
}

const pending = (s: Session) => ({ pending: { id: s.id, uri: s.uri, approvalUrl: s.approvalUrl, expiresAt: new Date(s.expiresAt).toISOString() } });

export async function startNostrConnectRoute(req: Request, opener?: RelayOpener) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!openNetworkEnabled('nostr', auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Start);
  if (!body.ok) return body.response;
  const raw = body.data.bunker?.trim();
  const bunker = raw ? parseBunkerUrl(raw) : null;
  if (raw && !bunker) return fail(400, 'nostr_bunker_invalid', 'Paste the whole bunker:// link from your signer app');

  const now = Date.now();
  sweep(now);
  // One handshake per person at a time: a new start replaces the old one.
  for (const [id, old] of sessions) {
    if (old.userId !== auth.userId) continue;
    sessions.delete(id);
    old.stop?.();
  }
  if (sessions.size >= MAX_SESSIONS) return fail(503, 'nostr_busy', 'Too many connections are in progress. Try again in a minute.');

  const clientSecret = newSecretKey();
  const secret = randomBytes(16).toString('hex');
  const relays = connectRelays();
  const session: Session = {
    id: randomUUID(), userId: auth.userId, apiKeyId: auth.apiKeyId, timezone: body.data.timezone, expiresAt: now + SESSION_MS,
    clientSecret, uri: bunker ? null : nostrConnectUri(publicKeyOf(clientSecret), relays, secret), approvalUrl: null,
    state: 'waiting', wake: new Set(),
  };
  sessions.set(session.id, session);
  void handshake(session, bunker, relays, secret, opener);
  return ok(pending(session));
}

export async function nostrConnectStatusRoute(req: Request, waitMs = POLL_MS) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!openNetworkEnabled('nostr', auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const body = await readBody(req, Status);
  if (!body.ok) return body.response;
  const session = sessions.get(body.data.id);
  // Another person's session looks exactly like a missing one.
  if (!session || session.userId !== auth.userId) return fail(404, 'nostr_session_expired', 'This connection has ended. Start again.');
  if (session.state === 'waiting') {
    const live: Session = session;
    await new Promise<void>(resolve => {
      const timer = setTimeout(done, Math.min(waitMs, Math.max(0, live.expiresAt - Date.now())));
      function done() { clearTimeout(timer); live.wake.delete(done); resolve(); }
      live.wake.add(done);
    });
    if (session.state === 'waiting') {
      if (Date.now() >= session.expiresAt) {
        sessions.delete(session.id);
        return fail(400, 'nostr_signer_timeout', 'The signer app did not answer in time. Open it and try again.');
      }
      return ok(pending(session));
    }
  }
  if (session.state === 'failed') {
    sessions.delete(session.id);
    const f = session.failure!;
    return fail(f.status, f.code, f.message);
  }
  // Connected: the channel is saved once; a second poll gets the same answer.
  session.saved ??= (async () => {
    const { link, userPubkey, identity } = session.result!;
    const id = nostrChannelId(userPubkey);
    const res = await saveTokenChannel({
      userId: session.userId, apiKeyId: session.apiKeyId, id, platform: 'NOSTR', network: 'Nostr', title: identity.title,
      thumbnail: identity.thumbnail,
      accessToken: sealNostrGrant(session.userId, id, { clientSecret: link.clientSecret, signerPubkey: link.signerPubkey, userPubkey,
        signerRelays: link.relays, writeRelays: identity.writeRelays, blossom: identity.blossom }),
      tokenType: 'nip46', timezone: session.timezone, audit: { signer: link.signerPubkey.slice(0, 16), relays: String(link.relays.length) },
    });
    setTimeout(() => sessions.delete(session.id), 60_000).unref?.();
    return res;
  })();
  return (await session.saved).clone();
}
