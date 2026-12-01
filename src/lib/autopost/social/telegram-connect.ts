import { db } from '@/server/db';
import { assertPlanRoom } from '../billing/entitlement';
import { afterReconnect } from '../service';
import { telegramChannelKey, type TelegramChannel } from './telegram';
import { sealChannel, TELEGRAM_CHANNEL_PROVIDER } from './telegram-store';

export class TelegramChannelTaken extends Error {
  constructor() { super('channel_taken'); this.name = 'TelegramChannelTaken'; }
}

/**
 * Records a checked channel as an autopost channel with its own schedule.
 * The bot token is shared; the account row keeps who proved ownership.
 */
export async function saveTelegramChannel(input: {
  userId: string; ownerId: number; channel: TelegramChannel; botId: string; timezone: string;
  via: { apiKeyId: string } | { studio: true };
}) {
  const id = telegramChannelKey(input.channel.chatId);
  const access_token = sealChannel(input.userId, id, { ...input.channel, ownerId: input.ownerId });
  await db.$transaction(async tx => {
    const key = { provider_providerAccountId: { provider: TELEGRAM_CHANNEL_PROVIDER, providerAccountId: id } };
    const [existing, account] = await Promise.all([
      tx.channel.findUnique({ where: { id }, select: { userId: true } }),
      tx.account.findUnique({ where: key, select: { userId: true } }),
    ]);
    if ((existing && existing.userId !== input.userId) || (account && account.userId !== input.userId)) throw new TelegramChannelTaken();
    if (!existing) await assertPlanRoom(input.userId, 'channels', 1, tx);
    await tx.channel.upsert({ where: { id },
      create: { id, userId: input.userId, title: input.channel.title, thumbnail: null, platform: 'TELEGRAM' },
      update: { title: input.channel.title },
    });
    await tx.account.upsert({ where: key,
      create: { userId: input.userId, type: 'oauth', provider: TELEGRAM_CHANNEL_PROVIDER, providerAccountId: id, access_token, token_type: 'bot', session_state: input.botId },
      update: { access_token, session_state: input.botId },
    });
    await tx.autopostChannel.upsert({ where: { channelId: id },
      create: { channelId: id, timezone: input.timezone }, update: { connectionLostAt: null },
    });
    await tx.auditLog.create({ data: { userId: input.userId, action: 'autopost.telegram.connect', target: id,
      metadata: 'apiKeyId' in input.via ? { apiKeyId: input.via.apiKeyId } : { via: 'studio' } } });
  }, { isolationLevel: 'Serializable' });
  await afterReconnect(id).catch(() => undefined);
  return id;
}
