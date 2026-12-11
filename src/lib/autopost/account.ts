/**
 * Destructive actions of the autopost app: disconnecting a channel and
 * deleting the whole account. Each one: audit row first, access revoked at
 * every network that lets an app revoke it, then data removed; account
 * deletion also emails the owner.
 *
 * Money is never moved here. An account with a TubeForge plan, payouts or
 * referral earnings is not deleted through the app: the request is refused
 * with a code the app explains. An Auto Post plan bought on the website is
 * cancelled at Stripe right away (no refund, no proration) before anything
 * is deleted; if that fails, the account stays. App Store and Google Play
 * plans cannot be cancelled by us: the account is deleted and the response
 * names the store, so the app can tell the person to cancel it there.
 */
import { createHash } from 'node:crypto';
import type { Channel, ChannelPlatform } from '@prisma/client';
import { db } from '@/server/db';
import { activeSubscriptions } from './billing/entitlement';
import { cancelWebSubscriptionsForDeletion } from './billing/stripe';
import { sendEmail } from '@/lib/email';
import { createLogger } from '@/lib/logger';
import { removeUserMedia } from './media';
import { releaseChannelMedia } from './release-media';
import { AutopostError, ownedChannel } from './service';
import { forgetAccountEligibility } from './eligibility-server';
import { appleClient, revokeAppleGrant } from './apple-identity';
import { revokeGoogleToken } from './youtube-connect';
import { revokeSocialToken } from './social/revoke';
import { revokeBlueskyGrant } from './social/bluesky-session';
import { revokeVkGrant } from './social/vk-delivery';
import { revokeXGrant } from './social/x-delivery';
import { revokeBloggerGrant } from './social/blogger-delivery';
import { revokePeertubeGrant } from './social/peertube-delivery';
import { revokeLemmyGrant } from './social/lemmy-delivery';
import { revokeMastodonGrant } from './social/mastodon-instance-delivery';

const log = createLogger('autopost-account');

interface Who {
  userId: string;
  apiKeyId: string;
  ip: string;
  userAgent: string | null;
}

/** The tokens of one channel grant, as disconnecting and account deletion load them. */
interface ChannelGrant {
  refresh_token: string | null;
  access_token: string | null;
  id_token: string | null;
}

/**
 * Channels whose grant is revoked per channel at the network. Account deletion revokes these one channel at a time;
 * YouTube, TikTok and Instagram grants are revoked there account-wide instead.
 */
const PER_CHANNEL_REVOCATION: ChannelPlatform[] = ['BLUESKY', 'VK', 'X', 'BLOGGER', 'MASTODON', 'PEERTUBE', 'LEMMY'];

function grantProvider(platform: ChannelPlatform) {
  return platform === 'YOUTUBE' ? 'google' : `autopost_${platform.toLowerCase()}`;
}

/**
 * Ends the grants of one channel at its network, where the network lets an app do so. True when the network confirmed
 * a revocation, or when a YouTube, TikTok or Instagram channel had no grant. Best effort: the caller deletes the rows
 * either way.
 */
export async function revokeChannelGrants(userId: string, channel: Pick<Channel, 'id' | 'platform'>,
  accounts: ChannelGrant[]): Promise<boolean> {
  let revoked = accounts.length === 0;
  // A Telegram channel has no per-channel grant to revoke: the shared bot stays until the owner removes it.
  // Facebook Page tokens and the Threads, LinkedIn and Pinterest grants are also used by other Pages or by the studio:
  // they are removed here, not revoked at the provider.
  // A Bluesky session serves this one channel only: it is ended at the provider.
  // Tumblr documents no token revocation route, so its grant is removed here only.
  // A VK grant serves this one profile: its permissions are withdrawn at VK ID.
  // OK documents no route for an app to revoke its OAuth grant: the grant is removed here only, and the person can also
  // revoke it at ok.ru/settings/oauth.
  // An X grant serves this one account (X keeps one grant per person and app): its tokens are revoked at X.
  // Misskey (MiAuth), Pixelfed and WordPress.com offer apps no revocation route for these tokens: the grant is removed
  // here only, and the person can also revoke it in the network's own settings.
  // A Blogger grant covers every blog of the Google account: it is revoked at Google with the last blog connected with it.
  // A Discord channel keeps only its webhook URL (sealed); deleting the row forgets it. The webhook itself stays in
  // Discord until a server admin deletes it.
  // Viber channel tokens, Ghost Admin API keys and LINE channel access tokens were issued by the owner and may serve
  // other tools: only our sealed copy is deleted. The Viber webhook we set stays until the channel sets another one.
  // PeerTube and Lemmy sessions are ended on their server (revoke-token, logout). A Nostr channel keeps only our client
  // key of the remote-signing session: deleting it ends what we can sign; the signer app lists the session until the
  // person removes it there.
  // A Mastodon channel's token is revoked on its server (POST /oauth/revoke) with our client there. The studio's
  // mastodon.social grants are other rows (mastodon.social:<id>) and stay.
  // SmugMug documents no route for an app to revoke its OAuth 1.0a token: the grant is removed here only, and the person
  // can also revoke it in the SmugMug account settings. The album and the uploaded files stay on SmugMug.
  if (channel.platform === 'BLUESKY') {
    revoked = false;
    for (const a of accounts) revoked = (await revokeBlueskyGrant(userId, channel.id, a)) || revoked;
  } else if (channel.platform === 'VK') {
    revoked = false;
    for (const a of accounts) revoked = (await revokeVkGrant(userId, channel.id, a)) || revoked;
  } else if (channel.platform === 'X') {
    revoked = false;
    for (const a of accounts) revoked = (await revokeXGrant(userId, channel.id, a)) || revoked;
  } else if (channel.platform === 'BLOGGER') {
    revoked = false;
    for (const a of accounts) revoked = (await revokeBloggerGrant(userId, channel.id, a)) || revoked;
  } else if (channel.platform === 'MASTODON') {
    revoked = false;
    for (const a of accounts) revoked = (await revokeMastodonGrant(userId, channel.id, a)) || revoked;
  } else if (channel.platform === 'PEERTUBE' || channel.platform === 'LEMMY') {
    revoked = false;
    const revoke = channel.platform === 'PEERTUBE' ? revokePeertubeGrant : revokeLemmyGrant;
    for (const a of accounts) revoked = (await revoke(userId, channel.id, a)) || revoked;
  } else if (!['YOUTUBE', 'INSTAGRAM', 'TIKTOK'].includes(channel.platform)) revoked = false;
  else for (const a of accounts) revoked = (channel.platform === 'YOUTUBE'
    ? await revokeGoogleToken(a.refresh_token ?? a.access_token)
    : await revokeSocialToken(channel.platform === 'TIKTOK' ? 'tiktok' : 'instagram', userId, channel.id, a.access_token)) || revoked;
  return revoked;
}

export async function disconnectChannel(who: Who, channelId: string): Promise<{ revoked: boolean; jobsRemoved: number }> {
  const channel = await ownedChannel(who.userId, channelId);
  const provider = grantProvider(channel.platform);
  const [accounts, jobs] = await Promise.all([
    db.account.findMany({
      where: { userId: who.userId, provider, providerAccountId: channel.id },
      select: { id: true, refresh_token: true, access_token: true, id_token: true },
    }),
    db.uploadJob.findMany({
      where: { channelId: channel.id },
      select: { id: true, status: true, videoUrl: true, thumbnailUrl: true },
    }),
  ]);
  if (jobs.some((j) => j.status === 'UPLOADING')) {
    throw new AutopostError(409, 'upload_in_progress', 'A video is uploading right now. Try again in a few minutes.');
  }

  await db.auditLog.create({
    data: {
      userId: who.userId,
      action: 'autopost.channel.disconnect',
      target: channel.id,
      metadata: { title: channel.title, jobs: jobs.length, apiKeyId: who.apiKeyId },
      ipAddress: who.ip,
      userAgent: who.userAgent?.slice(0, 200) ?? null,
    },
  });

  const revoked = await revokeChannelGrants(who.userId, channel, accounts);
  if (accounts.length) await db.account.deleteMany({ where: { id: { in: accounts.map((a) => a.id) } } });

  // A file sent to several channels stays for the posts of the other channels.
  await releaseChannelMedia(channel.id, jobs);
  // Cascades to the channel jobs and its autopost settings.
  await db.channel.delete({ where: { id: channel.id } });
  log.info('Channel disconnected', { userId: who.userId, channelId: channel.id, revoked });
  return { revoked, jobsRemoved: jobs.length };
}

export interface DeletedAccount {
  channels: number;
  jobs: number;
  /** True when a plan bought on the website was cancelled by this deletion. */
  webSubscriptionCancelled: boolean;
  /** A store plan that will still renew: the person has to cancel it in that store. */
  storeSubscription: 'APP_STORE' | 'PLAY_STORE' | null;
}

export async function deleteAccount(who: Who, locale: 'ru' | 'en' | 'es' | 'de' | 'fr' | 'pt-BR'): Promise<DeletedAccount> {
  const user = await db.user.findUnique({
    where: { id: who.userId },
    select: {
      id: true,
      email: true,
      plan: true,
      stripeId: true,
      referralEarnings: true,
      _count: { select: { payouts: true, ownedTeams: true, channels: true, uploadJobs: true } },
    },
  });
  if (!user) throw new AutopostError(404, 'not_found', 'Account not found');
  if (user.plan !== 'FREE') {
    throw new AutopostError(409, 'billing_active', 'The account has a TubeForge subscription. Cancel it on tubeforge.co first.');
  }
  if (user._count.payouts > 0 || user.referralEarnings > 0) {
    throw new AutopostError(409, 'payouts_exist', 'The account has payouts. Write to support to delete it.');
  }
  if (user._count.ownedTeams > 0) {
    throw new AutopostError(409, 'team_owner', 'The account owns a team on tubeforge.co. Hand it over or delete it first.');
  }
  const uploading = await db.uploadJob.count({ where: { userId: user.id, status: 'UPLOADING' } });
  if (uploading > 0) {
    throw new AutopostError(409, 'upload_in_progress', 'A video is uploading right now. Try again in a few minutes.');
  }

  const appleGrants = await db.account.findMany({
    where: { userId: user.id, provider: { in: ['apple', 'autopost_apple_ios'] }, refresh_token: { not: null } },
    select: { provider: true, refresh_token: true },
  });
  for (const grant of appleGrants) {
    const client = appleClient(grant.provider === 'apple' ? 'web' : 'ios');
    if (!client || !grant.refresh_token || !(await revokeAppleGrant(client, grant.refresh_token).catch(() => false))) {
      throw new AutopostError(503, 'apple_unavailable', 'Please try account deletion again later.');
    }
  }

  const storePlan = (await activeSubscriptions(user.id)).find(sub => (sub.source === 'APP_STORE' || sub.source === 'PLAY_STORE') && sub.willRenew);
  const storeSubscription = storePlan ? (storePlan.source as 'APP_STORE' | 'PLAY_STORE') : null;
  // Website plans end before anything is deleted. Throws subscription_cancel_failed, and then nothing below runs.
  const webCancelled = await cancelWebSubscriptionsForDeletion(user.id);

  // Soft state first: no key of this account works from here on.
  await db.apiKey.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });

  await db.auditLog.create({
    data: {
      // userId becomes NULL when the user row goes; target keeps the id.
      userId: user.id,
      action: 'autopost.account.delete',
      target: user.id,
      metadata: {
        emailSha256: user.email ? createHash('sha256').update(user.email).digest('hex') : null,
        channels: user._count.channels,
        jobs: user._count.uploadJobs,
        apiKeyId: who.apiKeyId,
        webSubscriptionsCancelled: webCancelled,
        storeSubscription,
      },
      ipAddress: who.ip,
      userAgent: who.userAgent?.slice(0, 200) ?? null,
    },
  });

  const accounts = await db.account.findMany({
    where: { userId: user.id, provider: 'google' },
    select: { refresh_token: true, access_token: true },
  });
  for (const a of accounts) await revokeGoogleToken(a.refresh_token ?? a.access_token);
  const socialAccounts = await db.account.findMany({ where: { userId: user.id, provider: { in: ['autopost_tiktok', 'autopost_instagram'] } },
    select: { provider: true, providerAccountId: true, access_token: true } });
  for (const account of socialAccounts) await revokeSocialToken(account.provider === 'autopost_tiktok' ? 'tiktok' : 'instagram', user.id, account.providerAccountId, account.access_token);

  // The other networks that let us revoke a grant end it per channel, as disconnecting that channel does. One channel
  // at a time with its rows removed right after, so a Blogger grant shared by several blogs is revoked at Google with
  // the last of them. A network that fails or refuses does not keep the account; its rows go all the same.
  const perChannel = await db.channel.findMany({
    where: { userId: user.id, platform: { in: PER_CHANNEL_REVOCATION } },
    select: { id: true, platform: true },
  });
  let networkChannels = 0;
  let networkRevoked = 0;
  for (const channel of perChannel) {
    const grants = await db.account.findMany({
      where: { userId: user.id, provider: grantProvider(channel.platform), providerAccountId: channel.id },
      select: { id: true, refresh_token: true, access_token: true, id_token: true },
    });
    if (!grants.length) continue;
    networkChannels++;
    if (await revokeChannelGrants(user.id, channel, grants).catch(() => false)) networkRevoked++;
    await db.account.deleteMany({ where: { id: { in: grants.map((g) => g.id) } } });
  }

  await forgetAccountEligibility(user.id);
  await removeUserMedia(user.id);
  // Cascades: accounts, sessions, channels, jobs, keys, settings, notifications.
  await db.user.delete({ where: { id: user.id } });

  if (user.email) {
    await sendEmail({
      to: user.email,
      template: 'autopost-account-deleted',
      data: { locale, channels: user._count.channels },
    }).catch(() => undefined);
  }
  log.info('Account deleted from the app', {
    channels: user._count.channels, jobs: user._count.uploadJobs, webCancelled, storeSubscription, networkChannels, networkRevoked,
  });
  return { channels: user._count.channels, jobs: user._count.uploadJobs, webSubscriptionCancelled: webCancelled > 0, storeSubscription };
}
