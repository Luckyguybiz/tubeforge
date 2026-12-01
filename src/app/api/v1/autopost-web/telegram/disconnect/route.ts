import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { clientIp, fail, ok, readBody } from '@/lib/autopost/http';
import { disconnectChannel } from '@/lib/autopost/account';
import { AutopostError, ownedChannel } from '@/lib/autopost/service';
import { telegramChannelId } from '@/lib/autopost/social/telegram';

/**
 * Removes the channel and its queue, like the app does. Audited in disconnectChannel.
 * The bot stays in the channel until its owner removes it in Telegram.
 */
export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const body = await readBody(req, z.object({ accountId: telegramChannelId, confirm: z.literal(true) }).strict());
  if (!body.ok) return body.response;
  try {
    const channel = await ownedChannel(user.userId, body.data.accountId);
    if (channel.platform !== 'TELEGRAM') return fail(404, 'channel_not_found', 'Channel not found');
    const result = await disconnectChannel({ userId: user.userId, apiKeyId: 'studio', ip: clientIp(req), userAgent: req.headers.get('user-agent') }, channel.id);
    return ok({ disconnected: true, ...result });
  } catch (error) {
    if (error instanceof AutopostError) return error.code === 'channel_not_found' ? ok({ disconnected: true }) : fail(error.status, error.code, error.message, error.extra);
    throw error;
  }
}
