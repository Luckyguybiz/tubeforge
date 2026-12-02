// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

type Row = { id: string; access_token: string | null; refresh_token: string | null; expires_at: number | null; scope: string | null };
const m = vi.hoisted(() => ({
  row: null as Row | null, findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), lock: vi.fn(), jobs: vi.fn(), file: '',
  aspect: { width: 1080, height: 1920 } as { width: number; height: number } | null,
}));
vi.mock('@/server/db', () => {
  const account = { findFirst: m.findFirst, findMany: m.findMany, update: m.update };
  const tx = { account, $queryRaw: m.lock };
  return { db: { account, uploadJob: { findMany: m.jobs }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock('@/lib/autopost/service', () => ({ AUTOPOST_REF: 'autopost-app' }));
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));
vi.mock('@/lib/autopost/social/bluesky-video', () => ({ videoAspect: async () => m.aspect }));

const { advanceBloggerDelivery, bloggerError, revokeBloggerGrant } = await import('@/lib/autopost/social/blogger-delivery');
const { bloggerLabels, bloggerPostBody } = await import('@/lib/autopost/social/blogger-post');
const { BloggerApiError } = await import('@/lib/autopost/social/blogger-oauth');
const { openToken, sealToken } = await import('@/lib/autopost/social/security');

const SCOPE = 'https://www.googleapis.com/auth/blogger';
const BLOG = '2399953';
const CHANNEL = 'blogger:' + BLOG;
const CONTEXT = 'owner:blogger:' + CHANNEL;
const POSTS = `https://www.googleapis.com/blogger/v3/blogs/${BLOG}/posts/`;
const TOKEN = 'https://oauth2.googleapis.com/token';
const THUMB = 'https://tubeforge.co/api/v1/mobile/media/owner/abc.jpg?s=sig';
const created = (id = '8120000000000000001') => Response.json({ kind: 'blogger#post', id, url: `https://cooking.blogspot.com/2026/12/morning.html`,
  title: 'Morning routine' });
const refused = (status: number, reason?: string) =>
  Response.json({ error: { code: status, message: 'refused rt-0', errors: reason ? [{ reason, domain: 'usageLimits' }] : [] } }, { status });
const renewed = (n: number) => Response.json({ access_token: 'at-' + n, expires_in: 3599, scope: SCOPE, token_type: 'Bearer' });

const job = (patch: object = {}) => ({ id: 'job-b', userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mp4',
  thumbnailUrl: THUMB, title: 'Morning routine #shorts', description: 'Day one https://example.com/a?b=1&c=2\n\nSee you <b>#Tomorrow</b>',
  tags: ['vlog', 'Shorts'], metadata: { autopost: { size: 1234567, ext: 'mp4' }, social: { platform: 'blogger', stage: 'new' } },
  createdAt: new Date('2026-12-02T08:00:00Z'), ...patch });
function run(initial: Partial<Delivery> = {}) {
  let state = { platform: 'blogger', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j = job()) => advanceBloggerDelivery(state, j as never, save) };
}
let fetcher: ReturnType<typeof vi.fn>;
const calls = (url: string) => (fetcher.mock.calls as [string, RequestInit][]).filter(([u]) => u === url);
const sent = (i = 0) => JSON.parse(String(calls(POSTS)[i][1].body));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_BLOGGER_CLIENT_ID', 'blogger-client');
  vi.stubEnv('AUTOPOST_BLOGGER_CLIENT_SECRET', 'blogger-secret');
  const dir = mkdtempSync(join(tmpdir(), 'blogger-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.aspect = { width: 1080, height: 1920 };
  m.row = { id: 'acc', access_token: sealToken('at-0', CONTEXT + ':access'), refresh_token: sealToken('rt-0', CONTEXT + ':refresh'),
    expires_at: Math.floor(Date.now() / 1000) + 3000, scope: SCOPE };
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  m.update.mockImplementation(async ({ data }: { data: Partial<Row> }) => { m.row = { ...m.row!, ...data }; });
  m.jobs.mockResolvedValue([]);
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Blogger post body', () => {
  it('embeds the YouTube player of the same video, then the description as escaped paragraphs', () => {
    const body = bloggerPostBody({ title: ' Morning <routine> ', description: 'Line one\n\nVisit https://example.com/x?a=1&b=2 now',
      tags: ['vlog'], video: { kind: 'youtube', videoId: 'dQw4w9WgXcQ', portrait: true }, thumbnailUrl: THUMB });
    expect(body).toEqual({
      kind: 'blogger#post',
      title: 'Morning <routine>',
      content: '<div style="text-align:center"><iframe width="315" height="560" src="https://www.youtube.com/embed/dQw4w9WgXcQ" '
        + 'title="Morning &#60;routine&#62;" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" '
        + 'referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>'
        + '<p>Line one</p><p>Visit <a href="https://example.com/x?a=1&#38;b=2">https://example.com/x?a=1&#38;b=2</a> now</p>',
      labels: ['vlog'],
    });
  });

  it('links the frame to the post on another network, or shows the frame alone', () => {
    const linked = bloggerPostBody({ title: 'T', description: null, video: { kind: 'link', url: 'https://www.tiktok.com/@me/video/1' }, thumbnailUrl: THUMB });
    expect(linked.content).toBe(`<p style="text-align:center"><a href="https://www.tiktok.com/@me/video/1"><img src="${THUMB.replace('&', '&#38;')}" alt="T" style="max-width:100%"></a></p>`
      + '<p><a href="https://www.tiktok.com/@me/video/1">https://www.tiktok.com/@me/video/1</a></p>');
    expect(bloggerPostBody({ title: 'T', description: 'D', video: null, thumbnailUrl: THUMB }).content)
      .toBe(`<p style="text-align:center"><img src="${THUMB}" alt="T" style="max-width:100%"></p><p>D</p>`);
    // Nothing but a title: the title becomes the body so the post is never empty.
    expect(bloggerPostBody({ title: 'Only title', description: '', video: null, thumbnailUrl: null })).toEqual({
      kind: 'blogger#post', title: 'Only title', content: '<p>Only title</p>' });
    // Not an https address: never put into an attribute.
    expect(bloggerPostBody({ title: 'T', description: 'D', video: { kind: 'link', url: 'javascript:alert(1)' }, thumbnailUrl: 'http://x/y.jpg' }).content).toBe('<p>D</p>');
  });

  it('keeps labels within 20 and 200 characters in all', () => {
    expect(bloggerLabels('Go #one #Two, and #one again', ['three', 'Two'])).toEqual(['one', 'Two', 'three']);
    expect(bloggerLabels('', Array.from({ length: 30 }, (_, i) => 'tag' + i))).toHaveLength(20);
    const long = bloggerLabels('', ['a'.repeat(120), 'b'.repeat(78), 'c', 'd']);
    expect(long).toEqual(['a'.repeat(120), 'b'.repeat(78)]);
    expect(long.join(',').length).toBeLessThanOrEqual(200);
  });
});

describe('scheduled delivery to Blogger', () => {
  it('saves the step, then creates one post with the frame when the video is nowhere else', async () => {
    fetcher.mockResolvedValueOnce(created());
    const d = run();
    await d.step();
    expect(d.stages).toEqual(['publishing', 'published']);
    expect(d.state).toMatchObject({ stage: 'published', remoteId: '8120000000000000001',
      externalUrl: 'https://cooking.blogspot.com/2026/12/morning.html' });
    const [[url, init]] = calls(POSTS);
    expect(url).toBe(POSTS);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer at-0', 'Content-Type': 'application/json' });
    expect(sent()).toEqual({
      kind: 'blogger#post', title: 'Morning routine #shorts',
      content: `<p style="text-align:center"><img src="${THUMB}" alt="Morning routine #shorts" style="max-width:100%"></p>`
        + '<p>Day one <a href="https://example.com/a?b=1&#38;c=2">https://example.com/a?b=1&#38;c=2</a></p>'
        + '<p>See you &#60;b&#62;#Tomorrow&#60;/b&#62;</p>',
      labels: ['shorts', 'vlog'],
    });
    // The same file is looked up by size and container among the owner's other app posts.
    expect(m.jobs.mock.calls[0][0].where).toMatchObject({ userId: 'owner', consumerRef: 'autopost-app', id: { not: 'job-b' },
      targetPlatform: { not: 'BLOGGER' }, AND: [{ metadata: { path: ['autopost', 'size'], equals: 1234567 } },
        { metadata: { path: ['autopost', 'ext'], equals: 'mp4' } }] });
  });

  it('embeds the public YouTube video of the same file, sized for a vertical video', async () => {
    m.jobs.mockResolvedValue([
      { status: 'COMPLETED', targetPlatform: 'TIKTOK', youtubeVideoId: null, privacyStatus: 'public', scheduledAt: null,
        metadata: { social: { platform: 'tiktok', stage: 'published', externalUrl: 'https://www.tiktok.com/@me/video/1' } } },
      { status: 'COMPLETED', targetPlatform: 'YOUTUBE', youtubeVideoId: 'dQw4w9WgXcQ', privacyStatus: 'unlisted', scheduledAt: null, metadata: {} },
    ]);
    fetcher.mockResolvedValueOnce(created());
    await run().step();
    expect(sent().content).toContain('<iframe width="315" height="560" src="https://www.youtube.com/embed/dQw4w9WgXcQ"');
    expect(sent().content).not.toContain('tiktok');
  });

  it('skips a private YouTube video and links the post on another network instead', async () => {
    m.jobs.mockResolvedValue([
      { status: 'COMPLETED', targetPlatform: 'YOUTUBE', youtubeVideoId: 'dQw4w9WgXcQ', privacyStatus: 'private', scheduledAt: null, metadata: {} },
      { status: 'COMPLETED', targetPlatform: 'X', youtubeVideoId: null, privacyStatus: 'public', scheduledAt: null,
        metadata: { social: { platform: 'x', stage: 'published', externalUrl: 'https://x.com/me/status/19' } } },
    ]);
    fetcher.mockResolvedValueOnce(created());
    await run().step();
    expect(sent().content).toContain('<a href="https://x.com/me/status/19"><img');
    expect(sent().content).not.toContain('youtube');
  });

  it('waits up to two hours for the same video due on another network, then posts with the frame', async () => {
    m.jobs.mockResolvedValue([{ status: 'UPLOADING', targetPlatform: 'YOUTUBE', youtubeVideoId: null, privacyStatus: 'public',
      scheduledAt: new Date(), metadata: {} }]);
    const d = run();
    await d.step();
    expect(d.state.stage).toBe('new');
    expect(Date.parse(d.state.nextCheckAt!)).toBeGreaterThan(Date.now() + 4 * 60_000);
    expect(d.state.waitingSince).toBeTruthy();
    expect(calls(POSTS)).toHaveLength(0);

    // Two hours later the post goes out without waiting more.
    const late = run({ waitingSince: new Date(Date.now() - 2 * 3600_000 - 1000).toISOString() });
    fetcher.mockResolvedValueOnce(created());
    await late.step();
    expect(late.state.stage).toBe('published');
    expect(late.state.nextCheckAt).toBeUndefined();
  });

  it('does not wait for a post of the same file scheduled later', async () => {
    m.jobs.mockResolvedValue([{ status: 'QUEUED', targetPlatform: 'YOUTUBE', youtubeVideoId: null, privacyStatus: 'public',
      scheduledAt: new Date(Date.now() + 86_400_000), metadata: {} }]);
    fetcher.mockResolvedValueOnce(created());
    await run().step();
    expect(calls(POSTS)).toHaveLength(1);
  });

  it('never resends a request whose answer was lost', async () => {
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'network', uncertain: true, providerCode: 'unknown_delivery' });
    expect(d.state.stage).toBe('publishing');
    await expect(d.step()).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('treats a 2xx answer without a readable post id as delivered but unknown', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ kind: 'blogger#post' }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ uncertain: true });
    expect(d.state.stage).toBe('publishing');
  });

  it('renews a refused access token once, keeping the refresh token Google did not replace', async () => {
    fetcher.mockResolvedValueOnce(refused(401)).mockResolvedValueOnce(renewed(1)).mockResolvedValueOnce(created('42'));
    const d = run();
    await d.step();
    expect(d.state).toMatchObject({ stage: 'published', remoteId: '42' });
    expect(d.stages).toEqual(['publishing', 'new', 'publishing', 'published']);
    expect(calls(POSTS).map(([, init]) => (init.headers as Record<string, string>).Authorization)).toEqual(['Bearer at-0', 'Bearer at-1']);
    expect(m.lock).toHaveBeenCalledTimes(1);
    expect(openToken(m.row!.access_token!, CONTEXT + ':access')).toBe('at-1');
    expect(openToken(m.row!.refresh_token!, CONTEXT + ':refresh')).toBe('rt-0');
  });

  it('asks for a reconnect after a second 401, with nothing left in flight', async () => {
    fetcher.mockResolvedValueOnce(refused(401)).mockResolvedValueOnce(renewed(1)).mockResolvedValueOnce(refused(401));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'auth', uncertain: false });
    expect(d.state.stage).toBe('new');
    expect(calls(POSTS)).toHaveLength(2);
  });

  it('asks for a reconnect when Google refuses the refresh token (invalid_grant)', async () => {
    m.row!.expires_at = Math.floor(Date.now() / 1000) + 60;
    fetcher.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'auth' });
    expect(calls(POSTS)).toHaveLength(0);
    expect(d.save).not.toHaveBeenCalled();
  });

  it('renews a token that expires soon before posting', async () => {
    m.row!.expires_at = Math.floor(Date.now() / 1000) + 120;
    fetcher.mockResolvedValueOnce(renewed(5)).mockResolvedValueOnce(created('7'));
    await run().step();
    expect((calls(POSTS)[0][1].headers as Record<string, string>).Authorization).toBe('Bearer at-5');
    expect(calls(TOKEN)).toHaveLength(1);
  });

  it('maps rate limits and daily limits to log-safe failures and starts over', async () => {
    fetcher.mockResolvedValueOnce(refused(403, 'rateLimitExceeded'));
    const limited = run();
    await expect(limited.step()).rejects.toMatchObject({ code: 'quota', retryable: true, uncertain: false, providerCode: 'blogger_rate_limit' });
    expect(limited.state.stage).toBe('new');

    fetcher.mockResolvedValueOnce(refused(403, 'dailyLimitExceeded'));
    const daily = run();
    await expect(daily.step()).rejects.toMatchObject({ code: 'rejected', retryable: false, providerCode: 'blogger_daily_limit' });
    expect(daily.state.stage).toBe('new');
  });

  it('classifies Google answers', () => {
    const e = (status: number, reason: string | null = null) => bloggerError(new BloggerApiError(status, reason, '/blogs/posts'));
    expect(e(401)).toMatchObject({ code: 'auth' });
    expect(e(429)).toMatchObject({ code: 'quota', retryable: true, providerCode: 'blogger_rate_limit' });
    expect(e(403, 'userRateLimitExceeded')).toMatchObject({ code: 'quota', retryable: true });
    expect(e(403, 'quotaExceeded')).toMatchObject({ code: 'rejected', providerCode: 'blogger_daily_limit' });
    expect(e(403, 'insufficientPermissions')).toMatchObject({ code: 'auth' });
    expect(e(403, 'forbidden')).toMatchObject({ code: 'rejected', retryable: false, uncertain: false, providerCode: 'blogger_403_forbidden' });
    expect(e(404, 'notFound')).toMatchObject({ code: 'rejected', providerCode: 'blogger_404_notFound' });
    expect(e(400)).toMatchObject({ code: 'rejected', providerCode: 'blogger_400' });
    expect(e(500, 'backendError')).toMatchObject({ code: 'network', retryable: false, uncertain: true });
    expect(e(503)).toMatchObject({ uncertain: true });
    expect(new BloggerApiError(403, 'forbidden', '/blogs/posts').message).toBe('Blogger /blogs/posts returned HTTP 403 (forbidden)');
    // Reasons that are not plain identifiers are dropped from the message.
    expect(new BloggerApiError(400, 'bad <script>', '/blogs/posts').message).toBe('Blogger /blogs/posts returned HTTP 400');
  });

  it('refuses a lost grant, a changed client and a malformed blog before sending', async () => {
    m.row = null;
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    m.row = { id: 'acc', access_token: 'x', refresh_token: 'y', expires_at: 0, scope: 'https://www.googleapis.com/auth/blogger.readonly' };
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    vi.stubEnv('AUTOPOST_BLOGGER_CLIENT_SECRET', '');
    await expect(run().step()).rejects.toMatchObject({ code: 'auth', providerCode: 'client_changed' });
    await expect(run().step(job({ channelId: 'blogger:abc' }))).rejects.toMatchObject({ providerCode: 'invalid_blog' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('disconnecting a blog', () => {
  const sealed = (channel: string, token: string) => sealToken(token, `owner:blogger:${channel}:refresh`);
  it('keeps the shared grant while another blog uses it, and revokes it with the last one', async () => {
    m.findMany.mockResolvedValueOnce([{ providerAccountId: 'blogger:77', refresh_token: sealed('blogger:77', 'rt-0') }]);
    expect(await revokeBloggerGrant('owner', CHANNEL, { refresh_token: sealed(CHANNEL, 'rt-0') })).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();

    m.findMany.mockResolvedValueOnce([{ providerAccountId: 'blogger:77', refresh_token: sealed('blogger:77', 'rt-other') }]);
    fetcher.mockResolvedValueOnce(new Response('', { status: 200 }));
    expect(await revokeBloggerGrant('owner', CHANNEL, { refresh_token: sealed(CHANNEL, 'rt-0') })).toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/revoke');
    expect(String((fetcher.mock.calls[0][1] as RequestInit).body)).toBe('token=rt-0');
  });
});
