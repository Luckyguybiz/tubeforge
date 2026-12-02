// @vitest-environment node
/**
 * Nostr cryptography without packages: BIP-340 vectors (bitcoin/bips bip-0340/test-vectors.csv), NIP-44 v2 vectors
 * (paulmillr/nip44 nip44.vectors.json), event ids and signatures, bech32 links.
 */
import { describe, expect, it } from 'vitest';
import { bech32Encode, conversationKey, eventId, nip44Decrypt, nip44Encrypt, npubToHex, paddedLength, publicKeyOf, schnorrSign,
  schnorrVerify, signEvent, verifyEvent, newSecretKey, isPublicKey } from '@/lib/autopost/social/nostr-crypto';

const hex = (s: string) => Buffer.from(s, 'hex');

// [secret, public, aux, message, signature, valid]
const BIP340: [string, string, string, string, string, boolean][] = [
  ['0000000000000000000000000000000000000000000000000000000000000003', 'f9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9', '0000000000000000000000000000000000000000000000000000000000000000', '0000000000000000000000000000000000000000000000000000000000000000', 'e907831f80848d1069a5371b402410364bdf1c5f8307b0084c55f1ce2dca821525f66a4a85ea8b71e482a74f382d2ce5ebeee8fdb2172f477df4900d310536c0', true],
  ['b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef', 'dff1d77f2a671c5f36183726db2341be58feae1da2deced843240f7b502ba659', '0000000000000000000000000000000000000000000000000000000000000001', '243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89', '6896bd60eeae296db48a229ff71dfe071bde413e6d43f917dc8dcf8c78de33418906d11ac976abccb20b091292bff4ea897efcb639ea871cfa95f6de339e4b0a', true],
  ['c90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b14e5c9', 'dd308afec5777e13121fa72b9cc1b7cc0139715309b086c960e18fd969774eb8', 'c87aa53824b4d7ae2eb035a2b5bbbccc080e76cdc6d1692c4b0b62d798e6d906', '7e2d58d8b3bcdf1abadec7829054f90dda9805aab56c77333024b9d0a508b75c', '5831aaeed7b44bb74e5eab94ba9d4294c49bcf2a60728d8b4c200f50dd313c1bab745879a5ad954a72c45a91c3a51d3c7adea98d82f8481e0e1e03674a6f3fb7', true],
  ['0b432b2677937381aef05bb02a66ecd012773062cf3fa2549e44f58ed2401710', '25d1dff95105f5253c4022f628a996ad3a0d95fbf21d468a1b33f8c160d8f517', 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff', 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff', '7eb0509757e246f19449885651611cb965ecc1a187dd51b64fda1edc9637d5ec97582b9cb13db3933705b32ba982af5af25fd78881ebb32771fc5922efc66ea3', true],
  ['', 'eefdea4cdb677750a420fee807eacf21eb9898ae79b9768766e4faa04a2d4a34', '', '243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89', '6cff5c3ba86c69ea4b7376f31a9bcb4f74c1976089b2d9963da2e5543e17776969e89b4c5564d00349106b8497785dd7d1d713a8ae82b32fa79d5f7fc407d39b', false],
  ['', 'dff1d77f2a671c5f36183726db2341be58feae1da2deced843240f7b502ba659', '', '243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89', 'fff97bd5755eeea420453a14355235d382f6472f8568a18b2f057a14602975563cc27944640ac607cd107ae10923d9ef7a73c643e166be5ebeafa34b1ac553e2', false],
  ['', 'dff1d77f2a671c5f36183726db2341be58feae1da2deced843240f7b502ba659', '', '243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89', '1fa62e331edbc21c394792d2ab1100a7b432b013df3f6ff4f99fcb33e0e1515f28890b3edb6e7189b630448b515ce4f8622a954cfe545735aaea5134fccdb2bd', false],
  ['', 'dff1d77f2a671c5f36183726db2341be58feae1da2deced843240f7b502ba659', '', '243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89', '6cff5c3ba86c69ea4b7376f31a9bcb4f74c1976089b2d9963da2e5543e177769961764b3aa9b2ffcb6ef947b6887a226e8d7c93e00c5ed0c1834ff0d0c2e6da6', false],
  ['', 'dff1d77f2a671c5f36183726db2341be58feae1da2deced843240f7b502ba659', '', '243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89', 'fffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f69e89b4c5564d00349106b8497785dd7d1d713a8ae82b32fa79d5f7fc407d39b', false],
  ['', 'fffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc30', '', '243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89', '6cff5c3ba86c69ea4b7376f31a9bcb4f74c1976089b2d9963da2e5543e17776969e89b4c5564d00349106b8497785dd7d1d713a8ae82b32fa79d5f7fc407d39b', false],
];

const CONVERSATION = [
  { sec1: '315e59ff51cb9209768cf7da80791ddcaae56ac9775eb25b6dee1234bc5d2268', pub2: 'c2f9d9948dc8c7c38321e4b85c8558872eafa0641cd269db76848a6073e69133', key: '3dfef0ce2a4d80a25e7a328accf73448ef67096f65f79588e358d9a0eb9013f1' },
  { sec1: 'a1e37752c9fdc1273be53f68c5f74be7c8905728e8de75800b94262f9497c86e', pub2: '03bb7947065dde12ba991ea045132581d0954f042c84e06d8c00066e23c1a800', key: '4d14f36e81b8452128da64fe6f1eae873baae2f444b02c950b90e43553f2178b' },
  { sec1: '98a5902fd67518a0c900f0fb62158f278f94a21d6f9d33d30cd3091195500311', pub2: 'aae65c15f98e5e677b5050de82e3aba47a6fe49b3dab7863cf35d9478ba9f7d1', key: '9c00b769d5f54d02bf175b7284a1cbd28b6911b06cda6666b2243561ac96bad7' },
];

const MESSAGES = [
  { sec1: '0000000000000000000000000000000000000000000000000000000000000001', sec2: '0000000000000000000000000000000000000000000000000000000000000002', key: 'c41c775356fd92eadc63ff5a0dc1da211b268cbea22316767095b2871ea1412d', nonce: '0000000000000000000000000000000000000000000000000000000000000001', plaintext: 'a', payload: 'AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABee0G5VSK0/9YypIObAtDKfYEAjD35uVkHyB0F4DwrcNaCXlCWZKaArsGrY6M9wnuTMxWfp1RTN9Xga8no+kF5Vsb' },
  { sec1: '0000000000000000000000000000000000000000000000000000000000000002', sec2: '0000000000000000000000000000000000000000000000000000000000000001', key: 'c41c775356fd92eadc63ff5a0dc1da211b268cbea22316767095b2871ea1412d', nonce: 'f00000000000000000000000000000f00000000000000000000000000000000f', plaintext: '🍕🫃', payload: 'AvAAAAAAAAAAAAAAAAAAAPAAAAAAAAAAAAAAAAAAAAAPSKSK6is9ngkX2+cSq85Th16oRTISAOfhStnixqZziKMDvB0QQzgFZdjLTPicCJaV8nDITO+QfaQ61+KbWQIOO2Yj' },
  { sec1: '5c0c523f52a5b6fad39ed2403092df8cebc36318b39383bca6c00808626fab3a', sec2: '4b22aa260e4acb7021e32f38a6cdf4b673c6a277755bfce287e370c924dc936d', key: '3e2b52a63be47d34fe0a80e34e73d436d6963bc8f39827f327057a9986c20a45', nonce: 'b635236c42db20f021bb8d1cdff5ca75dd1a0cc72ea742ad750f33010b24f73b', plaintext: '表ポあA鷗ŒéＢ逍Üßªąñ丂㐀𠀀', payload: 'ArY1I2xC2yDwIbuNHN/1ynXdGgzHLqdCrXUPMwELJPc7s7JqlCMJBAIIjfkpHReBPXeoMCyuClwgbT419jUWU1PwaNl4FEQYKCDKVJz+97Mp3K+Q2YGa77B6gpxB/lr1QgoqpDf7wDVrDmOqGoiPjWDqy8KzLueKDcm9BVP8xeTJIxs=' },
  { sec1: '8f40e50a84a7462e2b8d24c28898ef1f23359fff50d8c509e6fb7ce06e142f9c', sec2: 'b9b0a1e9cc20100c5faa3bbe2777303d25950616c4c6a3fa2e3e046f936ec2ba', key: 'd5a2f879123145a4b291d767428870f5a8d9e5007193321795b40183d4ab8c2b', nonce: 'b20989adc3ddc41cd2c435952c0d59a91315d8c5218d5040573fc3749543acaf', plaintext: 'ability🤝的 ȺȾ', payload: 'ArIJia3D3cQc0sQ1lSwNWakTFdjFIY1QQFc/w3SVQ6yvbG2S0x4Yu86QGwPTy7mP3961I1XqB6SFFTzqDZZavhxoWMj7mEVGMQIsh2RLWI5EYQaQDIePSnXPlzf7CIt+voTD' },
];

describe('BIP-340 Schnorr', () => {
  it.each(BIP340)('matches the official vector %#', (secret, pub, aux, message, signature, valid) => {
    if (secret) {
      expect(publicKeyOf(secret)).toBe(pub);
      expect(schnorrSign(hex(message), secret, hex(aux))).toBe(signature);
    }
    expect(schnorrVerify(signature, hex(message), pub)).toBe(valid);
  });

  it('refuses malformed keys and signatures without throwing', () => {
    expect(schnorrVerify('zz', hex('00'.repeat(32)), BIP340[0][1])).toBe(false);
    expect(schnorrVerify(BIP340[0][4], hex('00'.repeat(32)), 'ab')).toBe(false);
    expect(isPublicKey('f'.repeat(64))).toBe(false);
    expect(() => publicKeyOf('0'.repeat(64))).toThrow('Invalid secret key');
  });
});

describe('NIP-44 v2', () => {
  it.each(CONVERSATION)('derives the conversation key %#', ({ sec1, pub2, key }) => {
    expect(conversationKey(sec1, pub2).toString('hex')).toBe(key);
  });

  it.each(MESSAGES)('encrypts and decrypts the official payload %#', ({ sec1, sec2, key, nonce, plaintext, payload }) => {
    const pub2 = publicKeyOf(sec2);
    expect(conversationKey(sec1, pub2).toString('hex')).toBe(key);
    expect(nip44Encrypt(plaintext, hex(key), hex(nonce))).toBe(payload);
    expect(nip44Decrypt(payload, conversationKey(sec2, publicKeyOf(sec1)))).toBe(plaintext);
  });

  it('pads as the reference does and rejects a changed payload', () => {
    for (const [length, padded] of [[16, 32], [32, 32], [33, 64], [37, 64], [64, 64], [65, 96], [100, 128], [200, 224], [250, 256], [320, 320], [383, 384]]) {
      expect(paddedLength(length)).toBe(padded);
    }
    const key = hex(MESSAGES[0].key);
    const payload = nip44Encrypt('{"id":"1","method":"ping","params":[]}', key);
    const bytes = Buffer.from(payload, 'base64');
    bytes[40] ^= 1;
    expect(() => nip44Decrypt(bytes.toString('base64'), key)).toThrow('Invalid NIP-44 MAC');
    expect(() => nip44Decrypt('#' + payload.slice(1), key)).toThrow('Unknown NIP-44 version');
    expect(nip44Decrypt(payload, key)).toBe('{"id":"1","method":"ping","params":[]}');
  });
});

describe('events and links', () => {
  it('signs events with the NIP-01 id and verifies them', () => {
    const secret = newSecretKey();
    const event = signEvent({ kind: 1, created_at: 1_700_000_000, tags: [['imeta', 'url https://x.example/a.mp4']], content: 'Hello "world"\nline' }, secret);
    expect(event.pubkey).toBe(publicKeyOf(secret));
    expect(event.id).toBe(eventId(event));
    expect(verifyEvent(event)).toBe(true);
    expect(verifyEvent({ ...event, content: 'changed' })).toBe(false);
    expect(verifyEvent({ ...event, sig: event.sig.replace(/^./, c => (c === 'a' ? 'b' : 'a')) })).toBe(false);
    expect(verifyEvent({ ...event, tags: [[1]] })).toBe(false);
  });

  it('writes and reads npub links', () => {
    const pub = '3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d';
    const npub = bech32Encode('npub', pub);
    expect(npub).toBe('npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6');
    expect(npubToHex(npub)).toBe(pub);
    expect(npubToHex(npub.slice(0, -1) + 'q')).toBeNull();
    expect(bech32Encode('note', pub)).toMatch(/^note1[02-9ac-hj-np-z]{58}$/);
  });
});
