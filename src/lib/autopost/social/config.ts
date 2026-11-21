export type SocialPlatform = 'instagram' | 'tiktok';
export function socialPlatform(value: string): value is SocialPlatform {
  return value === 'instagram' || value === 'tiktok';
}
export function socialConfig(platform: SocialPlatform) {
  const clientId = platform === 'instagram' ? process.env.AUTOPOST_META_APP_ID : process.env.AUTOPOST_TIKTOK_CLIENT_KEY;
  const clientSecret = platform === 'instagram' ? process.env.AUTOPOST_META_APP_SECRET : process.env.AUTOPOST_TIKTOK_CLIENT_SECRET;
  if (!clientId || !clientSecret || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return {
    clientId, clientSecret,
    callback: `https://tubeforge.co/api/v1/auth/${platform}/callback`,
    graphVersion: 'v27.0',
  };
}
export function accountProvider(platform: SocialPlatform): string { return `autopost_${platform}`; }
function isSocialTester(userId: string): boolean {
  return (process.env.AUTOPOST_SOCIAL_TEST_USER_IDS ?? '').split(',').some(id => id.trim() === userId);
}
export function socialEnabled(platform: SocialPlatform, userId: string): boolean {
  if (!socialConfig(platform)) return false;
  if (process.env[`AUTOPOST_${platform.toUpperCase()}_PUBLIC`] === 'true') return true;
  return isSocialTester(userId);
}
// TikTok approves its web product separately from the native clients.
export function mastodonStudioConfig(userId: string) {
  return studioGrantConfig('mastodon', userId);
}
export type StudioGrantPlatform = 'mastodon' | 'linkedin' | 'pinterest' | 'threads';
export function studioGrantConfig(platform: StudioGrantPlatform, userId: string) {
  const clientId = process.env['AUTOPOST_' + platform.toUpperCase() + '_CLIENT_ID'];
  const clientSecret = process.env['AUTOPOST_' + platform.toUpperCase() + '_CLIENT_SECRET'];
  if (!userId || !isSocialTester(userId) || !clientId || !clientSecret || (process.env.AUTH_SECRET?.length ?? 0) < 32) return null;
  return { clientId, clientSecret };
}
export function studioSocialEnabled(platform: SocialPlatform | StudioGrantPlatform, userId: string): boolean {
  if (platform === 'mastodon' || platform === 'linkedin' || platform === 'pinterest' || platform === 'threads') return Boolean(studioGrantConfig(platform,userId));
  return socialEnabled(platform, userId) && (platform !== 'tiktok' || isSocialTester(userId) || process.env.AUTOPOST_TIKTOK_WEB_PUBLIC === 'true');
}
export function channelId(platform: SocialPlatform, remoteId: string): string {
  if (!/^[A-Za-z0-9_-]{1,90}$/.test(remoteId)) throw new Error('Invalid remote account identifier');
  return `${platform === 'instagram' ? 'ig' : 'tt'}:${remoteId}`;
}
