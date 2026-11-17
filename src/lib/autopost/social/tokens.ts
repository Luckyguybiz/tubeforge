import { db } from '@/server/db';
import { accountProvider, socialConfig, type SocialPlatform } from './config';
import { openToken, sealToken } from './security';
import { tikTokenRequest } from './oauth-api';
import { SocialApiError } from './api';

export async function socialToken(userId: string, platform: SocialPlatform, channelId: string): Promise<string> {
  const provider = accountProvider(platform);
  const account = await db.account.findFirst({ where: { userId, provider, providerAccountId: channelId } });
  if (!account?.access_token) throw new SocialApiError('auth');
  if (account.session_state !== socialConfig(platform)?.clientId) throw new SocialApiError('auth', false, false, 'client_changed');
  const context = `${userId}:${platform}:${channelId}`;
  if (platform !== 'tiktok' || (account.expires_at && account.expires_at > Date.now() / 1000 + 300)) {
    return openToken(account.access_token, `${context}:access`);
  }
  // Serialize refresh across all workers; TikTok rotates refresh tokens.
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${account.id} FOR UPDATE`;
    const current = await tx.account.findFirst({ where: { id: account.id, userId, provider, providerAccountId: channelId } });
    if (!current?.access_token) throw new SocialApiError('auth');
    if (current.expires_at && current.expires_at > Date.now() / 1000 + 300) return openToken(current.access_token, `${context}:access`);
    if (!current.refresh_token) throw new SocialApiError('auth');
    const token = await tikTokenRequest({ refresh_token: openToken(current.refresh_token, `${context}:refresh`) });
    if (channelId !== `tt:${token.open_id}`) throw new SocialApiError('auth');
    await tx.account.update({ where: { id: current.id }, data: {
      access_token: sealToken(token.access_token, `${context}:access`),
      refresh_token: sealToken(token.refresh_token, `${context}:refresh`),
      expires_at: Math.floor(Date.now() / 1000) + token.expires_in, scope: token.scope,
    } });
    return token.access_token;
  }, { timeout: 30_000, maxWait: 10_000 });
}
