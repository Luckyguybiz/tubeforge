// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BLUESKY_TEXT_LIMIT, blueskyTextProblem, graphemes } from '@/lib/autopost/social/caption';
import { newRecordKey, postFacets } from '@/lib/autopost/social/bluesky-video';
import { publicAddress, safeHttpsUrl } from '@/lib/autopost/social/atproto-net';
import { normalizeAccount } from '@/lib/autopost/social/atproto-identity';

describe('Bluesky post text', () => {
  it('allows 300 graphemes and refuses the 301st', () => {
    expect(BLUESKY_TEXT_LIMIT).toBe(300);
    expect(blueskyTextProblem('а'.repeat(300))).toBe(false);
    expect(blueskyTextProblem('а'.repeat(301))).toBe(true);
    expect(graphemes('🇰🇿👍🏽é')).toBe(3);
    expect(blueskyTextProblem('👍🏽'.repeat(300))).toBe(false);
  });

  it('also keeps the 3000 byte ceiling for long emoji sequences', () => {
    const family = '👨‍👩‍👧‍👦';
    expect(graphemes(family.repeat(200))).toBe(200);
    expect(blueskyTextProblem(family.repeat(200))).toBe(true);
  });

  it('marks hashtags and links with UTF-8 byte offsets', () => {
    const text = 'Привет #утро и https://tubeforge.co/autopost. #2026 #shorts';
    const facets = postFacets(text) as { index: { byteStart: number; byteEnd: number }; features: { tag?: string; uri?: string }[] }[];
    const cut = (f: typeof facets[number]) => Buffer.from(text).subarray(f.index.byteStart, f.index.byteEnd).toString();
    expect(facets.map(cut)).toEqual(['https://tubeforge.co/autopost', '#утро', '#shorts']);
    expect(facets.map(f => f.features[0].tag ?? f.features[0].uri)).toEqual(['https://tubeforge.co/autopost', 'утро', 'shorts']);
  });

  it('makes sortable 13 character record keys', () => {
    const a = newRecordKey(1_700_000_000_000);
    const b = newRecordKey(1_700_000_001_000);
    expect(a).toMatch(/^[234567abcdefghij][234567a-z]{12}$/);
    expect(a < b).toBe(true);
  });
});

describe('atproto addresses chosen by strangers', () => {
  it('only public addresses are reachable', () => {
    for (const [address, family] of [['127.0.0.1', 4], ['10.1.2.3', 4], ['169.254.169.254', 4], ['192.168.0.5', 4], ['100.64.0.1', 4],
      ['::1', 6], ['fd00::1', 6], ['fe80::1', 6], ['::ffff:127.0.0.1', 6]] as const) {
      expect(publicAddress(address, family)).toBe(false);
    }
    expect(publicAddress('8.8.8.8', 4)).toBe(true);
    expect(publicAddress('2606:4700::1111', 6)).toBe(true);
  });

  it('only plain https domain URLs on the default port', () => {
    expect(safeHttpsUrl('https://pds.example.com')?.origin).toBe('https://pds.example.com');
    for (const raw of ['http://pds.example.com', 'https://127.0.0.1', 'https://[::1]', 'https://pds.example.com:8443',
      'https://user:pw@pds.example.com', 'https://localhost', 'https://printer.local', 'file:///etc/passwd']) {
      expect(safeHttpsUrl(raw)).toBeNull();
    }
  });

  it('reads what people type as a handle or a DID', () => {
    expect(normalizeAccount(' @Alice.Bsky.Social ')).toEqual({ handle: 'alice.bsky.social' });
    expect(normalizeAccount('did:plc:abcdefghijklmnopqrstuvwx')).toEqual({ did: 'did:plc:abcdefghijklmnopqrstuvwx' });
    expect(normalizeAccount('alice')).toBeNull();
    expect(normalizeAccount('alice.test')).toBeNull();
    expect(normalizeAccount('https://bsky.app/profile/alice')).toBeNull();
  });
});
