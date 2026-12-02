// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { newMeter, xCreatePost, xHasLink, xMediaStatus, xPostUrl, xRefusal, xRequest, xTextProblem, xUploadVideo, xWeightedLength,
  X_CHUNK_BYTES, type XSession } from '@/lib/autopost/social/x-post';
import { failureNote } from '@/lib/autopost/social/failure-note';

const MEDIA = '1880028106020515840';
const session = (fetcher: ReturnType<typeof vi.fn>, renew: XSession['renew'] = null): XSession =>
  ({ token: 'at-0', meter: newMeter(), renew, fetcher: fetcher as unknown as typeof fetch });
const problem = (status: number, body: object, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/problem+json', ...headers } });

describe('X weighted text length', () => {
  it('counts like twitter-text: Latin and Cyrillic 1, CJK and emoji 2, links 23, NFC', () => {
    expect(xWeightedLength('Hello, world! 👋')).toBe(16);
    expect(xWeightedLength('a'.repeat(280))).toBe(280);
    expect(xWeightedLength('Привет, мир')).toBe(11);
    expect(xWeightedLength('日本語')).toBe(6);
    expect(xWeightedLength('👨‍👩‍👧‍👦')).toBe(2);
    expect(xWeightedLength('🙋🏽 🇰🇿')).toBe(5);
    expect(xWeightedLength('café')).toBe(4);
    // Typographic quotes and dashes are in the light ranges.
    expect(xWeightedLength('“ok”‐')).toBe(5);
  });

  it('counts every link as 23 and keeps trailing punctuation outside it', () => {
    expect(xWeightedLength('see https://example.com/very/long/path/that/goes/on/and/on')).toBe(4 + 23);
    expect(xWeightedLength('link: https://tubeforge.co.')).toBe(6 + 23 + 1);
    // A bare domain is a link for X; it counts at least 23.
    expect(xWeightedLength('tubeforge.co')).toBe(23);
    expect(xWeightedLength('mail me@tubeforge.co')).toBe(8 + 12);
    expect(xHasLink('Morning routine')).toBe(false);
    expect(xHasLink('More at https://tubeforge.co')).toBe(true);
  });

  it('checks the title and description together against 280', () => {
    // "T" + blank line + 277 characters = 280.
    expect(xTextProblem('T', 'x'.repeat(277))).toBe(false);
    expect(xTextProblem('T', 'x'.repeat(278))).toBe(true);
    expect(xTextProblem('T', '日'.repeat(139))).toBe(true);
    expect(xTextProblem('T', '日'.repeat(138))).toBe(false);
  });
});

describe('X media upload and post requests', () => {
  it('initializes, appends 5 MB segments in order and finalizes, counting each billable request', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { id: MEDIA, media_key: '13_' + MEDIA, expires_after_secs: 86400 } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json({ data: { id: MEDIA, media_key: '13_' + MEDIA, size: 12_000_000, expires_after_secs: 86400,
        processing_info: { state: 'pending', check_after_secs: 7 } } }));
    const s = session(fetcher);
    const video = new Blob([new Uint8Array(12_000_000)], { type: 'video/mp4' });
    const result = await xUploadVideo(s, video, 'video/mp4');
    expect(result).toMatchObject({ mediaId: MEDIA, processing: { state: 'pending', checkAfterSecs: 7 } });
    expect(result.expiresAt).toBeGreaterThan(Date.now() + 86_000_000);

    const calls = fetcher.mock.calls as [string, RequestInit][];
    expect(calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
      'POST https://api.x.com/2/media/upload/initialize',
      `POST https://api.x.com/2/media/upload/${MEDIA}/append`,
      `POST https://api.x.com/2/media/upload/${MEDIA}/append`,
      `POST https://api.x.com/2/media/upload/${MEDIA}/append`,
      `POST https://api.x.com/2/media/upload/${MEDIA}/finalize`,
    ]);
    for (const [, init] of calls) expect(init.headers).toMatchObject({ Authorization: 'Bearer at-0' });
    // The v2 routes take a JSON initialize body, never command=INIT.
    expect(calls[0][1].headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ media_type: 'video/mp4', total_bytes: 12_000_000, media_category: 'tweet_video' });
    const segments = calls.slice(1, 4).map(([, init]) => init.body as FormData);
    expect(segments.map(f => [...f.keys()])).toEqual([['segment_index', 'media'], ['segment_index', 'media'], ['segment_index', 'media']]);
    expect(segments.map(f => f.get('segment_index'))).toEqual(['0', '1', '2']);
    expect(segments.map(f => (f.get('media') as File).size)).toEqual([X_CHUNK_BYTES, X_CHUNK_BYTES, 2_000_000]);
    expect(calls[4][1].body).toBeUndefined();
    expect(s.meter).toEqual({ media: 5, create: 0, read: 0 });
  });

  it('reads the processing state with command=STATUS and passes on check_after_secs', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ data: { id: MEDIA,
      processing_info: { state: 'in_progress', check_after_secs: 10, progress_percent: 40 } } }));
    const s = session(fetcher);
    expect(await xMediaStatus(s, MEDIA)).toEqual({ state: 'in_progress', checkAfterSecs: 10 });
    expect(fetcher.mock.calls[0][0]).toBe(`https://api.x.com/2/media/upload?command=STATUS&media_id=${MEDIA}`);
    expect((fetcher.mock.calls[0][1] as RequestInit).method).toBe('GET');
    expect(s.meter.media).toBe(1);
  });

  it('creates the post with the text and the media id', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ data: { id: '1445880548472328192', text: 'Morning routine' } }, { status: 201 }));
    const s = session(fetcher);
    expect(await xCreatePost(s, 'Morning routine', MEDIA)).toBe('1445880548472328192');
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.x.com/2/tweets');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer at-0' });
    expect(JSON.parse(String(init.body))).toEqual({ text: 'Morning routine', media: { media_ids: [MEDIA] } });
    expect(s.meter).toEqual({ media: 0, create: 1, read: 0 });
    expect(xPostUrl('@tubeforge', '1445880548472328192')).toBe('https://x.com/tubeforge/status/1445880548472328192');
    expect(xPostUrl(null, '1')).toBe('https://x.com/i/web/status/1');
  });

  it('renews a refused token once and sends the same request again', async () => {
    const renew = vi.fn(async () => 'at-1');
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(Response.json({ data: { id: '5', text: 't' } }));
    const s = session(fetcher, renew);
    expect(await xCreatePost(s, 't', MEDIA)).toBe('5');
    expect(renew).toHaveBeenCalledTimes(1);
    expect((fetcher.mock.calls as [string, RequestInit][]).map(([, init]) => (init.headers as Record<string, string>).Authorization))
      .toEqual(['Bearer at-0', 'Bearer at-1']);
    // Both requests reached X, so both are counted.
    expect(s.meter.create).toBe(2);

    const twice = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    await expect(xRequest(session(twice, async () => 'at-1'), 'create', '/2/tweets', 'https://api.x.com/2/tweets', { method: 'POST', timeout: 1000 }))
      .rejects.toMatchObject({ status: 401 });
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it('classifies refusals without keeping their text', async () => {
    const at = (r: Response) => xRefusal(r, '/2/tweets');
    expect(await at(problem(402, { title: 'CreditsDepleted', detail: 'Your enrolled account 123 does not have any credits', type: 'https://api.x.com/2/problems/credits' })))
      .toMatchObject({ status: 402, refusal: 'credits' });
    expect(await at(problem(403, { title: 'Client Forbidden', reason: 'client-not-enrolled', type: 'https://api.x.com/2/problems/client-forbidden' })))
      .toMatchObject({ refusal: 'credits' });
    expect(await at(problem(429, { title: 'Usage cap exceeded', type: 'https://api.x.com/2/problems/usage-capped' })))
      .toMatchObject({ refusal: 'credits' });
    expect(await at(problem(429, { title: 'Too Many Requests', type: 'about:blank' }, { 'x-rate-limit-reset': '1767225600' })))
      .toMatchObject({ refusal: 'rate_limit', retryAt: 1767225600000 });
    const duplicate = await at(problem(403, { detail: 'You are not allowed to create a Tweet with duplicate content.', type: 'about:blank', title: 'Forbidden' }));
    expect(duplicate).toMatchObject({ refusal: 'duplicate' });
    expect(await at(problem(403, { detail: 'This user is not allowed to post a video longer than 20 minutes.', title: 'Forbidden', type: 'about:blank' })))
      .toMatchObject({ refusal: 'video_too_long' });
    expect(await at(problem(400, { detail: 'secret at-0 text', title: 'Invalid Request' }))).toMatchObject({ status: 400, refusal: null });
    expect(failureNote(duplicate)).toBe('X /2/tweets returned HTTP 403 (duplicate)');
    expect(duplicate.message).not.toContain('duplicate content');
  });
});
