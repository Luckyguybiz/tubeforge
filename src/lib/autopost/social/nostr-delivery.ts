/**
 * Scheduled delivery to Nostr: new (the signer authorizes the upload, the video goes to Blossom) -> processing (the file
 * link is saved; the signer signs the note) -> publishing (the signed note is saved, then sent to the relays) -> published.
 *
 * Files: Blossom (BUD-01, BUD-02, BUD-11: PUT /upload with a kind 24242 authorization) on the person's first server
 * (BUD-03) or a public default. NIP-96 is marked unrecommended in favour of Blossom.
 * The post: a kind 1 note with the caption, the video link and an imeta tag (NIP-92), which every general client shows.
 * Video events (NIP-71, kinds 21 and 22) are meant for video-only clients, so they are not used.
 *
 * A signed note has a fixed id: sending it again cannot make a duplicate, so the publishing step simply repeats.
 * The signer app must be reachable when a post goes out; when it does not answer, the post fails with a clear reason
 * and the person retries it.
 */
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { socialCaption } from './caption';
import { openNetworkEnabled } from './config';
import type { Delivery } from './delivery';
import { InstanceHttpError, instanceHost, instanceJson, instanceRequest, uploadDeadlineMs } from './instance-net';
import { localVideo } from './instance-profile';
import type { InstanceJob } from './misskey-delivery';
import { bech32Encode, isPublicKey, isSecretKey, type EventTemplate } from './nostr-crypto';
import { blossomList, defaultBlossom, defaultRelays } from './nostr-identity';
import { MAX_RELAYS, relayList, RelayPool, type RelayOpener } from './nostr-relay';
import { RemoteSigner, SignerError } from './nostr-signer';
import { openToken, sealToken } from './security';
import { tokenProvider } from './token-channel';

export const NOSTR_PROVIDER = tokenProvider('NOSTR');
/** How long the signer app gets for each signature. */
const SIGN_MS = 60_000;
const PUBLISH_MS = 15_000;

const Hex64 = z.string().regex(/^[0-9a-f]{64}$/);
export const NostrGrant = z.object({
  /** Our client key of the remote-signing session. */
  clientSecret: Hex64.refine(isSecretKey),
  signerPubkey: Hex64.refine(isPublicKey),
  userPubkey: Hex64.refine(isPublicKey),
  signerRelays: z.array(z.string().max(300)).min(1).max(MAX_RELAYS),
  writeRelays: z.array(z.string().max(300)).max(MAX_RELAYS),
  blossom: z.array(z.string().max(300)).max(4),
}).strict();
export type NostrGrant = z.infer<typeof NostrGrant>;

const context = (userId: string, channelId: string) => `${userId}:nostr:${channelId}:signer`;
export function sealNostrGrant(userId: string, channelId: string, grant: NostrGrant): string {
  return sealToken(JSON.stringify(NostrGrant.parse(grant)), context(userId, channelId));
}
export function openNostrGrant(userId: string, channelId: string, sealed: string): NostrGrant {
  return NostrGrant.parse(JSON.parse(openToken(sealed, context(userId, channelId))));
}

function signerFailure(error: unknown): SocialApiError {
  if (error instanceof SignerError) {
    if (error.reason === 'timeout') return new SocialApiError('rejected', false, false, 'nostr_signer_offline');
    if (error.reason === 'rejected') return new SocialApiError('rejected', false, false, 'nostr_signer_rejected');
    if (error.reason === 'unreachable') return new SocialApiError('network', true, false, 'nostr_relays_unreachable');
    return new SocialApiError('rejected', false, false, 'nostr_signer_invalid');
  }
  return new SocialApiError('network', true);
}

/**
 * A Blossom refusal. 401 and 403: the server does not take uploads from this account (many need an account or a
 * subscription); 402: payment required; 413: over the server's size limit; 415: a type it does not store.
 */
export function blossomError(error: unknown): SocialApiError {
  if (error instanceof InstanceHttpError) {
    const { status } = error;
    if (status === 402) return new SocialApiError('rejected', false, false, 'nostr_storage_payment');
    if (status === 401 || status === 403) return new SocialApiError('rejected', false, false, 'nostr_storage_refused');
    if (status === 413) return new SocialApiError('rejected', false, false, 'nostr_video_too_large');
    if (status === 415) return new SocialApiError('rejected', false, false, 'nostr_video_format');
    if (status === 429) return new SocialApiError('quota', true, false, 'nostr_storage_rate_limit');
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `nostr_storage_${status}`);
  }
  return new SocialApiError('network', true);
}

async function fileHash(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

const Descriptor = z.object({
  url: z.string().max(2000), sha256: z.string().regex(/^[0-9a-f]{64}$/), size: z.number().int().nonnegative().optional(),
  type: z.string().max(100).optional(),
}).passthrough();

/** The note: caption, then the video link; imeta describes the file (NIP-92). */
export function nostrNote(title: string, description: string | null, video: { url: string; sha256: string; type: string; size: number },
  now = Math.floor(Date.now() / 1000)): EventTemplate {
  return {
    kind: 1, created_at: now, content: [socialCaption(title, description), video.url].filter(Boolean).join('\n\n'),
    tags: [['imeta', `url ${video.url}`, `m ${video.type}`, `x ${video.sha256}`, `size ${video.size}`]],
  };
}

export interface NostrDeps { opener?: RelayOpener; signMs?: number; publishMs?: number }

export async function advanceNostrDelivery(state: Delivery, job: InstanceJob, save: (state: Delivery) => Promise<void>,
  deps: NostrDeps = {}): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  if (!openNetworkEnabled('nostr', job.userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const where = { userId: job.userId, provider: NOSTR_PROVIDER, providerAccountId: job.channelId };
  const row = await db.account.findFirst({ where, select: { access_token: true } });
  if (!row?.access_token) throw new SocialApiError('auth');
  let grant: NostrGrant;
  try { grant = openNostrGrant(job.userId, job.channelId, row.access_token); } catch { throw new SocialApiError('auth'); }
  if (job.channelId !== 'nostr:' + grant.userPubkey) throw new SocialApiError('auth');
  const assertCurrent = async () => {
    if (!openNetworkEnabled('nostr', job.userId) || !await db.account.findFirst({ where, select: { id: true } })) throw new SocialApiError('auth');
  };

  const pool = new RelayPool(deps.opener);
  const signer = new RemoteSigner(pool, { clientSecret: grant.clientSecret, signerPubkey: grant.signerPubkey, relays: relayList(grant.signerRelays) });
  let approval = false;
  const sign = async (template: EventTemplate) => {
    try {
      // A signer that wants a web approval now cannot get it: nobody is looking at the phone.
      return await signer.signEvent(template, grant.userPubkey, deps.signMs ?? SIGN_MS, () => { approval = true; signer.close(); });
    } catch (error) {
      if (approval) throw new SocialApiError('rejected', false, false, 'nostr_signer_approval');
      throw signerFailure(error);
    }
  };
  try {
    if (state.stage === 'new' || state.stage === 'initializing' || !state.uploaded) {
      const file = await localVideo(job.videoUrl);
      const sha256 = await fileHash(file.path);
      const server = blossomList([...grant.blossom, ...defaultBlossom()])[0];
      if (!server) throw new SocialApiError('rejected', false, false, 'nostr_storage_refused');
      const host = new URL(server).hostname;
      const now = Math.floor(Date.now() / 1000);
      await assertCurrent();
      const auth = await sign({ kind: 24242, created_at: now, content: 'Upload video',
        tags: [['t', 'upload'], ['x', sha256], ['expiration', String(now + 3600)], ['server', host]] });
      let descriptor: z.infer<typeof Descriptor>;
      try {
        const response = await instanceRequest(host, '/upload', {
          method: 'PUT', body: file.blob, deadlineMs: uploadDeadlineMs(file.size),
          headers: { Authorization: 'Nostr ' + Buffer.from(JSON.stringify(auth)).toString('base64url'), 'Content-Type': file.type,
            'X-SHA-256': sha256 },
        });
        if (response.status < 200 || response.status >= 300) throw new InstanceHttpError('Blossom', '/upload', response.status);
        descriptor = Descriptor.parse(instanceJson(response));
      } catch (error) { throw blossomError(error); }
      const url = URL.parse(descriptor.url);
      // The server must store exactly our bytes (BUD-02) and give a public https link to them.
      if (descriptor.sha256 !== sha256 || !url || url.protocol !== 'https:' || url.username || url.port
        || instanceHost(url.hostname) !== url.hostname) {
        throw new SocialApiError('invalid_response', true);
      }
      await persist({ stage: 'processing', startedAt: new Date().toISOString(), providerId: sha256,
        uploaded: { url: url.toString(), thumbnail: null }, fileInfo: { type: file.type, size: file.size } });
    }

    if (state.stage === 'processing') {
      const template = nostrNote(job.title, job.description, { url: state.uploaded!.url, sha256: state.providerId!,
        type: state.fileInfo?.type ?? 'video/mp4', size: state.fileInfo?.size ?? 0 });
      await assertCurrent();
      const note = await sign(template);
      await persist({ stage: 'publishing', signedEvent: note, remoteId: note.id });
    }

    // The signed note is fixed: sending it again is safe, so this step repeats until a relay stores it.
    const note = state.signedEvent;
    if (!note) throw new SocialApiError('network', false, true, 'unknown_delivery');
    const relays = relayList([...grant.writeRelays, ...defaultRelays()], MAX_RELAYS);
    const reached = (await pool.connect(relays)).filter(url => relays.includes(url));
    const sent = await pool.publish(note, reached, deps.publishMs ?? PUBLISH_MS);
    if (sent.accepted.length) {
      return await persist({ stage: 'published', remoteId: note.id, externalUrl: `https://njump.me/${bech32Encode('note', note.id)}` });
    }
    // Every relay that answered refused the note (a block list, proof of work, a paid relay): asking again will not help.
    if (reached.length && sent.rejected.length >= reached.length) throw new SocialApiError('rejected', false, false, 'nostr_relays_rejected');
    throw new SocialApiError('network', true, false, 'nostr_relays_unreachable');
  } finally {
    signer.close();
    pool.close();
  }
}
