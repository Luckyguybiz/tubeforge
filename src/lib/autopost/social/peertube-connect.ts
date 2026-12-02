/**
 * Phone app: POST /api/v1/mobile/peertube/connect { instance, username, password, otp?, timezone? }.
 *
 * The server must be a public PeerTube host (instance-net.ts). The password is sent once to that server's token endpoint
 * and then dropped: it is not stored, not logged and never part of an answer. The account's first video channel (the
 * one PeerTube creates with the account) receives the videos; the tokens are stored sealed with the server's client.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { openNetworkEnabled, peertubeChannelId } from './config';
import { failureNote } from './failure-note';
import { assertPublicHost, InstanceError, InstanceHttpError, instanceHost, withInstanceBudget } from './instance-net';
import { peertubeAvatar, peertubeClient, peertubeLogin, peertubeMe, peertubeServer } from './peertube-api';
import { sealPeertubeGrant } from './peertube-delivery';
import { saveTokenChannel } from './token-channel';

const log = createLogger('autopost-peertube-connect');
const CONNECT_MS = 45_000;
const Input = z.object({
  instance: z.string().max(300), username: z.string().max(200), password: z.string().max(1000),
  otp: z.string().max(20).optional(), timezone: z.string().refine(isValidTimeZone).default('UTC'),
}).strict();

class ConnectRefusal extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(code); this.name = 'ConnectRefusal'; }
}

export async function connectPeertubeRoute(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!openNetworkEnabled('peertube', auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const host = instanceHost(body.data.instance);
  if (!host) return fail(400, 'instance_invalid', 'Enter the server address, for example framatube.org');
  const username = body.data.username.trim();
  const otp = body.data.otp?.replace(/\s+/g, '') || undefined;
  if (!/^[A-Za-z0-9_.@+-]{1,200}$/.test(username) || !body.data.password) {
    return fail(400, 'peertube_login_invalid', 'Enter the user name or email and the password of your PeerTube account');
  }
  if (otp && !/^\d{6,8}$/.test(otp)) return fail(400, 'peertube_otp_invalid', 'Enter the six-digit code from your authenticator app');

  let found;
  try {
    found = await withInstanceBudget(CONNECT_MS, async () => {
      await assertPublicHost(host);
      const server = await peertubeServer(host);
      const client = await peertubeClient(host);
      let tokens;
      try { tokens = await peertubeLogin(host, client, { username, password: body.data.password, otp }); }
      catch (error) {
        if (error instanceof InstanceHttpError && error.code === 'missing_two_factor') {
          throw new ConnectRefusal(400, 'peertube_otp_required', 'This account uses two-factor authentication. Enter the code.');
        }
        if (error instanceof InstanceHttpError && (error.status === 400 || error.status === 401)) {
          throw otp
            ? new ConnectRefusal(400, 'peertube_otp_invalid', 'The server did not accept the login, password or code')
            : new ConnectRefusal(400, 'peertube_login_invalid', 'The server did not accept this user name and password');
        }
        throw error;
      }
      const me = await peertubeMe(host, tokens.accessToken);
      return { server, client, tokens, me };
    });
  } catch (error) {
    if (error instanceof ConnectRefusal) return fail(error.status, error.code, error.message);
    if (error instanceof InstanceError) {
      if (error.reason === 'instance_invalid') return fail(400, 'instance_invalid', 'Enter the server address, for example framatube.org');
      if (error.reason === 'instance_not_found') return fail(400, 'instance_not_found', 'No server was found at this address');
      return fail(400, 'instance_unsupported', 'This server does not run PeerTube');
    }
    // The password never reaches a log, even inside an error text.
    log.warn('PeerTube sign-in failed', { reason: failureNote(error).split(body.data.password).join('[redacted]') });
    return fail(502, 'peertube_unreachable', 'The server did not answer. Check the address or try again in a minute.');
  }

  const { server, client, tokens, me } = found;
  if (me.blocked) return fail(400, 'peertube_account_blocked', 'This PeerTube account is blocked on its server');
  if (me.videoQuota === 0 || me.videoQuotaDaily === 0) {
    return fail(400, 'peertube_no_upload', 'This account may not upload videos on its server');
  }
  const channel = me.videoChannels?.[0];
  if (!channel) return fail(400, 'peertube_no_channel', 'This account has no video channel. Create one on PeerTube first.');

  const id = peertubeChannelId(channel.id, host);
  return saveTokenChannel({
    userId: auth.userId, apiKeyId: auth.apiKeyId, id, platform: 'PEERTUBE', network: 'PeerTube',
    title: `${channel.displayName?.trim() || channel.name} (@${channel.name}@${host})`.slice(0, 200),
    thumbnail: peertubeAvatar(host, channel.avatars?.length ? channel.avatars : me.account?.avatars),
    accessToken: sealPeertubeGrant(auth.userId, id, {
      host, clientId: client.clientId, clientSecret: client.clientSecret, ...tokens, videoChannelId: channel.id,
      extensions: server.extensions, chunkBytes: server.chunkBytes,
    }),
    tokenType: 'oauth_password_grant', expiresAt: tokens.refreshExpiresAt, timezone: body.data.timezone, audit: { server: host, account: String(me.id) },
  });
}
