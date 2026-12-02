// @vitest-environment node
/** Server addresses typed for Misskey and Pixelfed: validation, SSRF refusals and the request limits. */
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('node:dns/promises', () => ({ lookup: m.lookup }));

const { assertPublicHost, instanceHost, instanceRequest, limitedRequest, MAX_RESPONSE_BYTES, multipartBody, uploadDeadlineMs,
  withInstanceBudget } = await import('@/lib/autopost/social/instance-net');

let server: Server | null = null;
async function serve(handler: Parameters<typeof createServer>[1]) {
  server = createServer(handler);
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
  return new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api`);
}
const send = httpRequest as unknown as Parameters<typeof limitedRequest>[0];

beforeEach(() => { vi.resetAllMocks(); });
afterEach(async () => {
  server?.closeAllConnections();
  await new Promise(resolve => server ? server.close(resolve) : resolve(undefined));
  server = null;
});

describe('typed server addresses', () => {
  it('accepts a domain name with or without https:// and a trailing slash, in any case', () => {
    expect(instanceHost('misskey.io')).toBe('misskey.io');
    expect(instanceHost('  https://Pixelfed.Social/ ')).toBe('pixelfed.social');
    expect(instanceHost('mk.example-host.co.uk')).toBe('mk.example-host.co.uk');
    // International names become their ASCII form.
    expect(instanceHost('мисски.рф')).toMatch(/^xn--[a-z0-9-]+\.xn--p1ai$/);
  });

  it('refuses http, ports, paths, user info, IP addresses, single labels and private names', () => {
    for (const raw of [
      'http://misskey.io', 'misskey.io:8443', 'https://misskey.io:443', 'misskey.io/path', 'misskey.io?x=1', 'misskey.io#a',
      'user@misskey.io', '@me@misskey.io', '127.0.0.1', '10.0.0.5', '[::1]', '::1', '0x7f.1', '127.1', '2130706433',
      'localhost', 'misskey', 'printer.local', 'db.internal', 'x.localhost', 'a.onion', 'home.arpa', 'tubeforge.co',
      'api.tubeforge.co', 'misskey.io.', '-bad.example.com', 'a..b.com', '', '   ', 'a'.repeat(250) + '.com',
    ]) expect(instanceHost(raw), raw).toBeNull();
    expect(instanceHost(42)).toBeNull();
  });

  it('refuses names that resolve to private, loopback, link-local or metadata addresses', async () => {
    for (const address of [['127.0.0.1', 4], ['10.1.2.3', 4], ['169.254.169.254', 4], ['192.168.1.1', 4], ['100.64.0.1', 4],
      ['::1', 6], ['fd00::1', 6], ['::ffff:127.0.0.1', 6]] as const) {
      m.lookup.mockResolvedValueOnce([{ address: '8.8.8.8', family: 4 }, { address: address[0], family: address[1] }]);
      await expect(assertPublicHost('evil.example.com')).rejects.toMatchObject({ reason: 'instance_invalid' });
    }
    m.lookup.mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }, { address: '2606:2800:220:1::1', family: 6 }]);
    await expect(assertPublicHost('misskey.io')).resolves.toBeUndefined();
    m.lookup.mockRejectedValueOnce(Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }));
    await expect(assertPublicHost('nothing.example.com')).rejects.toMatchObject({ reason: 'instance_not_found' });
  });

  it('never sends a request to an address that did not pass validation', async () => {
    await expect(instanceRequest('127.0.0.1', '/api/meta')).rejects.toThrow('Unsafe instance address');
    await expect(instanceRequest('misskey.io', '//evil.example/x')).rejects.toThrow('Unsafe instance address');
    await expect(instanceRequest('Misskey.io', '/api/meta')).rejects.toThrow('Unsafe instance address');
  });
});

describe('request limits', () => {
  it('reads a normal JSON answer', async () => {
    const url = await serve((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end('{"ok":true}'); });
    const answer = await limitedRequest(send, url, { method: 'POST', body: '{}' });
    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.body.toString())).toEqual({ ok: true });
  });

  it('gives up on a server that trickles bytes, at the wall-clock deadline', async () => {
    const url = await serve((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const drip = setInterval(() => res.write(' '), 20);
      res.on('close', () => clearInterval(drip));
    });
    const started = Date.now();
    await expect(limitedRequest(send, url, { deadlineMs: 300 })).rejects.toThrow('deadline');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('gives up when the whole sign-in step runs out of its budget', async () => {
    const url = await serve((_req, res) => {
      res.writeHead(200);
      const drip = setInterval(() => res.write(' '), 20);
      res.on('close', () => clearInterval(drip));
    });
    const started = Date.now();
    // Each request alone could run 25 seconds; the step has 400 ms in all.
    await expect(withInstanceBudget(400, async () => {
      await limitedRequest(send, url).catch(() => undefined);
      return limitedRequest(send, url);
    })).rejects.toThrow(/deadline|budget/);
    expect(Date.now() - started).toBeLessThan(2000);
    await expect(withInstanceBudget(50, () => new Promise(() => undefined))).rejects.toThrow('budget');
  });

  it('refuses an answer over 1 MB, announced or streamed', async () => {
    const big = Buffer.alloc(MAX_RESPONSE_BYTES + 10, 'a');
    let url = await serve((_req, res) => { res.writeHead(200, { 'Content-Length': String(big.length) }); res.end(big); });
    await expect(limitedRequest(send, url)).rejects.toThrow('too large');
    await new Promise(resolve => server!.close(resolve));
    url = await serve((_req, res) => {
      res.writeHead(200);
      let sent = 0;
      const push = () => { while (sent < 3 * MAX_RESPONSE_BYTES && res.write(Buffer.alloc(64 * 1024, 'b'))) sent += 64 * 1024; };
      res.on('drain', push);
      push();
    });
    await expect(limitedRequest(send, url, { maxBytes: 10 * MAX_RESPONSE_BYTES })).rejects.toThrow('too large');
  });

  it('streams an upload body and gives uploads a budget that grows with the size', async () => {
    let received = '';
    const url = await serve((req, res) => { req.on('data', c => { received += c; }); req.on('end', () => res.end('{"id":"f1"}')); });
    const form = multipartBody({ name: 'video.mp4', isSensitive: 'false' },
      { field: 'file', filename: 'video.mp4', blob: new Blob(['video-bytes'], { type: 'video/mp4' }) });
    await limitedRequest(send, url, { method: 'POST', body: form.blob, headers: { 'Content-Type': form.contentType } });
    // Fields come before the file: Misskey reads only those.
    expect(received.indexOf('name="name"')).toBeLessThan(received.indexOf('name="file"'));
    expect(received).toContain('Content-Type: video/mp4\r\n\r\nvideo-bytes\r\n');
    expect(uploadDeadlineMs(0)).toBe(120_000);
    expect(uploadDeadlineMs(100_000_000)).toBe(360_000);
    expect(uploadDeadlineMs(50_000_000_000)).toBe(3_600_000);
  });
});
