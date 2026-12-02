// @vitest-environment node
/** OAuth 1.0a signing (RFC 5849) against published vectors, and the SmugMug limits checked when a post is created. */
import { describe, expect, it } from 'vitest';
import { baseStringUri, hmacSha1Signature, oauth1Header, percentEncode, signatureBaseString } from '@/lib/autopost/social/oauth1';
import { smugmugFileProblem, smugmugTextProblem } from '@/lib/autopost/social/smugmug-limits';
import { smugmugHeaderText } from '@/lib/autopost/social/smugmug-api';

describe('OAuth 1.0a HMAC-SHA1', () => {
  it('matches the RFC 5849 section 1.2 example', () => {
    const base = signatureBaseString('GET', new URL('http://photos.example.net/photos?file=vacation.jpg&size=original'), [
      ['oauth_consumer_key', 'dpf43f3p2l4k3l03'], ['oauth_token', 'nnch734d00sl2jdk'], ['oauth_signature_method', 'HMAC-SHA1'],
      ['oauth_timestamp', '137131202'], ['oauth_nonce', 'chapoH'], ['oauth_version', '1.0'], ['file', 'vacation.jpg'], ['size', 'original'],
    ]);
    expect(base).toBe('GET&http%3A%2F%2Fphotos.example.net%2Fphotos&file%3Dvacation.jpg%26oauth_consumer_key%3Ddpf43f3p2l4k3l03'
      + '%26oauth_nonce%3DchapoH%26oauth_signature_method%3DHMAC-SHA1%26oauth_timestamp%3D137131202%26oauth_token%3Dnnch734d00sl2jdk'
      + '%26oauth_version%3D1.0%26size%3Doriginal');
    // The RFC signs without oauth_version; the same request without it gives the published signature.
    const rfc = signatureBaseString('GET', new URL('http://photos.example.net/photos?file=vacation.jpg&size=original'), [
      ['oauth_consumer_key', 'dpf43f3p2l4k3l03'], ['oauth_token', 'nnch734d00sl2jdk'], ['oauth_signature_method', 'HMAC-SHA1'],
      ['oauth_timestamp', '137131202'], ['oauth_nonce', 'chapoH'], ['file', 'vacation.jpg'], ['size', 'original'],
    ]);
    expect(hmacSha1Signature(rfc, 'kd94hf93k423kf44', 'pfkkdhi9sl3r4s00')).toBe('MdpQcU8iPSUjWoN/UDMsK2sui9I=');
  });

  it('matches the widely used "Creating a signature" example with a form body', () => {
    const header = oauth1Header({
      method: 'POST', url: 'https://api.twitter.com/1.1/statuses/update.json?include_entities=true',
      client: { key: 'xvz1evFS4wEEPTGEFPHBog', secret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw' },
      token: { token: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb', secret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE' },
      form: { status: 'Hello Ladies + Gentlemen, a signed OAuth request!' },
      nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg', timestamp: 1318622958,
    });
    expect(header).toContain('oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"');
    expect(header).toContain('oauth_token="370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb"');
    // Query and form values are signed but never copied into the header.
    expect(header).not.toContain('include_entities');
    expect(header).not.toContain('status');
  });

  it('encodes as RFC 3986 and normalizes the base URI', () => {
    expect(percentEncode("Ladies + Gentlemen!*'()~._-")).toBe('Ladies%20%2B%20Gentlemen%21%2A%27%28%29~._-');
    expect(percentEncode('Привет')).toBe('%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82');
    expect(baseStringUri(new URL('HTTPS://Upload.SmugMug.com:443/'))).toBe('https://upload.smugmug.com/');
    expect(baseStringUri(new URL('http://example.com:8080/r?x=1#f'))).toBe('http://example.com:8080/r');
  });

  it('signs every request afresh', () => {
    const input = { method: 'POST', url: 'https://upload.smugmug.com/', client: { key: 'k', secret: 's' }, token: { token: 't', secret: 'ts' } };
    expect(oauth1Header(input)).not.toBe(oauth1Header(input));
  });
});

describe('SmugMug limits', () => {
  it('takes the documented video types, 3 GB and 20 minutes, and refuses WebM', () => {
    expect(smugmugFileProblem('SMUGMUG', 'mp4', 2_999_999_999, 1200)).toBeNull();
    expect(smugmugFileProblem('SMUGMUG', 'mov', 10, 10)).toBeNull();
    expect(smugmugFileProblem('SMUGMUG', 'webm', 10, 10)).toMatchObject({ code: 'smugmug_video_format' });
    expect(smugmugFileProblem('SMUGMUG', 'mp4', 3_000_000_001, 10)).toMatchObject({ code: 'smugmug_video_too_large', extra: { maxBytes: 3_000_000_000 } });
    expect(smugmugFileProblem('SMUGMUG', 'mp4', 10, 1201)).toMatchObject({ code: 'video_duration' });
    expect(smugmugFileProblem('SMUGMUG', 'jpg', 500 * 1024 * 1024 + 1, null)).toMatchObject({ code: 'smugmug_video_too_large' });
    expect(smugmugFileProblem('TUMBLR', 'webm', 10, 10)).toBeNull();
  });

  it('keeps the caption within 2000 characters', () => {
    expect(smugmugTextProblem('SMUGMUG', 'я'.repeat(2000))).toBeNull();
    expect(smugmugTextProblem('SMUGMUG', 'я'.repeat(2001))).toMatchObject({ code: 'caption_too_long', extra: { platform: 'smugmug', max: 2000 } });
    expect(smugmugTextProblem('VIBER', 'я'.repeat(2001))).toBeNull();
  });

  it('sends header text as one line of UTF-8 bytes', () => {
    const header = smugmugHeaderText('Закат\r\n\r\nна\tморе 🌅');
    expect(Buffer.from(header, 'latin1').toString('utf8')).toBe('Закат на море 🌅');
    expect([...header].every(ch => ch.charCodeAt(0) <= 0xff)).toBe(true);
    expect(() => new Headers({ 'X-Smug-Title': header })).not.toThrow();
  });
});
