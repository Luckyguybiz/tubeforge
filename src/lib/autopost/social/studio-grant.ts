import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { consumeStudioState } from '@/lib/autopost/studio-connection';
import { exchangeLinkedInMemberCode } from '@/lib/autopost/social/linkedin-oauth';
import { exchangeThreadsCode } from './threads-oauth';
import { exchangePinterestCode } from '@/lib/autopost/social/pinterest-oauth';
import { studioGrantConfig, type StudioGrantPlatform } from '@/lib/autopost/social/config';
import { exchangeVimeoCode, VIMEO_UPLOAD_SCOPE_MISSING } from '@/lib/autopost/social/vimeo-oauth';
import { exchangeMastodonCode } from '@/lib/autopost/social/mastodon-oauth';
import { sealToken } from '@/lib/autopost/social/security';
import { createLogger } from '@/lib/logger';
import { failureNote } from './failure-note';

const log = createLogger('autopost-studio-grant');

export async function completeStudioGrant(req: Request, platform: StudioGrantPlatform) {
  const query = new URL(req.url).searchParams;
  const state = query.get('state') ?? '';
  const connection = await consumeStudioState(state, platform);
  if (connection instanceof NextResponse) return connection;
  const result = new URL(connection.returnTo);
  result.searchParams.set('status', 'error');
  const client = studioGrantConfig(platform, connection.userId);
  const code = query.get('code');
  if (!client || !code || query.has('error')) {
    result.searchParams.set('reason', query.has('error') ? 'cancelled' : 'provider_error');
  } else {
    try {
      const profile = await ({
        mastodon: () => exchangeMastodonCode(client, state, code),
        linkedin: () => exchangeLinkedInMemberCode(client, code),
        threads: () => exchangeThreadsCode(client, code),
        pinterest: () => exchangePinterestCode(client, code, connection.includeSecretBoards),
        vimeo: () => exchangeVimeoCode(client, code),
      }[platform]());
      const provider = 'autopost_' + platform;
      const providerAccountId = ({mastodon:'mastodon.social:', linkedin:'urn:li:person:', pinterest:'pinterest:', threads:'threads:', vimeo:'vimeo:'}[platform]) + profile.remoteId;
      const context = connection.userId + ':' + platform + ':' + providerAccountId;
      const tokens = {
        access_token: sealToken(profile.accessToken, context + ':access'),
        refresh_token: profile.refreshToken ? sealToken(profile.refreshToken, context + ':refresh') : null,
        expires_at: profile.expiresAt, scope: profile.scope, token_type: 'Bearer', session_state: client.clientId,
      };
      await db.$transaction(async tx => {
        const owner = { userId: connection.userId, provider, providerAccountId };
        const created = await tx.account.createMany({
          data: { ...owner, type: 'oauth', ...tokens }, skipDuplicates: true,
        });
        if (created.count === 0) {
          const changed = await tx.account.updateMany({ where: owner, data: tokens });
          if (changed.count !== 1) throw new Error('channel_taken');
        }
      }, { isolationLevel: 'ReadCommitted' });
      result.searchParams.set('status', 'authorized');
    } catch (error) {
      log.warn('Studio grant failed', { platform, reason: failureNote(error) });
      const message = error instanceof Error ? error.message : '';
      result.searchParams.set('reason', message === 'channel_taken' ? 'channel_taken'
        : message === VIMEO_UPLOAD_SCOPE_MISSING ? 'vimeo_upload_pending' : 'provider_error');
    }
  }
  return NextResponse.redirect(result, { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
