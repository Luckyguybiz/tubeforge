// @vitest-environment node
import { mkdtempSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

const m = vi.hoisted(() => ({ findFirst: vi.fn(), file: '', row: null as { id: string; access_token: string | null } | null }));
vi.mock('@/server/db', () => ({ db: { account: { findFirst: m.findFirst } } }));
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file, probeVideoSeconds: async () => null }));

const { advanceDiscordDelivery, discordDeliveryError, sealDiscordWebhook } = await import('@/lib/autopost/social/discord-delivery');
const { DiscordApiError } = await import('@/lib/autopost/social/discord-webhook');

const ID = '1187654321098765432';
const TOKEN = 'Ab_cD-' + 'x'.repeat(62);
const CHANNEL_ID = '1187654321098765000';
const GUILD = '1187654321098760000';
const CHANNEL = 'discord:' + CHANNEL_ID;
const EXECUTE = `https://discord.com/api/v10/webhooks/${ID}/${TOKEN}?wait=true`;
const MiB = 1024 * 1024;
const message = (id = '1187654321098765999') => Response.json({ id, channel_id: CHANNEL_ID, content: 'x', attachments: [] });

const job = (title = 'Morning routine', description: string | null = 'Day one @everyone') =>
  ({ userId: 'owner', channelId: CHANNEL, videoUrl: 'https://tubeforge.co/media/v.mov', title, description });
type Tools = Parameters<typeof advanceDiscordDelivery>[3];
function run(initial: Partial<Delivery> = {}, tools?: Tools) {
  let state = { platform: 'discord', stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = { ...next }; stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j = job()) => advanceDiscordDelivery(state, j, save, tools) };
}
let fetcher: ReturnType<typeof vi.fn>;
let dir: string;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  dir = mkdtempSync(join(tmpdir(), 'discord-'));
  m.file = join(dir, 'v.mov');
  writeFileSync(m.file, 'video-bytes');
  m.row = { id: 'acc', access_token: sealDiscordWebhook('owner', CHANNEL, { id: ID, token: TOKEN, channelId: CHANNEL_ID, guildId: GUILD }) };
  m.findFirst.mockImplementation(async () => m.row && { ...m.row });
  fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('scheduled delivery to a Discord channel webhook', () => {
  it('saves the step, then posts the caption and the video in one multipart request with mentions disabled', async () => {
    fetcher.mockResolvedValueOnce(message());
    const d = run();
    await d.step();
    expect(d.stages).toEqual(['publishing', 'published']);
    expect(d.state).toMatchObject({ stage: 'published', remoteId: '1187654321098765999',
      externalUrl: `https://discord.com/channels/${GUILD}/${CHANNEL_ID}/1187654321098765999` });

    const [[url, init]] = fetcher.mock.calls as [string, RequestInit][];
    expect(url).toBe(EXECUTE);
    expect(init.method).toBe('POST');
    const body = init.body as FormData;
    expect([...body.keys()]).toEqual(['payload_json', 'files[0]']);
    expect(JSON.parse(body.get('payload_json') as string)).toEqual({
      content: 'Morning routine\n\nDay one @everyone',
      allowed_mentions: { parse: [] },
      attachments: [{ id: 0, filename: 'video.mov' }],
    });
    const file = body.get('files[0]') as File;
    expect(file.name).toBe('video.mov');
    expect(file.type).toBe('video/quicktime');
    expect(await file.text()).toBe('video-bytes');
  });

  it('refuses a caption over 2000 characters before anything is saved or sent', async () => {
    const d = run();
    await expect(d.step(job('Title', 'x'.repeat(2000)))).rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long' });
    expect(d.save).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('never resends a message whose answer was lost', async () => {
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed'));
    const d = run();
    await expect(d.step()).rejects.toMatchObject({ code: 'network', uncertain: true, providerCode: 'unknown_delivery' });
    expect(d.state.stage).toBe('publishing');
    await expect(d.step()).rejects.toMatchObject({ uncertain: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('retries later after a rate limit and asks for a new URL when the webhook is gone', async () => {
    fetcher.mockResolvedValueOnce(Response.json({ message: 'You are being rate limited.', retry_after: 1.5, global: false }, { status: 429 }));
    const limited = run();
    await expect(limited.step()).rejects.toMatchObject({ code: 'quota', retryable: true, uncertain: false, providerCode: 'discord_rate_limit' });
    expect(limited.state.stage).toBe('new');

    fetcher.mockResolvedValueOnce(Response.json({ message: 'Unknown Webhook', code: 10015 }, { status: 404 }));
    const gone = run();
    await expect(gone.step()).rejects.toMatchObject({ code: 'auth', retryable: false, providerCode: 'discord_webhook_gone' });
    expect(gone.state.stage).toBe('new');
  });

  it('classifies Discord answers', () => {
    const e = (status: number, code: number | null = null) => discordDeliveryError(new DiscordApiError(status, code, 'POST /webhooks'));
    expect(e(429)).toMatchObject({ code: 'quota', retryable: true, providerCode: 'discord_rate_limit' });
    expect(e(404, 10015)).toMatchObject({ code: 'auth', providerCode: 'discord_webhook_gone' });
    expect(e(401, 50027)).toMatchObject({ code: 'auth', providerCode: 'discord_webhook_gone' });
    expect(e(413)).toMatchObject({ code: 'rejected', providerCode: 'discord_file_too_large' });
    expect(e(400, 40005)).toMatchObject({ code: 'rejected', providerCode: 'discord_file_too_large' });
    expect(e(400, 50035)).toMatchObject({ code: 'rejected', uncertain: false, providerCode: 'discord_400_50035' });
    expect(e(500)).toMatchObject({ code: 'network', uncertain: true });
    expect(e(502)).toMatchObject({ uncertain: true });
    expect(new DiscordApiError(400, 50035, 'POST /webhooks').message).toBe('Discord POST /webhooks returned HTTP 400 (50035)');
  });

  it('re-encodes a file over the limit, sends the smaller copy and removes it', async () => {
    truncateSync(m.file, 25 * MiB);
    const out = join(dir, 'fitted.mp4');
    writeFileSync(out, 'small-mp4');
    const cleanup = vi.fn(async () => undefined);
    const transcode = vi.fn(async () => ({ path: out, size: 9, cleanup }));
    fetcher.mockResolvedValueOnce(message());
    const d = run({}, { probe: async () => 60, transcode });
    await d.step();
    expect(transcode).toHaveBeenCalledWith(m.file, expect.objectContaining({ action: 'transcode' }));
    const body = fetcher.mock.calls[0][1].body as FormData;
    const file = body.get('files[0]') as File;
    expect(file.name).toBe('video.mp4');
    expect(await file.text()).toBe('small-mp4');
    expect(JSON.parse(body.get('payload_json') as string).attachments).toEqual([{ id: 0, filename: 'video.mp4' }]);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(d.state.stage).toBe('published');
  });

  it('fails with discord_file_too_large when the video is too long or the copy still does not fit', async () => {
    truncateSync(m.file, 25 * MiB);
    const transcode = vi.fn();
    const long = run({}, { probe: async () => 240, transcode });
    await expect(long.step()).rejects.toMatchObject({ code: 'rejected', retryable: false, providerCode: 'discord_file_too_large' });
    expect(transcode).not.toHaveBeenCalled();

    const cleanup = vi.fn(async () => undefined);
    const stillBig = run({}, { probe: async () => 120, transcode: vi.fn(async () => ({ path: m.file, size: 21 * MiB, cleanup })) });
    await expect(stillBig.step()).rejects.toMatchObject({ providerCode: 'discord_file_too_large' });
    expect(cleanup).toHaveBeenCalledTimes(1);

    const broken = run({}, { probe: async () => 120, transcode: vi.fn(async () => { throw new Error('ffmpeg exited 1'); }) });
    await expect(broken.step()).rejects.toMatchObject({ providerCode: 'discord_transcode_failed' });
    expect(fetcher).not.toHaveBeenCalled();
    for (const d of [long, stillBig, broken]) expect(d.save).not.toHaveBeenCalled();
  });

  it('refuses a disconnected channel or a closed network before sending', async () => {
    m.row = null;
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    m.row = { id: 'acc', access_token: 'soc1.broken' };
    await expect(run().step()).rejects.toMatchObject({ code: 'auth' });
    vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
    await expect(run().step()).rejects.toMatchObject({ code: 'auth', providerCode: 'client_changed' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
