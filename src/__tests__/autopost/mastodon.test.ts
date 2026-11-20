// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MastodonClient } from '@/lib/autopost/social/mastodon';

const client = new MastodonClient('fixture');
afterEach(() => { vi.unstubAllGlobals(); });

describe('Mastodon delivery API', () => {
  it('uploads a clip, distinguishes processing from ready and verifies the posted attachment', async () => {
    const request = vi.fn().mockResolvedValueOnce(Response.json({ id: '10', url: null }, { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 206 }))
      .mockResolvedValueOnce(Response.json({ id: '10', url: 'https://example.org/video.mp4' }))
      .mockResolvedValueOnce(Response.json({ id: '20', visibility: 'private', media_attachments: [{ id: '10' }] }));
    vi.stubGlobal('fetch', request);
    expect(await client.upload(new Blob(['video'], { type: 'video/mp4' }), 'A demo clip')).toBe('10');
    expect(await client.ready('10')).toBe(false);
    expect(await client.ready('10')).toBe(true);
    expect(await client.publish('10', 'Demo', 'private', 'job-1')).toBe('20');
    const [, upload] = request.mock.calls[0];
    expect(upload.body.get('description')).toBe('A demo clip');
    expect(upload.body.get('file').type).toBe('video/mp4');
    const [url, options] = request.mock.calls[3];
    expect(url).toBe('https://mastodon.social/api/v1/statuses');
    expect(options.headers.get('Idempotency-Key')).toBe('job-1');
    expect(options.redirect).toBe('error');
    expect(JSON.parse(options.body)).toEqual({ status: 'Demo', visibility: 'private', media_ids: ['10'] });
  });

  it.each([{visibility:'public',media_attachments:[{id:'10'}]}, {visibility:'private',media_attachments:[]}])(
    'rejects a mismatched receipt', async receipt => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ id: '20', ...receipt })));
      await expect(client.publish('10', 'Demo', 'private', 'job-1')).rejects.toThrow('receipt');
    });

  it('surfaces a failed media conversion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 422 })));
    await expect(client.ready('10')).rejects.toThrow('422');
  });
});
