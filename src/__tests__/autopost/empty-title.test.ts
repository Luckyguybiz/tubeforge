// @vitest-environment node
/**
 * Meta, LinkedIn, X and TikTok forbid prefilled captions, so the studio leaves the title empty. Only YouTube needs a
 * title; every other network takes the post without one, and its delivery never sends an empty title field.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ transaction: vi.fn(), platform: 'X' }));
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/server/db', () => ({ db: {
  channel: { findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => ({ id: where.id, userId: where.userId, platform: m.platform })) },
  account: { findFirst: vi.fn(async () => null) },
  $transaction: m.transaction,
} }));
vi.mock('@/lib/autopost/social/grant-client', () => ({ channelGrantFromOtherApp: vi.fn(async () => false) }));
vi.mock('@/lib/autopost/social/new-post', () => ({ prepareSocialPost: vi.fn(async () => null) }));

const { checkTitle, createVideo } = await import('@/lib/autopost/service');
const { postHeadline, socialCaption } = await import('@/lib/autopost/social/caption');
const { bloggerPostBody } = await import('@/lib/autopost/social/blogger-post');
const { wordpressPostFields } = await import('@/lib/autopost/social/wordpress-delivery');
const { vkVideoText } = await import('@/lib/autopost/social/vk-delivery');
const { PinterestVideo } = await import('@/lib/autopost/social/pinterest-video');
const { littleText } = await import('@/lib/autopost/social/linkedin-video');
const { xPostText } = await import('@/lib/autopost/social/x-post');
const { nostrNote } = await import('@/lib/autopost/social/nostr-delivery');
const { peertubeText } = await import('@/lib/autopost/social/peertube-api');
const { lemmyText } = await import('@/lib/autopost/social/lemmy-api');

type NewVideo = Parameters<typeof createVideo>[2];
const post = (over: Partial<NewVideo> = {}): NewVideo => ({
  channelId: 'channel-1', title: '', description: 'Morning routine\nDay one', fileId: 'f1', publishAt: 'auto', visibility: 'public',
  ext: 'mp4', size: 100_000, durationSec: 10, videoUrl: 'https://tubeforge.co/media/v.mp4', thumbnailUrl: null, ...over,
});
const passes = (platform: string, over: Partial<NewVideo> = {}) => {
  m.platform = platform;
  return expect(createVideo('u1', null, post(over))).rejects.toThrow('reached the create transaction');
};
const refuses = (platform: string, over: Partial<NewVideo>, code: string) => {
  m.platform = platform;
  return expect(createVideo('u1', null, post(over))).rejects.toMatchObject({ status: 400, code });
};

beforeEach(() => { m.transaction.mockRejectedValue(new Error('reached the create transaction')); });
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('scheduling a post without a title', () => {
  it('still requires a title of 1 to 100 characters for YouTube', async () => {
    await refuses('YOUTUBE', {}, 'title_empty');
    await refuses('YOUTUBE', { title: 'x'.repeat(101) }, 'title_long');
    expect(() => checkTitle('   ')).toThrow('Add a title');
    expect(checkTitle('   ', false)).toBe('');
  });

  it.each(['X', 'LINKEDIN', 'THREADS', 'BLUESKY', 'TELEGRAM', 'DISCORD', 'TUMBLR', 'VK', 'BLOGGER', 'WORDPRESS', 'MASTODON'])(
    'accepts %s without a title, with or without a description', async platform => {
      await passes(platform);
      await passes(platform, { description: '' });
    });

  it('names PeerTube and Lemmy posts from the first line of the description, which needs 3 characters', async () => {
    for (const platform of ['PEERTUBE', 'LEMMY']) {
      await passes(platform);
      await refuses(platform, { description: 'Hi\nmore text below' }, 'title_short');
      await refuses(platform, { description: '' }, 'title_short');
    }
  });

  it('asks for a title or a description for Ghost, whose posts need a title', async () => {
    await passes('GHOST');
    m.platform = 'GHOST';
    await expect(createVideo('u1', null, post({ description: '' }))).rejects.toMatchObject({ code: 'title_empty', extra: { platform: 'ghost' } });
  });
});

describe('postHeadline', () => {
  it('keeps the title and description when there is a title', () => {
    expect(postHeadline(' Launch ', ' Day one ')).toEqual({ title: 'Launch', description: 'Day one' });
  });
  it('takes the first non-empty line of the description as the title and keeps the rest as the body', () => {
    expect(postHeadline('', '\n  Morning routine \nDay one\n\nDay two')).toEqual({ title: 'Morning routine', description: 'Day one\n\nDay two' });
    expect(postHeadline('', 'Only line')).toEqual({ title: 'Only line', description: null });
    expect(postHeadline('', '')).toEqual({ title: '', description: null });
  });
  it('shortens a long first line and then keeps the whole description', () => {
    const line = 'word '.repeat(40).trim();
    const out = postHeadline('', line + '\nmore', 128);
    expect(Array.from(out.title)).toHaveLength(128);
    expect(out.title.endsWith('…')).toBe(true);
    expect(out.description).toBe(line + '\nmore');
  });
});

describe('deliveries without a title', () => {
  it('captions start with the description on caption networks (X, Threads, Bluesky, Telegram, Discord, Mastodon, LinkedIn)', () => {
    expect(socialCaption('', 'Day one')).toBe('Day one');
    expect(xPostText('', 'Day one')).toBe('Day one');
    expect(socialCaption('', '')).toBe('');
    expect(littleText(socialCaption('', 'Day #one (live)'))).toBe('Day {hashtag|\\#|one} \\(live\\)');
  });

  it('Pinterest: sends no title field instead of an empty one', async () => {
    const req = vi.fn().mockResolvedValueOnce(Response.json({ media_id: '12', media_type: 'video', status: 'succeeded' }))
      .mockResolvedValueOnce(Response.json({ id: '21', name: 'Demo', privacy: 'PUBLIC' }))
      .mockResolvedValueOnce(Response.json({ id: '44', board_id: '21' }));
    vi.stubGlobal('fetch', req);
    expect(await new PinterestVideo('fixture', 'boards:read,pins:write').createPin('12', { id: '21', privacy: 'PUBLIC' }, '  ', 'Day one')).toBe('44');
    const body = JSON.parse(req.mock.calls[2][1].body);
    expect(body).not.toHaveProperty('title');
    expect(body.description).toBe('Day one');
  });

  it('Blogger: the first line of the description is the post title, the rest the body', () => {
    const body = bloggerPostBody({ title: '', description: 'Morning routine\nDay one', video: null, thumbnailUrl: null });
    expect(body.title).toBe('Morning routine');
    expect(body.content).toBe('<p>Day one</p>');
    expect(bloggerPostBody({ title: 'Launch', description: 'Day one', video: null, thumbnailUrl: null }).title).toBe('Launch');
  });

  it('WordPress.com: the same, with tags from both', () => {
    const fields = wordpressPostFields({ title: '', description: 'Morning #routine\n\nDay one' }, '[embed]');
    expect(fields.title).toBe('Morning #routine');
    expect(fields.content).toBe('[embed]\n\n<p>Day one</p>');
    expect(fields.tags).toEqual(['routine']);
  });

  it('VK: the first line names the video, at most 128 characters', () => {
    expect(vkVideoText({ title: '', description: 'Morning routine\nDay one' })).toEqual({ title: 'Morning routine', description: 'Day one' });
    expect(Array.from(vkVideoText({ title: '', description: 'a'.repeat(300) }).title)).toHaveLength(128);
    expect(vkVideoText({ title: '', description: null })).toEqual({ title: '', description: null });
  });

  it('PeerTube and Lemmy: the first line is the name', () => {
    const headline = postHeadline('', 'Morning routine\nDay one');
    expect(peertubeText(headline.title, headline.description)).toEqual({ name: 'Morning routine', description: 'Day one' });
    expect(lemmyText(headline.title, headline.description)).toEqual({ name: 'Morning routine', body: 'Day one' });
  });

  it('Nostr: a note without text is the video link alone', () => {
    const note = nostrNote('', null, { url: 'https://media.example/v.mp4', sha256: 'a'.repeat(64), type: 'video/mp4', size: 10 }, 1);
    expect(note.content).toBe('https://media.example/v.mp4');
  });
});
