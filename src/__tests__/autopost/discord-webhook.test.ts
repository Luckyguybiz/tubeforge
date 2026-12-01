// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { discordMessageUrl, discordPayload, discordWebhookUrl, parseDiscordWebhookUrl, readDiscordWebhook,
  DISCORD_FILE_BYTES } from '@/lib/autopost/social/discord-webhook';
import { discordFfmpegArgs, discordPlan } from '@/lib/autopost/social/discord-video';
import { failureNote } from '@/lib/autopost/social/failure-note';

const ID = '1187654321098765432';
const TOKEN = 'Ab_cD-' + 'x'.repeat(62);
const MiB = 1024 * 1024;

describe('Discord webhook URLs', () => {
  it.each([
    `https://discord.com/api/webhooks/${ID}/${TOKEN}`,
    `https://discordapp.com/api/webhooks/${ID}/${TOKEN}`,
    `https://ptb.discord.com/api/webhooks/${ID}/${TOKEN}`,
    `https://canary.discord.com/api/webhooks/${ID}/${TOKEN}`,
    `https://canary.discordapp.com/api/v10/webhooks/${ID}/${TOKEN}/`,
    `  https://DISCORD.com/api/v9/webhooks/${ID}/${TOKEN}  `,
  ])('accepts %s', (url) => {
    expect(parseDiscordWebhookUrl(url)).toEqual({ id: ID, token: TOKEN });
  });

  it.each([
    ['plain http', `http://discord.com/api/webhooks/${ID}/${TOKEN}`],
    ['another host', `https://evil.example/api/webhooks/${ID}/${TOKEN}`],
    ['a look-alike host', `https://discord.com.evil.example/api/webhooks/${ID}/${TOKEN}`],
    ['a sub-domain that is not ptb or canary', `https://media.discord.com/api/webhooks/${ID}/${TOKEN}`],
    ['an IP address', `https://162.159.135.232/api/webhooks/${ID}/${TOKEN}`],
    ['a local address', `https://localhost/api/webhooks/${ID}/${TOKEN}`],
    ['a port', `https://discord.com:8443/api/webhooks/${ID}/${TOKEN}`],
    ['credentials', `https://user:pw@discord.com/api/webhooks/${ID}/${TOKEN}`],
    ['a query', `https://discord.com/api/webhooks/${ID}/${TOKEN}?thread_id=1`],
    ['a fragment', `https://discord.com/api/webhooks/${ID}/${TOKEN}#x`],
    ['another API route', `https://discord.com/api/channels/${ID}/${TOKEN}`],
    ['a path escape', `https://discord.com/api/webhooks/${ID}/../../users/@me`],
    ['an extra segment', `https://discord.com/api/webhooks/${ID}/${TOKEN}/slack`],
    ['a non-numeric id', `https://discord.com/api/webhooks/abc/${TOKEN}`],
    ['a short token', `https://discord.com/api/webhooks/${ID}/short`],
    ['an encoded host trick', `https://discord.com%2eevil.example/api/webhooks/${ID}/${TOKEN}`],
    ['another scheme', `javascript://discord.com/api/webhooks/${ID}/${TOKEN}`],
    ['no URL', 'hello'],
  ])('rejects %s', (_case, url) => {
    expect(parseDiscordWebhookUrl(url)).toBeNull();
  });

  it('always calls discord.com, whatever host the pasted URL named', async () => {
    const hook = parseDiscordWebhookUrl(`https://canary.discordapp.com/api/webhooks/${ID}/${TOKEN}`)!;
    expect(discordWebhookUrl(hook)).toBe(`https://discord.com/api/v10/webhooks/${ID}/${TOKEN}`);
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ id: ID, type: 1, name: 'Clips', channel_id: '1187654321098765000',
      guild_id: '1187654321098760000', avatar: null, token: TOKEN }));
    expect(await readDiscordWebhook(hook, fetcher)).toEqual({ id: ID, name: 'Clips', channelId: '1187654321098765000',
      guildId: '1187654321098760000', avatar: null });
    expect(fetcher.mock.calls[0][0]).toBe(`https://discord.com/api/v10/webhooks/${ID}/${TOKEN}`);
    expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
  });

  it('refuses a channel follower webhook and keeps the token out of error notes', async () => {
    const hook = { id: ID, token: TOKEN };
    const follower = vi.fn().mockResolvedValueOnce(Response.json({ id: ID, type: 2, channel_id: '1187654321098765000' }));
    await expect(readDiscordWebhook(hook, follower)).rejects.toMatchObject({ status: 400 });
    const gone = await readDiscordWebhook(hook, vi.fn().mockResolvedValueOnce(Response.json({ message: 'Unknown Webhook', code: 10015 }, { status: 404 })))
      .catch(e => e);
    expect(failureNote(gone)).toBe('Discord GET /webhooks returned HTTP 404 (10015)');
    expect(failureNote(new Error(`fetch to https://discord.com/api/v10/webhooks/${ID}/${TOKEN} failed`))).not.toContain(TOKEN);
  });

  it('suppresses every mention and names the attachment', () => {
    expect(discordPayload('Hi @everyone and <@&123>', 'video.mp4')).toEqual({ content: 'Hi @everyone and <@&123>',
      allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: 'video.mp4' }] });
  });

  it('links to the message only with a guild', () => {
    expect(discordMessageUrl('1187654321098760000', '1187654321098765000', '1187654321098765999'))
      .toBe('https://discord.com/channels/1187654321098760000/1187654321098765000/1187654321098765999');
    expect(discordMessageUrl(null, '1187654321098765000', '1187654321098765999')).toBeNull();
  });
});

describe('fitting a video under the Discord upload limit', () => {
  it('uses the documented 20 MiB default', () => {
    expect(DISCORD_FILE_BYTES).toBe(20 * MiB);
  });

  it('sends files within the limit as they are', () => {
    expect(discordPlan(20 * MiB, null)).toEqual({ action: 'send' });
    expect(discordPlan(5 * MiB, 600)).toEqual({ action: 'send' });
  });

  it('re-encodes larger videos up to 3 minutes at a bitrate that fits', () => {
    const short = discordPlan(80 * MiB, 30);
    expect(short).toMatchObject({ action: 'transcode', audioKbps: 128, longSide: 1920 });
    const long = discordPlan(300 * MiB, 180);
    expect(long).toMatchObject({ action: 'transcode', audioKbps: 128, longSide: 854 });
    for (const [plan, seconds] of [[short, 30], [long, 180]] as const) {
      if (plan.action !== 'transcode') throw new Error('expected transcode');
      // Audio plus video at the cap stay inside the limit.
      expect((plan.videoKbps + plan.audioKbps) * 1000 / 8 * seconds).toBeLessThan(DISCORD_FILE_BYTES);
    }
  });

  it('gives up on longer or unmeasured videos', () => {
    expect(discordPlan(80 * MiB, 181)).toEqual({ action: 'too_large' });
    expect(discordPlan(80 * MiB, null)).toEqual({ action: 'too_large' });
    expect(discordPlan(80 * MiB, Number.NaN)).toEqual({ action: 'too_large' });
  });

  it('builds one H.264/AAC pass with a capped bitrate that never upscales', () => {
    const args = discordFfmpegArgs('/in.mov', '/out/video.mp4', { action: 'transcode', videoKbps: 700, audioKbps: 128, longSide: 854 });
    expect(args).toEqual(expect.arrayContaining(['-c:v', 'libx264', '-c:a', 'aac', '-b:v', '700k', '-maxrate', '700k', '-bufsize', '1400k',
      '-b:a', '128k', '-movflags', '+faststart']));
    expect(args[args.indexOf('-i') + 1]).toBe('/in.mov');
    expect(args.at(-1)).toBe('/out/video.mp4');
    expect(args[args.indexOf('-vf') + 1]).toContain('min(1,854/max(iw,ih))');
  });
});
