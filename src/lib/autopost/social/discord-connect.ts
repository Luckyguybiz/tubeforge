/**
 * Phone app: POST /api/v1/mobile/discord/connect { webhookUrl, timezone? }.
 * The URL is checked with Discord (Get Webhook with Token), then stored sealed in the Account row like a token.
 * The channel is the webhook's text channel, named after the webhook.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { assertPlanRoom } from '../billing/entitlement';
import { listMobileChannels } from '../present';
import { AutopostError, afterReconnect } from '../service';
import { discordChannelId, discordEnabled } from './config';
import { failureNote } from './failure-note';
import { DISCORD_PROVIDER, sealDiscordWebhook } from './discord-delivery';
import { DiscordApiError, discordAvatarUrl, parseDiscordWebhookUrl, readDiscordWebhook } from './discord-webhook';

const log = createLogger('autopost-discord-connect');
const Input = z.object({ webhookUrl: z.string().max(300), timezone: z.string().refine(isValidTimeZone).default('UTC') }).strict();

class ChannelTaken extends Error {
  constructor() { super('channel_taken'); this.name = 'ChannelTaken'; }
}

export async function connectDiscordRoute(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!discordEnabled(auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const hook = parseDiscordWebhookUrl(body.data.webhookUrl);
  if (!hook) return fail(400, 'discord_webhook_invalid', 'Paste the webhook URL from the Discord channel settings (Integrations, Webhooks)');

  let info;
  try { info = await readDiscordWebhook(hook); }
  catch (error) {
    // The note keeps the step and status only: the URL holds the webhook token.
    log.warn('Discord webhook check failed', { reason: failureNote(error) });
    if (error instanceof DiscordApiError && error.status !== 429 && error.status >= 400 && error.status < 500) {
      return fail(400, 'discord_webhook_invalid', 'Discord does not know this webhook. Copy the URL again from the channel settings.');
    }
    return fail(502, 'discord_webhook_unreachable', 'Discord did not answer. Try again in a minute.');
  }

  const id = discordChannelId(info.channelId);
  const access_token = sealDiscordWebhook(auth.userId, id, { id: hook.id, token: hook.token, channelId: info.channelId, guildId: info.guildId });
  try {
    await db.$transaction(async tx => {
      const key = { provider_providerAccountId: { provider: DISCORD_PROVIDER, providerAccountId: id } };
      const [existing, account] = await Promise.all([
        tx.channel.findUnique({ where: { id }, select: { userId: true } }),
        tx.account.findUnique({ where: key, select: { userId: true } }),
      ]);
      if ((existing && existing.userId !== auth.userId) || (account && account.userId !== auth.userId)) throw new ChannelTaken();
      if (!existing) await assertPlanRoom(auth.userId, 'channels', 1, tx);
      const thumbnail = discordAvatarUrl(info);
      await tx.channel.upsert({ where: { id },
        create: { id, userId: auth.userId, title: info.name, thumbnail, platform: 'DISCORD' },
        update: { title: info.name, thumbnail },
      });
      // A new webhook for the same channel replaces the stored one.
      await tx.account.upsert({ where: key,
        create: { userId: auth.userId, type: 'oauth', provider: DISCORD_PROVIDER, providerAccountId: id, access_token, token_type: 'webhook' },
        update: { access_token, token_type: 'webhook' },
      });
      await tx.autopostChannel.upsert({ where: { channelId: id },
        create: { channelId: id, timezone: body.data.timezone }, update: { connectionLostAt: null },
      });
      await tx.auditLog.create({ data: { userId: auth.userId, action: 'autopost.discord.connect', target: id,
        metadata: { apiKeyId: auth.apiKeyId, webhookId: hook.id } } });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof ChannelTaken) return fail(409, 'channel_taken', 'This Discord channel is connected to another account');
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message, error.extra);
    log.warn('Discord channel could not be saved', { reason: failureNote(error) });
    return fail(500, 'server_error', 'The channel could not be saved. Try again.');
  }
  await afterReconnect(id).catch(() => undefined);
  const channel = (await listMobileChannels(auth.userId)).find(c => c.id === id);
  return ok({ channel });
}
