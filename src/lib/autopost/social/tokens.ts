import { db } from '@/server/db';
import { accountProvider, socialConfig, type InstagramLogin, type SocialPlatform } from './config';
import { openToken, sealToken } from './security';
import { renewInstagramToken, tikTokenRequest } from './oauth-api';
import { SocialApiError } from './api';

export async function socialToken(userId: string, platform: SocialPlatform, channelId: string): Promise<string> {
  return (await socialGrant(userId, platform, channelId)).token;
}

export async function socialGrant(userId: string, platform: SocialPlatform, channelId: string) {
  const provider = accountProvider(platform);
  const where = { userId, provider, providerAccountId: channelId };
  const account = await db.account.findFirst({ where });
  const context = `${userId}:${platform}:${channelId}`;
  function read(row: typeof account) {
    if (!row?.access_token) throw new SocialApiError('auth');
    const direct = platform === 'instagram' && !!row.scope?.split(/[, ]+/).includes('instagram_business_basic');
    const login: InstagramLogin = direct ? 'instagram' : 'facebook';
    const config = socialConfig(platform, login);
    if (!config || row.session_state !== config.clientId) throw new SocialApiError('auth', false, false, 'client_changed');
    const validFor = (row.expires_at ?? 0) - Math.floor(Date.now() / 1000);
    if (direct && validFor <= 0) throw new SocialApiError('auth', false, false, 'token_expired');
    return { token: openToken(row.access_token, `${context}:access`), login,
      renew: direct ? validFor < 7 * 86400 : platform === 'tiktok' && validFor <= 300 };
  }
  const grant = read(account);
  if (!grant.renew || !account) return grant;
  // Re-read after locking so a reconnect or concurrent renewal wins.
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${account.id} FOR UPDATE`;
    const current = await tx.account.findFirst({ where: { ...where, id: account.id } });
    const locked = read(current);
    if (!locked.renew || !current) return locked;
    if (locked.login === 'instagram') {
      let token;
      try {
        token = await renewInstagramToken(locked.token);
      } catch (error) {
        // A temporary renewal failure does not invalidate the current access token.
        if (error instanceof SocialApiError && error.retryable && (current.expires_at ?? 0) > Date.now() / 1000 + 300) {
          return locked;
        }
        throw error;
      }
      await tx.account.update({ where: { id: current.id }, data: {
        access_token: sealToken(token.access_token, `${context}:access`),
        expires_at: Math.floor(Date.now() / 1000) + token.expires_in,
      } });
      return { token: token.access_token, login: locked.login };
    }
    if (!current.refresh_token) throw new SocialApiError('auth');
    const token = await tikTokenRequest({ refresh_token: openToken(current.refresh_token, `${context}:refresh`) });
    if (channelId !== `tt:${token.open_id}`) throw new SocialApiError('auth');
    await tx.account.update({ where: { id: current.id }, data: {
      access_token: sealToken(token.access_token, `${context}:access`),
      refresh_token: sealToken(token.refresh_token, `${context}:refresh`),
      expires_at: Math.floor(Date.now() / 1000) + token.expires_in, scope: token.scope,
    } });
    return { token: token.access_token, login: locked.login };
  }, { timeout: 30_000, maxWait: 10_000 });
}
