/**
 * The Nostr cryptography Auto Post needs, on node:crypto only (no extra package):
 *
 * - secp256k1 points and BIP-340 Schnorr signatures (https://github.com/bitcoin/bips/blob/master/bip-0340.mediawiki):
 *   events are signed with Schnorr over secp256k1 (NIP-01). We sign only the remote-signing requests of our own
 *   disposable client key; the person's key stays in their signer app (NIP-46). Signatures we receive are verified.
 * - NIP-44 v2 encryption (https://github.com/nostr-protocol/nips/blob/master/44.md): ECDH, HKDF-SHA256, padding, ChaCha20,
 *   HMAC-SHA256, base64. The test suite runs the official vectors (https://github.com/paulmillr/nip44).
 * - Event ids (NIP-01) and bech32 npub/note links (NIP-19).
 *
 * BigInt arithmetic is not constant-time. The only secret it touches is the client key of the remote-signing session,
 * which can sign nothing but requests to the person's signer.
 */
import { createCipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Small BigInt constants (the project targets ES2017, so no 0n literals). */
const B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3), B4 = BigInt(4), B7 = BigInt(7), B8 = BigInt(8);
const P = BigInt('0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f');
const N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
const GX = BigInt('0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798');
const GY = BigInt('0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8');

type Jacobian = [bigint, bigint, bigint];
type Affine = { x: bigint; y: bigint };

const mod = (a: bigint, m = P) => { const r = a % m; return r >= B0 ? r : r + m; };
function pow(base: bigint, exp: bigint, m = P): bigint {
  let result = B1;
  let b = mod(base, m);
  let e = exp;
  while (e > B0) {
    if (e & B1) result = (result * b) % m;
    b = (b * b) % m;
    e >>= B1;
  }
  return result;
}
const inv = (a: bigint) => pow(a, P - B2);

function double([x, y, z]: Jacobian): Jacobian {
  if (z === B0 || y === B0) return [B0, B1, B0];
  const yy = mod(y * y);
  const s = mod(B4 * x * yy);
  const m = mod(B3 * x * x);
  const x3 = mod(m * m - B2 * s);
  return [x3, mod(m * (s - x3) - B8 * yy * yy), mod(B2 * y * z)];
}

function add(a: Jacobian, b: Jacobian): Jacobian {
  if (a[2] === B0) return b;
  if (b[2] === B0) return a;
  const z1z1 = mod(a[2] * a[2]);
  const z2z2 = mod(b[2] * b[2]);
  const u1 = mod(a[0] * z2z2);
  const u2 = mod(b[0] * z1z1);
  const s1 = mod(a[1] * b[2] * z2z2);
  const s2 = mod(b[1] * a[2] * z1z1);
  if (u1 === u2) return s1 === s2 ? double(a) : [B0, B1, B0];
  const h = mod(u2 - u1);
  const r = mod(s2 - s1);
  const hh = mod(h * h);
  const hhh = mod(h * hh);
  const x3 = mod(r * r - hhh - B2 * u1 * hh);
  return [x3, mod(r * (u1 * hh - x3) - s1 * hhh), mod(h * a[2] * b[2])];
}

/** k * point with a Montgomery ladder (the same steps for every bit). */
function multiply(k: bigint, point: Affine): Affine | null {
  let r0: Jacobian = [B0, B1, B0];
  let r1: Jacobian = [point.x, point.y, B1];
  for (let i = 255; i >= 0; i--) {
    if ((k >> BigInt(i)) & B1) { r0 = add(r0, r1); r1 = double(r1); }
    else { r1 = add(r0, r1); r0 = double(r0); }
  }
  return affine(r0);
}

function affine([x, y, z]: Jacobian): Affine | null {
  if (z === B0) return null;
  const zi = inv(z);
  const zi2 = mod(zi * zi);
  return { x: mod(x * zi2), y: mod(y * zi2 * zi) };
}

const G: Affine = { x: GX, y: GY };

const toBig = (bytes: Uint8Array) => BigInt('0x' + (Buffer.from(bytes).toString('hex') || '0'));
const toBytes = (n: bigint) => Buffer.from(n.toString(16).padStart(64, '0'), 'hex');
export const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const sha256 = (...parts: Uint8Array[]) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
function taggedHash(tag: string, ...parts: Uint8Array[]) {
  const t = sha256(Buffer.from(tag));
  return sha256(t, t, ...parts);
}

/** The even-y point with this x coordinate (BIP-340 lift_x); null when there is none. */
export function liftX(xBytes: Uint8Array): Affine | null {
  if (xBytes.length !== 32) return null;
  const x = toBig(xBytes);
  if (x >= P) return null;
  const c = mod(x * x * x + B7);
  const y = pow(c, (P + B1) / B4);
  if (mod(y * y) !== c) return null;
  return { x, y: y & B1 ? P - y : y };
}

function secretScalar(secret: Uint8Array): bigint {
  const d = secret.length === 32 ? toBig(secret) : B0;
  if (d <= B0 || d >= N) throw new Error('Invalid secret key');
  return d;
}

export function isSecretKey(value: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(value)) return false;
  const d = BigInt('0x' + value);
  return d > B0 && d < N;
}

export function isPublicKey(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value) && liftX(Buffer.from(value, 'hex')) !== null;
}

/** A new secret key, as 64 hex digits. */
export function newSecretKey(): string {
  for (;;) {
    const candidate = randomBytes(32).toString('hex');
    if (isSecretKey(candidate)) return candidate;
  }
}

/** The x-only public key of a secret key, as 64 hex digits. */
export function publicKeyOf(secretHex: string): string {
  return hex(toBytes(multiply(secretScalar(Buffer.from(secretHex, 'hex')), G)!.x));
}

/** BIP-340 signature of a 32-byte message. */
export function schnorrSign(message: Uint8Array, secretHex: string, aux: Uint8Array = randomBytes(32)): string {
  const d0 = secretScalar(Buffer.from(secretHex, 'hex'));
  const point = multiply(d0, G)!;
  const d = point.y & B1 ? N - d0 : d0;
  const px = toBytes(point.x);
  const t = toBytes(d ^ toBig(taggedHash('BIP0340/aux', aux)));
  const k0 = mod(toBig(taggedHash('BIP0340/nonce', t, px, message)), N);
  if (k0 === B0) throw new Error('Signing failed');
  const r = multiply(k0, G)!;
  const k = r.y & B1 ? N - k0 : k0;
  const rx = toBytes(r.x);
  const e = mod(toBig(taggedHash('BIP0340/challenge', rx, px, message)), N);
  return hex(Buffer.concat([rx, toBytes(mod(k + e * d, N))]));
}

/** BIP-340 verification; any malformed input is simply false. */
export function schnorrVerify(signatureHex: string, message: Uint8Array, publicHex: string): boolean {
  if (!/^[0-9a-f]{128}$/.test(signatureHex) || !/^[0-9a-f]{64}$/.test(publicHex)) return false;
  const pub = liftX(Buffer.from(publicHex, 'hex'));
  if (!pub) return false;
  const sig = Buffer.from(signatureHex, 'hex');
  const r = toBig(sig.subarray(0, 32));
  const s = toBig(sig.subarray(32));
  if (r >= P || s >= N) return false;
  const e = mod(toBig(taggedHash('BIP0340/challenge', sig.subarray(0, 32), Buffer.from(publicHex, 'hex'), message)), N);
  const sG = multiply(s, G);
  const eP = multiply(N - e, pub);
  const sum = affine(add(sG ? [sG.x, sG.y, B1] : [B0, B1, B0], eP ? [eP.x, eP.y, B1] : [B0, B1, B0]));
  return !!sum && !(sum.y & B1) && sum.x === r;
}

// ───────── NIP-44 v2 ─────────

const hmac = (key: Uint8Array, ...parts: Uint8Array[]) => { const h = createHmac('sha256', key); for (const p of parts) h.update(p); return h.digest(); };

/** conversation_key = HKDF-extract(salt "nip44-v2", ECDH x coordinate); the same for both sides. */
export function conversationKey(secretHex: string, publicHex: string): Buffer {
  const pub = liftX(Buffer.from(publicHex, 'hex'));
  if (!/^[0-9a-f]{64}$/.test(publicHex) || !pub) throw new Error('Invalid public key');
  const shared = multiply(secretScalar(Buffer.from(secretHex, 'hex')), pub);
  if (!shared) throw new Error('Invalid shared point');
  return hmac(Buffer.from('nip44-v2'), toBytes(shared.x));
}

function messageKeys(key: Uint8Array, nonce: Uint8Array) {
  if (key.length !== 32 || nonce.length !== 32) throw new Error('Invalid NIP-44 key or nonce');
  // HKDF-expand with L = 76: three blocks of HMAC-SHA256.
  const t1 = hmac(key, nonce, Buffer.from([1]));
  const t2 = hmac(key, t1, nonce, Buffer.from([2]));
  const t3 = hmac(key, t2, nonce, Buffer.from([3]));
  const okm = Buffer.concat([t1, t2, t3]).subarray(0, 76);
  return { chachaKey: okm.subarray(0, 32), chachaNonce: okm.subarray(32, 44), hmacKey: okm.subarray(44, 76) };
}

export function paddedLength(length: number): number {
  if (length <= 32) return 32;
  const next = 2 ** (Math.floor(Math.log2(length - 1)) + 1);
  const chunk = next <= 256 ? 32 : next / 8;
  return chunk * (Math.floor((length - 1) / chunk) + 1);
}

function chacha(key: Uint8Array, nonce: Uint8Array, data: Uint8Array) {
  // RFC 8439 ChaCha20 with the block counter starting at 0: OpenSSL takes a 16-byte IV of counter (LE) then nonce.
  const cipher = createCipheriv('chacha20', key, Buffer.concat([Buffer.alloc(4), nonce]));
  return Buffer.concat([cipher.update(data), cipher.final()]);
}

/** Plain text up to 65535 bytes is what remote-signing messages need; longer ones use the extended prefix. */
const MAX_PLAINTEXT = 1024 * 1024;

export function nip44Encrypt(plaintext: string, key: Uint8Array, nonce: Uint8Array = randomBytes(32)): string {
  const raw = Buffer.from(plaintext, 'utf8');
  if (raw.length < 1 || raw.length > MAX_PLAINTEXT) throw new Error('Invalid NIP-44 plaintext length');
  const prefix = raw.length < 65536 ? Buffer.from([raw.length >> 8, raw.length & 0xff]) : Buffer.from([0, 0, ...(() => {
    const b = Buffer.alloc(4); b.writeUInt32BE(raw.length); return b;
  })()]);
  const padded = Buffer.concat([prefix, raw, Buffer.alloc(paddedLength(raw.length) - raw.length)]);
  const keys = messageKeys(key, nonce);
  const ciphertext = chacha(keys.chachaKey, keys.chachaNonce, padded);
  const mac = hmac(keys.hmacKey, nonce, ciphertext);
  return Buffer.concat([Buffer.from([2]), nonce, ciphertext, mac]).toString('base64');
}

export function nip44Decrypt(payload: string, key: Uint8Array): string {
  if (!payload || payload[0] === '#') throw new Error('Unknown NIP-44 version');
  if (payload.length < 132 || payload.length > MAX_PLAINTEXT * 2) throw new Error('Invalid NIP-44 payload size');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) throw new Error('Invalid NIP-44 base64');
  const data = Buffer.from(payload, 'base64');
  if (data.length < 99) throw new Error('Invalid NIP-44 data size');
  if (data[0] !== 2) throw new Error('Unknown NIP-44 version');
  const nonce = data.subarray(1, 33);
  const ciphertext = data.subarray(33, data.length - 32);
  const mac = data.subarray(data.length - 32);
  const keys = messageKeys(key, nonce);
  if (!timingSafeEqual(hmac(keys.hmacKey, nonce, ciphertext), mac)) throw new Error('Invalid NIP-44 MAC');
  const padded = chacha(keys.chachaKey, keys.chachaNonce, ciphertext);
  const short = padded.readUInt16BE(0);
  const length = short || padded.readUInt32BE(2);
  const start = short ? 2 : 6;
  if (!short && length < 65536) throw new Error('Invalid NIP-44 padding');
  const plain = padded.subarray(start, start + length);
  if (!length || plain.length !== length || padded.length !== start + paddedLength(length)) throw new Error('Invalid NIP-44 padding');
  return plain.toString('utf8');
}

// ───────── events (NIP-01) ─────────

export interface NostrEvent {
  id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string; sig: string;
}
export type EventTemplate = Pick<NostrEvent, 'kind' | 'tags' | 'content' | 'created_at'>;

export function eventId(event: Omit<NostrEvent, 'id' | 'sig'>): string {
  return hex(sha256(Buffer.from(JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]))));
}

export function signEvent(template: EventTemplate, secretHex: string): NostrEvent {
  const pubkey = publicKeyOf(secretHex);
  const unsigned = { ...template, pubkey };
  const id = eventId(unsigned);
  return { ...unsigned, id, sig: schnorrSign(Buffer.from(id, 'hex'), secretHex) };
}

/** Shape, id and signature. */
export function verifyEvent(raw: unknown): raw is NostrEvent {
  const e = raw as Partial<NostrEvent> | null;
  if (!e || typeof e !== 'object' || typeof e.id !== 'string' || typeof e.pubkey !== 'string' || typeof e.sig !== 'string'
    || !Number.isSafeInteger(e.created_at) || !Number.isSafeInteger(e.kind) || typeof e.content !== 'string'
    || !Array.isArray(e.tags) || !e.tags.every(t => Array.isArray(t) && t.every(v => typeof v === 'string'))) return false;
  if (!/^[0-9a-f]{64}$/.test(e.id) || eventId(e as NostrEvent) !== e.id) return false;
  return schnorrVerify(e.sig, Buffer.from(e.id, 'hex'), e.pubkey);
}

// ───────── bech32 (NIP-19) ─────────

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function polymod(values: number[]): number {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= GEN[i];
  }
  return chk;
}
const expand = (hrp: string) => [...[...hrp].map(c => c.charCodeAt(0) >> 5), 0, ...[...hrp].map(c => c.charCodeAt(0) & 31)];

/** npub1..., note1...: 32 bytes as bech32 with this prefix. */
export function bech32Encode(prefix: 'npub' | 'note', bytesHex: string): string {
  const bytes = Buffer.from(bytesHex, 'hex');
  const words: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const b of bytes) {
    acc = ((acc << 8) | b) & 0x1fff;
    bits += 8;
    while (bits >= 5) { bits -= 5; words.push((acc >> bits) & 31); }
  }
  if (bits) words.push((acc << (5 - bits)) & 31);
  const check = polymod([...expand(prefix), ...words, 0, 0, 0, 0, 0, 0]) ^ 1;
  const sum = Array.from({ length: 6 }, (_, i) => (check >> (5 * (5 - i))) & 31);
  return prefix + '1' + [...words, ...sum].map(w => CHARSET[w]).join('');
}

/** The 32 bytes of an npub, as hex; null for anything else. */
export function npubToHex(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (!/^npub1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{58}$/.test(text)) return null;
  const words = [...text.slice(5)].map(c => CHARSET.indexOf(c));
  if (polymod([...expand('npub'), ...words]) !== 1) return null;
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  for (const w of words.slice(0, -6)) {
    acc = ((acc << 5) | w) & 0x1fff;
    bits += 5;
    while (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); }
  }
  return out.length === 32 ? Buffer.from(out).toString('hex') : null;
}
