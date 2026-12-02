/**
 * Saving a channel connected with a pasted credential (Viber channel token, Ghost Admin API key, LINE channel access
 * token) or one issued to us without an OAuth app (Nostr remote signer, PeerTube and Lemmy sessions), the same way the
 * Discord webhook route does: one serializable transaction, the credential sealed in the Account row, a channel of
 * another person refused, the plan checked for a new channel, and an audit entry.
 */
import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { fail, ok } from '@/lib/autopost/http';
import { createLogger } from '@/lib/logger';
import { assertPlanRoom } from '../billing/entitlement';
import { listMobileChannels } from '../present';
import { AutopostError, afterReconnect } from '../service';
import { failureNote } from './failure-note';

const log = createLogger('autopost-token-connect');

class ChannelTaken extends Error {
  constructor() { super('channel_taken'); this.name = 'ChannelTaken'; }
}

export interface TokenChannel {
  userId: string;
  apiKeyId: string | null;
  /** Our channel id (viber:..., ghost:..., line:..., nostr:..., peertube:..., lemmy:...). */
  id: string;
  platform: 'VIBER' | 'GHOST' | 'LINE' | 'NOSTR' | 'PEERTUBE' | 'LEMMY';
  /** Network name in user-facing messages. */
  network: string;
  title: string;
  thumbnail: string | null;
  /** The sealed credential; never logged. */
  accessToken: string;
  tokenType: string;
  /** Unix seconds when the stored session runs out (PeerTube: its refresh token), so it can be renewed in time. */
  expiresAt?: number | null;
  timezone: string;
  /** Log-safe audit details (no credential). */
  audit: Record<string, string>;
}

export const tokenProvider = (platform: TokenChannel['platform']) => `autopost_${platform.toLowerCase()}`;

export async function saveTokenChannel(input: TokenChannel): Promise<NextResponse> {
  const provider = tokenProvider(input.platform);
  try {
    await db.$transaction(async tx => {
      const key = { provider_providerAccountId: { provider, providerAccountId: input.id } };
      const [existing, account] = await Promise.all([
        tx.channel.findUnique({ where: { id: input.id }, select: { userId: true } }),
        tx.account.findUnique({ where: key, select: { userId: true } }),
      ]);
      if ((existing && existing.userId !== input.userId) || (account && account.userId !== input.userId)) throw new ChannelTaken();
      if (!existing) await assertPlanRoom(input.userId, 'channels', 1, tx);
      await tx.channel.upsert({ where: { id: input.id },
        create: { id: input.id, userId: input.userId, title: input.title, thumbnail: input.thumbnail, platform: input.platform },
        update: { title: input.title, thumbnail: input.thumbnail },
      });
      // A new credential for the same channel replaces the stored one.
      await tx.account.upsert({ where: key,
        create: { userId: input.userId, type: 'oauth', provider, providerAccountId: input.id, access_token: input.accessToken,
          token_type: input.tokenType, ...(input.expiresAt !== undefined ? { expires_at: input.expiresAt } : {}) },
        update: { access_token: input.accessToken, token_type: input.tokenType, ...(input.expiresAt !== undefined ? { expires_at: input.expiresAt } : {}) },
      });
      await tx.autopostChannel.upsert({ where: { channelId: input.id },
        create: { channelId: input.id, timezone: input.timezone }, update: { connectionLostAt: null },
      });
      await tx.auditLog.create({ data: { userId: input.userId, action: `autopost.${input.platform.toLowerCase()}.connect`,
        target: input.id, metadata: { apiKeyId: input.apiKeyId, ...input.audit } } });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof ChannelTaken) return fail(409, 'channel_taken', `This ${input.network} channel is connected to another account`);
    if (error instanceof AutopostError) return fail(error.status, error.code, error.message, error.extra);
    log.warn('Channel could not be saved', { platform: input.platform, reason: failureNote(error) });
    return fail(500, 'server_error', 'The channel could not be saved. Try again.');
  }
  await afterReconnect(input.id).catch(() => undefined);
  const channel = (await listMobileChannels(input.userId)).find(c => c.id === input.id);
  return ok({ channel });
}
