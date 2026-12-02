// @vitest-environment node
import { createHmac } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const dns = vi.hoisted(() => ({ address: '10.0.0.5', family: 4 }));
vi.mock('node:dns', () => ({
  lookup: (_host: string, _options: unknown, callback: (error: Error | null, addresses: unknown) => void) =>
    callback(null, [{ address: dns.address, family: dns.family }]),
}));

const { ghostHttps, ghostPostHtml, ghostToken, multipart, parseGhostAdminKey, parseGhostSiteUrl, uploadGhostMedia, createGhostPost } =
  await import('@/lib/autopost/social/ghost-api');
const { ghostChannelId } = await import('@/lib/autopost/social/config');

const KEY = { id: '6489f2b1c0ffee0012345678', secret: 'ab'.repeat(32) };

describe('Ghost site address', () => {
  it('keeps the site and an optional subdirectory, cut back from a pasted admin address', () => {
    expect(parseGhostSiteUrl('https://Notes.Example.com')?.href).toBe('https://notes.example.com/');
    expect(parseGhostSiteUrl('notes.example.com/blog')?.href).toBe('https://notes.example.com/blog/');
    expect(parseGhostSiteUrl('https://notes.example.com/blog/ghost/#/settings/integrations')?.href).toBe('https://notes.example.com/blog/');
    expect(ghostChannelId(parseGhostSiteUrl('https://notes.example.com/Blog/')!)).toBe('ghost:notes.example.com/blog');
    expect(ghostChannelId(parseGhostSiteUrl('https://notes.ghost.io')!)).toBe('ghost:notes.ghost.io');
  });

  it('refuses anything that could reach a private or unexpected place', () => {
    for (const bad of ['http://notes.example.com', 'https://10.0.0.5', 'https://169.254.169.254/latest', 'https://[fd00::1]',
      'https://localhost', 'https://db.internal', 'https://notes.example.com:444', 'https://a:b@notes.example.com',
      'https://notes.example.com/?q=1', 'javascript:alert(1)', 'https://notes.example.com/a%2fb/', 'x'.repeat(301), 42, null]) {
      expect(parseGhostSiteUrl(bad), String(bad)).toBeNull();
    }
  });

  it('never connects to a name that resolves to a private address', async () => {
    for (const [address, family] of [['10.0.0.5', 4], ['127.0.0.1', 4], ['::1', 6], ['::ffff:192.168.1.10', 6], ['169.254.169.254', 4]] as const) {
      dns.address = address;
      dns.family = family;
      await expect(ghostHttps(new URL('https://notes.example.com/ghost/api/admin/site/'), { method: 'GET', headers: {}, timeoutMs: 5_000 }))
        .rejects.toMatchObject({ code: 'EBLOCKED' });
    }
    await expect(ghostHttps(new URL('https://127.0.0.1/ghost/'), { method: 'GET', headers: {}, timeoutMs: 5_000 }))
      .rejects.toThrow('Unsafe Ghost address');
  });
});

describe('Ghost Admin API key and token', () => {
  it('accepts only id:secret in lowercase hex', () => {
    expect(parseGhostAdminKey(` ${KEY.id}:${KEY.secret} `)).toEqual(KEY);
    for (const bad of [`${KEY.id}${KEY.secret}`, `${KEY.id}:${KEY.secret}0`, `${KEY.id.slice(1)}:${KEY.secret}`, `${KEY.id}:${'g'.repeat(64)}`, 1]) {
      expect(parseGhostAdminKey(bad)).toBeNull();
    }
  });

  it('signs an HS256 JWT with the hex-decoded secret, kid = key id, aud /admin/ and five minutes of life', () => {
    const now = Date.UTC(2026, 11, 2, 10, 0, 0);
    const token = ghostToken(KEY, now);
    const [head, body, signature] = token.split('.');
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({ alg: 'HS256', typ: 'JWT', kid: KEY.id });
    expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toEqual({ iat: now / 1000, exp: now / 1000 + 300, aud: '/admin/' });
    expect(signature).toBe(createHmac('sha256', Buffer.from(KEY.secret, 'hex')).update(`${head}.${body}`).digest('base64url'));
    expect(signature).not.toBe(createHmac('sha256', KEY.secret).update(`${head}.${body}`).digest('base64url'));
  });
});

describe('Ghost post requests', () => {
  it('builds the post body as escaped paragraphs and a Koenig video card', () => {
    const html = ghostPostHtml('Line <b>one</b>\nstill one\n\n"Two" & more', { url: 'https://notes.ghost.io/content/media/v.mp4', thumbnail: 'https://notes.ghost.io/content/media/v_thumb.jpg' });
    expect(html).toBe('<p>Line &lt;b&gt;one&lt;/b&gt;<br>still one</p>\n<p>&quot;Two&quot; &amp; more</p>\n'
      + '<figure class="kg-card kg-video-card" data-kg-thumbnail="https://notes.ghost.io/content/media/v_thumb.jpg"><div class="kg-video-container">'
      + '<video src="https://notes.ghost.io/content/media/v.mp4" poster="https://notes.ghost.io/content/media/v_thumb.jpg" controls playsinline preload="metadata"></video></div></figure>');
    expect(ghostPostHtml(null, { url: 'https://s.example/v.mp4', thumbnail: null })).not.toContain('<p>');
  });

  it('streams the upload as multipart with an exact length and reads the uploaded addresses', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ghost-'));
    writeFileSync(join(dir, 'v.mp4'), 'video-bytes');
    writeFileSync(join(dir, 't.jpg'), 'jpg');
    const body = multipart([{ name: 'file', file: { path: join(dir, 'v.mp4'), size: 11, filename: 'video.mp4', type: 'video/mp4' } },
      { name: 'thumbnail', file: { path: join(dir, 't.jpg'), size: 3, filename: 'thumbnail.jpg', type: 'image/jpeg' } }], 'BOUND');
    const text = body.parts.map(p => Buffer.isBuffer(p) ? p.toString() : p.path.endsWith('v.mp4') ? 'video-bytes' : 'jpg').join('');
    expect(Buffer.byteLength(text)).toBe(body.length);
    expect(text).toContain('Content-Disposition: form-data; name="file"; filename="video.mp4"\r\nContent-Type: video/mp4\r\n\r\nvideo-bytes\r\n');
    expect(text.endsWith('--BOUND--\r\n')).toBe(true);
    expect(body.type).toBe('multipart/form-data; boundary=BOUND');

    const send = vi.fn(async () => ({ status: 201, headers: {}, body: Buffer.from(JSON.stringify({ media: [{
      url: 'https://notes.ghost.io/content/media/2026/12/video.mp4', thumbnail_url: 'https://notes.ghost.io/content/media/2026/12/video_thumb.jpg', ref: null }] })) }));
    const base = parseGhostSiteUrl('https://notes.ghost.io')!;
    const uploaded = await uploadGhostMedia(base, KEY, { path: join(dir, 'v.mp4'), size: 11, filename: 'video.mp4', type: 'video/mp4' }, null, send);
    expect(uploaded).toEqual({ url: 'https://notes.ghost.io/content/media/2026/12/video.mp4', thumbnail: 'https://notes.ghost.io/content/media/2026/12/video_thumb.jpg' });
    const [[url, init]] = send.mock.calls as unknown as [URL, { method: string; headers: Record<string, string> }][];
    expect(url.href).toBe('https://notes.ghost.io/ghost/api/admin/media/upload/');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toMatch(/^Ghost /);

    send.mockResolvedValueOnce({ status: 201, headers: {}, body: Buffer.from(JSON.stringify({ posts: [{ id: '6489f2b1c0ffee00aaaaaaaa',
      url: 'https://notes.example.com/morning-routine/', status: 'published' }] })) });
    expect(await createGhostPost(base, KEY, { title: 'Morning routine', html: '<p>x</p>' }, send))
      .toEqual({ id: '6489f2b1c0ffee00aaaaaaaa', url: 'https://notes.example.com/morning-routine/' });
    const created = send.mock.calls[1] as unknown as [URL, { body: { parts: Buffer[] } }];
    expect(created[0].href).toBe('https://notes.ghost.io/ghost/api/admin/posts/?source=html');
    expect(JSON.parse(created[1].body.parts[0].toString())).toEqual({ posts: [{ title: 'Morning routine', html: '<p>x</p>', status: 'published' }] });
  });
});
