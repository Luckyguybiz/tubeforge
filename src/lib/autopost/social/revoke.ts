import { socialConfig, type SocialPlatform } from './config';
import { openToken } from './security';

/** Facebook Page grants can cover other connected accounts; remove our token locally instead. */
export async function revokeSocialToken(platform: SocialPlatform, userId: string, channelId: string, encrypted: string | null) {
  if (!encrypted || platform === 'instagram') return false;
  const config = socialConfig(platform);
  if (!config) return false;
  try {
    const token = openToken(encrypted, `${userId}:${platform}:${channelId}:access`);
    const response = await fetch('https://open.tiktokapis.com/v2/oauth/revoke/', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: config.clientId, client_secret: config.clientSecret, token }),
      signal: AbortSignal.timeout(10_000), redirect: 'error',
    });
    return response.ok;
  } catch { return false; }
}
