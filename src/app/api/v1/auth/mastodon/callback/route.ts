import { NextResponse } from 'next/server';
import { db } from '@/server/db';
import { consumeStudioState } from '@/lib/autopost/studio-connection';
import { mastodonStudioConfig } from '@/lib/autopost/social/config';
import { exchangeMastodonCode } from '@/lib/autopost/social/mastodon-oauth';
import { sealToken } from '@/lib/autopost/social/security';

export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  const state = query.get('state') ?? '';
  const connection = await consumeStudioState(state, 'mastodon');
  if (connection instanceof NextResponse) return connection;
  const result = new URL(connection.returnTo);
  result.searchParams.set('status', 'error');
  const client = mastodonStudioConfig(connection.userId);
  const code = query.get('code');
  if (!client || !code || query.has('error')) {
    result.searchParams.set('reason', query.has('error') ? 'cancelled' : 'provider_error');
  } else {
    try {
      const profile = await exchangeMastodonCode(client, state, code);
      const provider = 'autopost_mastodon';
      const providerAccountId = 'mastodon.social:' + profile.remoteId;
      const key = { provider_providerAccountId: { provider, providerAccountId } };
      const context = connection.userId + ':mastodon:' + providerAccountId;
      const tokens = {
        access_token: sealToken(profile.accessToken, context + ':access'),
        refresh_token: profile.refreshToken ? sealToken(profile.refreshToken, context + ':refresh') : null,
        expires_at: profile.expiresAt, scope: profile.scope, token_type: 'Bearer', session_state: client.clientId,
      };
      await db.$transaction(async tx => {
        const existing = await tx.account.findUnique({ where: key, select: { userId: true } });
        if (existing && existing.userId !== connection.userId) throw new Error('channel_taken');
        await tx.account.upsert({ where: key, update: tokens,
          create: { userId: connection.userId, type: 'oauth', provider, providerAccountId, ...tokens } });
      }, { isolationLevel: 'Serializable' });
      result.searchParams.set('status', 'authorized');
    } catch (error) {
      result.searchParams.set('reason', error instanceof Error && error.message === 'channel_taken' ? 'channel_taken' : 'provider_error');
    }
  }
  return NextResponse.redirect(result, { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
