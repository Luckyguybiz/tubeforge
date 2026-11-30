import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { rateLimit } from '@/lib/rate-limit';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { fail, ok, readBody } from '@/lib/autopost/http';
import { studioLanguages } from '@/app/autopost/market-locales';
import { telegramLoginUrl, telegramStudioConfig, telegramUserAccount, verifyTelegramLogin } from '@/lib/autopost/social/telegram';
import { sealIdentity, TELEGRAM_USER_PROVIDER } from '@/lib/autopost/social/telegram-store';

const language = z.enum(studioLanguages);

/** Starts Telegram's own login page. Telegram returns the signed result in the URL fragment. */
export async function GET(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const config = telegramStudioConfig(user.userId);
  if (!config) return fail(403, 'unavailable', 'Telegram is not available for this account yet');
  const lang = language.safeParse(new URL(req.url).searchParams.get('lang'));
  const back = new URL('/autopost/studio', process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co');
  back.searchParams.set('view', 'channels');
  back.searchParams.set('platform', 'telegram');
  if (lang.success) back.searchParams.set('lang', lang.data);
  return ok({ authorizationUrl: telegramLoginUrl(config.botId, back.toString()) });
}

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const config = telegramStudioConfig(user.userId);
  if (!config) return fail(403, 'unavailable', 'Telegram is not available for this account yet');
  const body = await readBody(req, z.object({ authResult: z.string().min(20).max(4096) }).strict());
  if (!body.ok) return body.response;
  const limit = await rateLimit({ identifier: 'telegram-identity:' + user.userId, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  let login;
  try { login = verifyTelegramLogin(body.data.authResult, config.botToken); }
  catch { return fail(400, 'invalid_login', 'Sign in with Telegram again'); }
  const providerAccountId = telegramUserAccount(login.id);
  const access_token = sealIdentity(user.userId, providerAccountId, login);
  try {
    await db.$transaction(async tx => {
      const taken = await tx.account.findUnique({ where: { provider_providerAccountId: { provider: TELEGRAM_USER_PROVIDER, providerAccountId } }, select: { userId: true } });
      if (taken && taken.userId !== user.userId) throw new Error('identity_taken');
      // One Telegram identity per workspace. A new login replaces the previous one.
      await tx.account.deleteMany({ where: { userId: user.userId, provider: TELEGRAM_USER_PROVIDER, NOT: { providerAccountId } } });
      await tx.account.upsert({
        where: { provider_providerAccountId: { provider: TELEGRAM_USER_PROVIDER, providerAccountId } },
        create: { userId: user.userId, type: 'oauth', provider: TELEGRAM_USER_PROVIDER, providerAccountId, access_token, token_type: 'telegram_login', session_state: config.botId },
        update: { access_token, session_state: config.botId },
      });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof Error && error.message === 'identity_taken') return fail(409, 'identity_taken', 'This Telegram account is linked to another workspace');
    return fail(503, 'unavailable', 'Could not save the Telegram sign-in');
  }
  return ok({ identity: { name: login.name, username: login.username } });
}

/** Forgets the Telegram sign-in. Connected channels stay listed but cannot post until the person signs in again. */
export async function DELETE(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  await db.account.deleteMany({ where: { userId: user.userId, provider: TELEGRAM_USER_PROVIDER } });
  return ok({ disconnected: true });
}
