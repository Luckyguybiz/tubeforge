// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MastodonClient } from '@/lib/autopost/social/mastodon';

const client = new MastodonClient('fixture');
function instance(limit = 5, types = ['video/mp4']) {
  return Response.json({ configuration: { media_attachments: { video_size_limit: limit, supported_mime_types: types } } });
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('Mastodon delivery API', () => {
  it('uploads a clip, distinguishes processing from ready and verifies the posted attachment', async () => {
    const request = vi.fn().mockResolvedValueOnce(instance()).mockResolvedValueOnce(Response.json({ id: '10', url: null }, { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 206 }))
      .mockResolvedValueOnce(Response.json({ id: '10', url: 'https://example.org/video.mp4' }))
      .mockResolvedValueOnce(Response.json({ id: '20', visibility: 'private', media_attachments: [{ id: '10' }] }));
    vi.stubGlobal('fetch', request);
    expect(await client.upload(new Blob(['video'], { type: 'video/mp4' }), 'A demo clip')).toBe('10');
    expect(await client.ready('10')).toBe(false);
    expect(await client.ready('10')).toBe(true);
    expect(await client.publish('10', 'Demo', 'private', 'job-1')).toBe('20');
    const [, upload] = request.mock.calls[1];
    expect(upload.body.get('description')).toBe('A demo clip');
    expect(upload.body.get('file').type).toBe('video/mp4');
    const [url, options] = request.mock.calls[4];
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

  it.each([['video/quicktime', 'video.mov'], ['video/webm', 'video.webm']])('preserves the %s filename', async (type, name) => {
    const request = vi.fn().mockResolvedValueOnce(instance(5, [type]))
      .mockResolvedValueOnce(Response.json({ id: '10', url: null }, { status: 202 }));
    vi.stubGlobal('fetch', request);
    await client.upload(new Blob(['video'], {type}), 'Demo');
    expect(request.mock.calls[0][1].headers).toBeUndefined();
    expect(request.mock.calls[1][1].body.get('file').name).toBe(name);
  });

  it.each([['123456', 'video/mp4'], ['v', 'video/webm'], ['', 'video/mp4']])(
    'does not send ineligible media', async (bytes, type) => {
      const request = vi.fn().mockResolvedValueOnce(instance());
      vi.stubGlobal('fetch', request);
      await expect(client.upload(new Blob([bytes], {type}), 'Demo')).rejects.toThrow();
      expect(request.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
    });
  it('submits the requested UTC instant and keeps the scheduling ID separate from a published post ID', async () => {
    const when = new Date(Date.now() + 3_600_000);
    const request = vi.fn().mockResolvedValue(Response.json({
      id: '54', scheduled_at: when.toISOString(), params: { visibility: 'private' }, media_attachments: [{ id: '10' }],
    }));
    vi.stubGlobal('fetch', request);
    expect(await client.schedule('10', 'Demo', 'private', 'job-1', when)).toEqual({scheduledId:'54',scheduledAt:when.toISOString()});
    expect(JSON.parse(request.mock.calls[0][1].body).scheduled_at).toBe(when.toISOString());
    expect(request.mock.calls[0][1].headers.get('Idempotency-Key')).toBe('job-1');
  });

  it('rejects past and imminent times before making a network request', async () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    for (const time of [new Date(0), new Date(Date.now()+240_000), new Date(NaN)]) {
      await expect(client.schedule('10', 'Demo', 'private', 'job-1', time)).rejects.toThrow('five minutes');
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('does not accept a different time or an immediate publication as a scheduling receipt', async () => {
    const when = new Date(Date.now() + 3_600_000);
    const request = vi.fn().mockResolvedValueOnce(Response.json({
      id: '54', scheduled_at: new Date(when.getTime()+60_000).toISOString(), params: {visibility:'private'}, media_attachments:[{id:'10'}],
    })).mockResolvedValueOnce(Response.json({id:'54',visibility:'private',media_attachments:[{id:'10'}]}));
    vi.stubGlobal('fetch', request);
    await expect(client.schedule('10','Demo','private','job-1',when)).rejects.toThrow('scheduling receipt');
    await expect(client.schedule('10','Demo','private','job-1',when)).rejects.toThrow();
  });

  it('surfaces a failed media conversion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 422 })));
    await expect(client.ready('10')).rejects.toThrow('422');
  });
});

it('only cancels a scheduled record and requires HTTP 200', async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(new Response(null, {status:404})).mockResolvedValueOnce(new Response(null, {status:202}));
  vi.stubGlobal('fetch', request);
  await client.cancelScheduled('42');
  expect(request).toHaveBeenCalledWith('https://mastodon.social/api/v1/scheduled_statuses/42', expect.objectContaining({method:'DELETE', redirect:'error'}));
  await expect(client.cancelScheduled('42')).rejects.toThrow('404');
  await expect(client.cancelScheduled('42')).rejects.toThrow('unconfirmed');
});
