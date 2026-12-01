/**
 * Discord channel webhooks: the person pastes the webhook URL of a text channel; no OAuth app and no review.
 * https://docs.discord.com/developers/resources/webhook
 * The URL is a secret (anyone holding it can post), so it is stored sealed like a token and never logged.
 */
import { z } from 'zod';
import { SocialApiError } from './api';

/** Requests always go to this origin, whatever host the pasted URL named, so a URL can never point us elsewhere. */
export const DISCORD_API = 'https://discord.com/api/v10/';
const HOSTS = new Set(['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com', 'ptb.discordapp.com', 'canary.discordapp.com']);
const SNOWFLAKE = /^\d{15,22}$/;
const TOKEN = /^[A-Za-z0-9_-]{30,100}$/;
/** Message content: up to 2000 characters (Execute Webhook). */
export const DISCORD_CONTENT_LIMIT = 2000;
/**
 * Default upload limit per file, "20 MiB for all users" (https://docs.discord.com/developers/reference#uploading-files);
 * boosted servers allow more, but the webhook cannot tell us, so the default is the ceiling.
 */
export const DISCORD_FILE_BYTES = 20 * 1024 * 1024;

export interface DiscordWebhook { id: string; token: string }

/**
 * Accepts only https://(ptb.|canary.)discord(app).com/api[/vN]/webhooks/<id>/<token>, on the default port, without
 * credentials, query or fragment. Returns null for anything else.
 */
export function parseDiscordWebhookUrl(raw: unknown): DiscordWebhook | null {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port !== '' || url.search || url.hash) return null;
  if (!HOSTS.has(url.hostname.toLowerCase())) return null;
  const match = /^\/api(?:\/v\d{1,2})?\/webhooks\/([^/]+)\/([^/]+)\/?$/.exec(url.pathname);
  if (!match || !SNOWFLAKE.test(match[1]) || !TOKEN.test(match[2])) return null;
  return { id: match[1], token: match[2] };
}

export function discordWebhookUrl(hook: DiscordWebhook): string {
  if (!SNOWFLAKE.test(hook.id) || !TOKEN.test(hook.token)) throw new Error('Invalid Discord webhook');
  return `${DISCORD_API}webhooks/${hook.id}/${hook.token}`;
}

/** A definite HTTP answer from Discord. The message holds only the step, the status and Discord's numeric code. */
export class DiscordApiError extends Error {
  constructor(readonly status: number, readonly code: number | null, readonly step: string, readonly retryAfter: number | null = null) {
    super(`Discord ${step} returned HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'DiscordApiError';
  }
}

async function discordError(response: Response, step: string) {
  const body = await response.json().catch(() => null) as { code?: unknown; retry_after?: unknown } | null;
  const code = typeof body?.code === 'number' && Number.isInteger(body.code) ? body.code : null;
  const retryAfter = typeof body?.retry_after === 'number' && Number.isFinite(body.retry_after) ? body.retry_after : null;
  return new DiscordApiError(response.status, code, step, retryAfter);
}

const Webhook = z.object({
  id: z.string().regex(SNOWFLAKE), type: z.number().int(), name: z.string().max(200).nullable().optional(),
  channel_id: z.string().regex(SNOWFLAKE), guild_id: z.string().regex(SNOWFLAKE).nullable().optional(),
  avatar: z.string().regex(/^(a_)?[a-f0-9]{32}$/).nullable().optional(),
});
export type DiscordWebhookInfo = { id: string; name: string; channelId: string; guildId: string | null; avatar: string | null };

/** Get Webhook with Token: no authentication, answers with the webhook (name, channel_id, guild_id). */
export async function readDiscordWebhook(hook: DiscordWebhook, fetcher: typeof fetch = fetch): Promise<DiscordWebhookInfo> {
  const response = await fetcher(discordWebhookUrl(hook), { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw await discordError(response, 'GET /webhooks');
  const info = Webhook.parse(await response.json());
  // Type 1 is an incoming webhook, the only kind that can be executed with its token.
  if (info.id !== hook.id || info.type !== 1) throw new DiscordApiError(400, null, 'GET /webhooks');
  return { id: info.id, name: info.name?.trim().slice(0, 80) || 'Discord', channelId: info.channel_id, guildId: info.guild_id ?? null,
    avatar: info.avatar ?? null };
}

export function discordAvatarUrl(info: Pick<DiscordWebhookInfo, 'id' | 'avatar'>): string | null {
  return info.avatar ? `https://cdn.discordapp.com/avatars/${info.id}/${info.avatar}.png?size=128` : null;
}

/** Webhook messages parse user mentions by default; an empty list keeps @everyone, roles and users inert. */
export function discordPayload(content: string, filename: string) {
  return { content, allowed_mentions: { parse: [] as string[] }, attachments: [{ id: 0, filename }] };
}

const Message = z.object({ id: z.string().regex(SNOWFLAKE), channel_id: z.string().regex(SNOWFLAKE) }).passthrough();

/** Execute Webhook with wait=true: Discord answers with the saved message, so the post is confirmed. */
export async function sendDiscordVideo(hook: DiscordWebhook, content: string, video: Blob, filename: string,
  fetcher: typeof fetch = fetch) {
  const form = new FormData();
  form.append('payload_json', JSON.stringify(discordPayload(content, filename)));
  form.append('files[0]', video, filename);
  const response = await fetcher(discordWebhookUrl(hook) + '?wait=true', {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10 * 60_000), body: form,
  });
  if (!response.ok) throw await discordError(response, 'POST /webhooks');
  const message = Message.safeParse(await response.json().catch(() => null));
  // Saved, but the id is unreadable: the message exists and must not be sent again.
  if (!message.success) throw new SocialApiError('invalid_response', false, true, 'unknown_delivery');
  return { messageId: message.data.id, channelId: message.data.channel_id };
}

export function discordMessageUrl(guildId: string | null, channelId: string, messageId: string): string | null {
  if (!guildId || !SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(channelId) || !SNOWFLAKE.test(messageId)) return null;
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}
