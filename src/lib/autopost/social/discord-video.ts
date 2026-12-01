/**
 * Fitting a video under the Discord webhook upload limit. A file within the limit is sent as it is; a longer one is
 * re-encoded once to H.264/AAC at the bitrate that fits, up to DISCORD_TRANSCODE_SECONDS. Beyond that the picture
 * would be too poor to publish, so the post fails with discord_file_too_large.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DISCORD_FILE_BYTES } from './discord-webhook';

export const DISCORD_TRANSCODE_SECONDS = 180;
/** Room for the MP4 container and bitrate overshoot of a single pass. */
const BUDGET = 0.9;
const MIN_VIDEO_KBPS = 250;

export type DiscordPlan =
  | { action: 'send' }
  | { action: 'transcode'; videoKbps: number; audioKbps: number; longSide: number }
  | { action: 'too_large' };

/** What to do with a file of `size` bytes lasting `seconds`. */
export function discordPlan(size: number, seconds: number | null, limit = DISCORD_FILE_BYTES): DiscordPlan {
  if (size <= limit) return { action: 'send' };
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0 || seconds > DISCORD_TRANSCODE_SECONDS) return { action: 'too_large' };
  const totalKbps = Math.floor(limit * BUDGET * 8 / seconds / 1000);
  const audioKbps = totalKbps >= 800 ? 128 : 64;
  const videoKbps = totalKbps - audioKbps;
  if (videoKbps < MIN_VIDEO_KBPS) return { action: 'too_large' };
  // Fewer pixels at lower bitrates keep the picture clean: 1080p, 720p or 480p on the long side.
  const longSide = videoKbps >= 3000 ? 1920 : videoKbps >= 1200 ? 1280 : 854;
  return { action: 'transcode', videoKbps, audioKbps, longSide };
}

/** ffmpeg arguments: one pass, capped bitrate, the long side scaled down (never up) to an even size. */
export function discordFfmpegArgs(input: string, output: string, plan: Extract<DiscordPlan, { action: 'transcode' }>): string[] {
  const scale = `scale='trunc(min(1,${plan.longSide}/max(iw,ih))*iw/2)*2':'trunc(min(1,${plan.longSide}/max(iw,ih))*ih/2)*2'`;
  return ['-v', 'error', '-nostdin', '-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-vf', scale,
    '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
    '-b:v', `${plan.videoKbps}k`, '-maxrate', `${plan.videoKbps}k`, '-bufsize', `${plan.videoKbps * 2}k`,
    '-c:a', 'aac', '-b:a', `${plan.audioKbps}k`, '-ac', '2', '-movflags', '+faststart', '-f', 'mp4', output];
}

const run = promisify(execFile);

/** Re-encodes into a private temporary folder; the caller removes it with `cleanup` whatever happens. */
export async function transcodeForDiscord(input: string, plan: Extract<DiscordPlan, { action: 'transcode' }>) {
  const dir = await mkdtemp(join(tmpdir(), 'autopost-discord-'));
  const cleanup = () => rm(dir, { recursive: true, force: true }).catch(() => undefined);
  const output = join(dir, 'video.mp4');
  try {
    await run('ffmpeg', discordFfmpegArgs(input, output, plan), { timeout: 8 * 60_000, maxBuffer: 1024 * 1024 });
    return { path: output, size: (await stat(output)).size, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
