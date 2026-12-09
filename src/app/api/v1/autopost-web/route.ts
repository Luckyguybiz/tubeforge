import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { requireBrowserUser } from '@/lib/autopost/browser-auth';
import { createVideoRequest } from '@/lib/autopost/post-request';
import { fail, ok } from '@/lib/autopost/http';
import { listMobileChannels, presentPost } from '@/lib/autopost/present';
import { AutopostError, maintain, mobileV1Platforms, ownedChannel } from '@/lib/autopost/service';
import { SocialApi, SocialApiError, TIKTOK_CANNOT_POST, TIKTOK_CANNOT_POST_MESSAGE, tikTokCannotPost } from '@/lib/autopost/social/api';
import { preferredInstagramLogin, studioBlocksNetwork, studioChannelNetwork, studioSocialEnabled, tiktokWebConnectOpen } from '@/lib/autopost/social/config';
import { isStudioMastodonAccount } from '@/lib/autopost/social/mastodon-oauth';
import { renewActiveThreadsProfiles } from '@/lib/autopost/social/threads-renewal';
import { adoptThreadsGrants } from '@/lib/autopost/social/threads-adopt';
import { socialToken } from '@/lib/autopost/social/tokens';
import { telegramBotName, telegramStudioConfig } from '@/lib/autopost/social/telegram';
import { openChannel, openIdentity } from '@/lib/autopost/social/telegram-store';

export const dynamic = 'force-dynamic';
/** Telegram channels are managed in their own studio panel for now. */
const studioPlatforms = mobileV1Platforms.filter(platform => platform !== 'TELEGRAM');

export async function GET(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  const { userId } = user;
  const creatorFor = new URL(req.url).searchParams.get('creatorFor');
  if (creatorFor) {
    try {
      const channel = await ownedChannel(userId, creatorFor);
      if (channel.platform !== 'TIKTOK' || !studioSocialEnabled('tiktok', userId)) {
        return fail(403, 'unavailable', 'TikTok publishing is not available for this account');
      }
      const token = await socialToken(userId, 'tiktok', channel.id);
      return ok({ creator: await new SocialApi().creatorInfo(token) });
    } catch (error) {
      if (error instanceof AutopostError) return fail(error.status, error.code, error.message, error.extra);
      if (tikTokCannotPost(error)) return fail(403, TIKTOK_CANNOT_POST, TIKTOK_CANNOT_POST_MESSAGE);
      if (error instanceof SocialApiError && error.code === 'auth') {
        return fail(409, 'channel_lost', 'Reconnect the TikTok account');
      }
      return fail(502, 'provider_error', 'Could not load TikTok publishing options');
    }
  }

  await maintain(userId);
  // Threads profiles connected before Threads became a studio channel get their channel here, once.
  await adoptThreadsGrants(userId).catch(() => 0);
  const [channels, upcoming, history, grants] = await Promise.all([
    listMobileChannels(userId),
    db.uploadJob.findMany({
      where: { userId, targetPlatform: { in: studioPlatforms }, status: { in: ['QUEUED', 'UPLOADING', 'FAILED'] } },
      orderBy: [{ scheduledAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 300,
    }),
    db.uploadJob.findMany({
      where: { userId, targetPlatform: { in: studioPlatforms }, status: { in: ['COMPLETED', 'CANCELLED'] } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    db.account.findMany({ where: { userId, provider: { in: ['autopost_mastodon', 'autopost_linkedin', 'autopost_pinterest', 'autopost_threads', 'autopost_vimeo', 'autopost_telegram', 'autopost_telegram_user'] } }, select: { provider: true, providerAccountId: true, expires_at: true, scope:true, access_token:true }, orderBy: { providerAccountId: 'asc' } }),
  ]);
  renewActiveThreadsProfiles(userId,grants);
  const telegramConfig = telegramStudioConfig(userId);
  const telegramUser = grants.filter(grant => grant.provider === 'autopost_telegram_user').map(grant => openIdentity(userId, grant)).find(Boolean) ?? null;
  const telegramChannels = grants.filter(grant => grant.provider === 'autopost_telegram').flatMap(grant => {
    const channel = openChannel(userId, grant);
    return channel ? [{ id: grant.providerAccountId, title: channel.title, username: channel.username }] : [];
  });
  const telegramBot = telegramConfig ? await telegramBotName(telegramConfig.botToken).catch(() => null) : null;
  return ok({
    telegram: {
      canConnect: !!telegramConfig, bot: telegramBot, channels: telegramChannels,
      identity: telegramUser ? { name: telegramUser.name, username: telegramUser.username } : null,
    },
    // Phone channels on any server share the provider (mastodon:<id>@<host>); the studio lists its mastodon.social grants only.
    mastodon: { canConnect: studioSocialEnabled('mastodon', userId), accountIds: grants.filter(grant => grant.provider === 'autopost_mastodon'
      && isStudioMastodonAccount(grant.providerAccountId)).map(grant => grant.providerAccountId) },
    pinterest: { canConnect: studioSocialEnabled('pinterest',userId),
      accountIds: grants.filter(grant=>grant.provider==='autopost_pinterest').map(grant=>grant.providerAccountId) },
    vimeo: { canConnect: studioSocialEnabled('vimeo', userId),
      accountIds: grants.filter(grant => grant.provider === 'autopost_vimeo').map(grant => grant.providerAccountId) },
    linkedin: {
      canConnect: studioSocialEnabled('linkedin', userId),
      profiles: grants.filter(grant => grant.provider === 'autopost_linkedin').map(grant => ({
        id: grant.providerAccountId, expired: grant.expires_at !== null && grant.expires_at <= Date.now() / 1000,
      })),
    },
    instagramLogin: preferredInstagramLogin(),
    // Posting to connected TikTok channels does not depend on this: only the web sign-in waits for TikTok.
    tiktokWebConnect: tiktokWebConnectOpen(),
    networks: { youtube: true, instagram: studioSocialEnabled('instagram', userId), tiktok: studioSocialEnabled('tiktok', userId),
      facebook: studioSocialEnabled('facebook', userId), bluesky: studioSocialEnabled('bluesky', userId),
      threads: studioSocialEnabled('threads', userId) },
    // Telegram, LinkedIn and Pinterest channels are managed in the phone app.
    channels: channels.flatMap(channel => channel.platform === 'youtube' || studioChannelNetwork(channel.platform)
      ? [{ ...channel, platform: channel.platform }] : []).map((channel) => ({
      ...channel,
      available: channel.platform === 'youtube' || studioSocialEnabled(channel.platform, userId),
    })),
    posts: [...upcoming, ...history].map(presentPost),
  });
}

export async function POST(req: Request) {
  const user = await requireBrowserUser(req);
  if (user instanceof NextResponse) return user;
  return createVideoRequest(req, user.userId, null, async (input) => {
    if (!input.confirmPublication) {
      throw new AutopostError(400, 'confirmation_required', 'Confirm publication to the selected account');
    }
    const channel = await ownedChannel(user.userId, input.channelId);
    const platform = channel.platform.toLowerCase();
    if (studioBlocksNetwork(platform, user.userId)) {
      throw new AutopostError(403, 'unavailable', 'This network is not available for this account yet');
    }
    if (platform === 'youtube' && typeof input.madeForKids !== 'boolean') {
      throw new AutopostError(400, 'audience_required', 'Choose whether this video is made for children');
    }
  });
}
