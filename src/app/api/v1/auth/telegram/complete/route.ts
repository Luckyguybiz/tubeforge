import { z } from 'zod';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { rateLimit } from '@/lib/rate-limit';
import {
  checkTelegramChannel, TelegramBot, telegramBotName, telegramChannelReference, telegramCheckFailure,
  telegramLoginUrl, telegramStudioConfig, verifyTelegramLogin,
} from '@/lib/autopost/social/telegram';
import { saveTelegramChannel, TelegramChannelTaken } from '@/lib/autopost/social/telegram-connect';
import {
  appReturn, finishTelegramAppConnection, readTelegramAppConnection, TELEGRAM_CONNECT_MINUTES, TELEGRAM_CONNECT_PAGE, telegramState,
} from '@/lib/autopost/social/telegram-app-connect';

export const dynamic = 'force-dynamic';
const appOrigin = () => new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'https://tubeforge.co').origin;

/** The connect page asks where to send the person for Telegram sign-in. */
export async function GET(req: Request) {
  const state = telegramState.safeParse(new URL(req.url).searchParams.get('state'));
  if (!state.success) return fail(400, 'expired', 'Start connecting Telegram again in the app');
  const request = await readTelegramAppConnection(state.data);
  const config = request && telegramStudioConfig(request.userId);
  if (!request || !config) return fail(410, 'expired', 'Start connecting Telegram again in the app');
  const page = new URL(TELEGRAM_CONNECT_PAGE, appOrigin());
  page.searchParams.set('state', state.data);
  return ok({
    loginUrl: telegramLoginUrl(config.botId, page.toString()),
    bot: await telegramBotName(config.botToken).catch(() => null),
    cancelUrl: appReturn(request.returnTo, { status: 'error', reason: 'cancelled' }),
  });
}

const Input = z.object({ state: telegramState, authResult: z.string().min(20).max(4096), channel: telegramChannelReference }).strict();

export async function POST(req: Request) {
  // The state is the credential here, so the request must come from our own page.
  if (req.headers.get('origin') !== appOrigin()) return fail(403, 'invalid_origin', 'Open this page from the Auto Post app');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const limit = await rateLimit({ identifier: 'telegram-app-connect:' + body.data.state.slice(0, 16), limit: 15, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const request = await readTelegramAppConnection(body.data.state);
  const config = request && telegramStudioConfig(request.userId);
  if (!request || !config) return fail(410, 'expired', 'Start connecting Telegram again in the app');
  let login;
  try { login = verifyTelegramLogin(body.data.authResult, config.botToken, Date.now(), TELEGRAM_CONNECT_MINUTES * 60); }
  catch { return fail(400, 'invalid_login', 'Sign in with Telegram again'); }
  let channel;
  try { channel = await checkTelegramChannel(new TelegramBot(config.botToken), body.data.channel, login.id, Number(config.botId)); }
  catch (error) {
    const problem = telegramCheckFailure(error);
    return fail(problem.status, problem.code, problem.message);
  }
  if (!await finishTelegramAppConnection(request)) return fail(410, 'expired', 'Start connecting Telegram again in the app');
  try {
    const channelId = await saveTelegramChannel({
      userId: request.userId, ownerId: login.id, channel, botId: config.botId, timezone: request.timezone, via: { apiKeyId: request.apiKeyId },
    });
    return ok({ returnTo: appReturn(request.returnTo, { status: 'ok', channelId, count: '1' }), title: channel.title });
  } catch (error) {
    const reason = error instanceof TelegramChannelTaken ? 'channel_taken'
      : error instanceof Error && (error as { code?: string }).code === 'plan_limit' ? 'plan_limit' : 'provider_error';
    return ok({ returnTo: appReturn(request.returnTo, { status: 'error', reason }) }, 409);
  }
}
