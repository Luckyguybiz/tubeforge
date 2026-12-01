import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/server/db';
import { AutopostError, afterReconnect } from '../service';
import { assertPlanRoom } from '../billing/entitlement';
import { accountProvider, channelId, socialConfig, type SocialPlatform } from './config';
import { exchangeSocialCode, socialAuthorizationUrl } from './oauth-api';
import { allowedReturn, openToken, sealToken } from './security';
import { SocialApiError } from './api';
import { consumeStudioState, isStudioState } from '../studio-connection';

const State = z.object({
  platform: z.enum(['instagram', 'tiktok']), userId: z.string(), apiKeyId: z.string(),
  returnTo: z.string().refine(allowedReturn), timezone: z.string(),
});
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const PREFIX = 'autopost-social:';

export async function startSocialConnection(input: z.infer<typeof State>) {
  const data = State.parse(input);
  if (!socialConfig(data.platform)) throw new Error('Social provider is not configured');
  const state = randomBytes(32).toString('hex');
  const digest = hash(state);
  const expires = new Date(Date.now() + 10 * 60_000);
  await db.verificationToken.create({ data: {
    token: digest, expires, identifier: PREFIX + sealToken(JSON.stringify(data), `oauth:${digest}`),
  } });
  return { authorizationUrl: socialAuthorizationUrl(data.platform, state), expiresAt: expires.toISOString() };
}

function back(url: string, params: Record<string, string>) {
  const target = new URL(url);
  for (const [name, value] of Object.entries(params)) target.searchParams.set(name, value);
  const response = NextResponse.redirect(target, 302);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

export async function completeSocialConnection(req: Request, platform: SocialPlatform) {
  const query = new URL(req.url).searchParams;
  const state = query.get('state');
  if (isStudioState(state, platform)) {
    const studio = await consumeStudioState(state, platform);
    if (studio instanceof NextResponse) return studio;
    return finishSocialConnection(query, { ...studio, apiKeyId: null, platform });
  }
  if (!state || !/^[a-f0-9]{64}$/.test(state)) return new NextResponse('Invalid connection state', { status: 400 });
  const digest = hash(state);
  const row = await db.verificationToken.findUnique({ where: { token: digest } });
  if (!row?.identifier.startsWith(PREFIX) || row.expires.getTime() <= Date.now()) {
    return new NextResponse('Connection expired. Start again in the app.', { status: 400 });
  }
  let input: z.infer<typeof State>;
  try { input = State.parse(JSON.parse(openToken(row.identifier.slice(PREFIX.length), `oauth:${digest}`))); }
  catch { return new NextResponse('Invalid connection state', { status: 400 }); }
  if (input.platform !== platform) return new NextResponse('Wrong connection provider', { status: 400 });
  const consumed = await db.verificationToken.deleteMany({ where: { token: digest, expires: { gt: new Date() } } });
  if (consumed.count !== 1) return new NextResponse('Connection already used', { status: 400 });
  const fail = (reason: string) => back(input.returnTo, { status: 'error', reason });
  const key = await db.apiKey.findFirst({ where: { id: input.apiKeyId, userId: input.userId, revokedAt: null }, select: { id: true } });
  if (!key) return fail('signed_out');
  return finishSocialConnection(query, input);
}

async function finishSocialConnection(query: URLSearchParams, input: Omit<z.infer<typeof State>, 'apiKeyId'> & { apiKeyId: string | null }) {
  const { platform } = input;
  const fail = (reason: string) => back(input.returnTo, { status: 'error', reason });
  if (query.get('error')) return fail('cancelled');
  const code = query.get('code');
  if (!code) return fail('provider_error');
  try {
    const identities = await exchangeSocialCode(platform, code);
    if (identities.length === 0) return fail('social_no_channel');
    const connected: string[] = [];
    await db.$transaction(async (tx) => {
      for (const identity of identities) {
        const id = channelId(platform, identity.remoteId);
        const provider = accountProvider(platform);
        const [existing, account] = await Promise.all([
          tx.channel.findUnique({ where: { id }, select: { userId: true } }),
          tx.account.findUnique({ where: { provider_providerAccountId: { provider, providerAccountId: id } }, select: { userId: true } }),
        ]);
        if ((existing && existing.userId !== input.userId) || (account && account.userId !== input.userId)) throw new Error('channel_taken');
        if (!existing) await assertPlanRoom(input.userId, 'channels', 1, tx);
        const context = `${input.userId}:${platform}:${id}`;
        const tokens = {
          access_token: sealToken(identity.accessToken, `${context}:access`),
          refresh_token: identity.refreshToken ? sealToken(identity.refreshToken, `${context}:refresh`) : null,
          expires_at: identity.expiresAt, scope: identity.scope, token_type: 'Bearer',
          session_state: socialConfig(platform)!.clientId,
        };
        await tx.channel.upsert({ where: { id },
          create: { id, userId: input.userId, title: identity.title, thumbnail: identity.thumbnail, platform: platform === 'instagram' ? 'INSTAGRAM' : 'TIKTOK' },
          update: { title: identity.title, thumbnail: identity.thumbnail },
        });
        await tx.account.upsert({ where: { provider_providerAccountId: { provider, providerAccountId: id } },
          create: { userId: input.userId, type: 'oauth', provider, providerAccountId: id, ...tokens }, update: tokens,
        });
        await tx.autopostChannel.upsert({ where: { channelId: id },
          create: { channelId: id, timezone: input.timezone }, update: { connectionLostAt: null },
        });
        await tx.auditLog.create({ data: { userId: input.userId, action: `autopost.${platform}.connect`, target: id,
          metadata: input.apiKeyId ? { apiKeyId: input.apiKeyId } : { via: 'studio' } } });
        connected.push(id);
      }
    }, { isolationLevel: 'Serializable' });
    for (const id of connected) await afterReconnect(id).catch(() => undefined);
    return back(input.returnTo, { status: 'ok', channelId: connected[0], count: String(connected.length) });
  } catch (error) {
    // Provider errors can contain secrets in URLs. Never echo or log raw exceptions.
    return fail(error instanceof Error && error.message === 'channel_taken' ? 'channel_taken'
      : error instanceof AutopostError && error.code === 'plan_limit' ? 'plan_limit'
      : error instanceof SocialApiError && error.providerCode === 'scope_missing' ? 'social_scope_missing' : 'provider_error');
  }
}
