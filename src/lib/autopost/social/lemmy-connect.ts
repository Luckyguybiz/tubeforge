/**
 * Phone app: POST /api/v1/mobile/lemmy/connect { instance, username, password, totp?, community, timezone? }.
 *
 * The server must be a public Lemmy host (instance-net.ts). The password goes once to that server's login and is then
 * dropped: not stored, not logged, never part of an answer. The session (JWT) is stored sealed with the community the
 * posts go to; one channel is one account in one community.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { lemmyChannelId, openNetworkEnabled } from './config';
import { failureNote } from './failure-note';
import { assertPublicHost, InstanceError, InstanceHttpError, instanceHost, withInstanceBudget } from './instance-net';
import { lemmyCommunity, lemmyCommunityName, lemmyLogin, lemmyMe, lemmyServer } from './lemmy-api';
import { sealLemmyGrant } from './lemmy-delivery';
import { saveTokenChannel } from './token-channel';

const log = createLogger('autopost-lemmy-connect');
const CONNECT_MS = 45_000;
const Input = z.object({
  instance: z.string().max(300), username: z.string().max(200), password: z.string().max(1000), totp: z.string().max(20).optional(),
  community: z.string().max(300), timezone: z.string().refine(isValidTimeZone).default('UTC'),
}).strict();

class ConnectRefusal extends Error {
  constructor(readonly code: string, message: string) { super(code); this.message = message; this.name = 'ConnectRefusal'; }
}

/** Login refusals Lemmy names, as the codes the app explains. */
const LOGIN_CODES: Record<string, [string, string]> = {
  incorrect_login: ['lemmy_login_invalid', 'The server did not accept this user name and password'],
  missing_totp_token: ['lemmy_totp_required', 'This account uses two-factor authentication. Enter the code.'],
  incorrect_totp_token: ['lemmy_totp_invalid', 'The server did not accept this code'],
  email_not_verified: ['lemmy_email_unverified', 'Confirm your email address on this Lemmy server first'],
  registration_application_is_pending: ['lemmy_registration_pending', 'The server has not approved this account yet'],
  registration_denied: ['lemmy_account_blocked', 'This account cannot sign in on its server'],
  site_ban: ['lemmy_account_blocked', 'This account cannot sign in on its server'],
  deleted: ['lemmy_account_blocked', 'This account cannot sign in on its server'],
};

export async function connectLemmyRoute(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!openNetworkEnabled('lemmy', auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const host = instanceHost(body.data.instance);
  if (!host) return fail(400, 'instance_invalid', 'Enter the server address, for example lemmy.world');
  const username = body.data.username.trim().replace(/^@/, '');
  const totp = body.data.totp?.replace(/\s+/g, '') || undefined;
  if (!/^[A-Za-z0-9_.@+-]{1,200}$/.test(username) || !body.data.password) {
    return fail(400, 'lemmy_login_invalid', 'Enter the user name or email and the password of your Lemmy account');
  }
  if (totp && !/^\d{6,8}$/.test(totp)) return fail(400, 'lemmy_totp_invalid', 'Enter the six-digit code from your authenticator app');
  const communityName = lemmyCommunityName(body.data.community, host);
  if (!communityName) return fail(400, 'lemmy_community_invalid', 'Enter the community, for example videos or !videos@lemmy.world');

  let found;
  try {
    found = await withInstanceBudget(CONNECT_MS, async () => {
      await assertPublicHost(host);
      await lemmyServer(host);
      let jwt: string;
      try { jwt = await lemmyLogin(host, { username, password: body.data.password, totp }); }
      catch (error) {
        if (error instanceof InstanceHttpError && error.status >= 400 && error.status < 500) {
          const known = LOGIN_CODES[error.code] ?? LOGIN_CODES.incorrect_login;
          throw new ConnectRefusal(known[0], known[1]);
        }
        throw error;
      }
      const person = await lemmyMe(host, jwt);
      const community = await lemmyCommunity(host, jwt, communityName, person.id);
      return { jwt, person, community };
    });
  } catch (error) {
    if (error instanceof ConnectRefusal) return fail(400, error.code, error.message);
    if (error instanceof InstanceError) {
      if (error.reason === 'instance_invalid') return fail(400, 'instance_invalid', 'Enter the server address, for example lemmy.world');
      if (error.reason === 'instance_not_found') return fail(400, 'instance_not_found', 'No server was found at this address');
      return fail(400, 'instance_unsupported', 'This server does not run Lemmy');
    }
    // The password never reaches a log, even inside an error text.
    log.warn('Lemmy sign-in failed', { reason: failureNote(error).split(body.data.password).join('[redacted]') });
    return fail(502, 'lemmy_unreachable', 'The server did not answer. Check the address or try again in a minute.');
  }

  const { jwt, person, community } = found;
  if (person.banned || person.deleted) return fail(400, 'lemmy_account_blocked', 'This account cannot post on its server');
  if (!community) return fail(400, 'lemmy_community_not_found', 'This server does not know such a community. Check the name.');
  if (community.banned) return fail(400, 'lemmy_banned', 'This account is banned from the community');
  if (community.restricted && !community.moderator) {
    return fail(400, 'lemmy_community_restricted', 'Only moderators can post in this community');
  }

  const id = lemmyChannelId(person.id, host, community.id);
  return saveTokenChannel({
    userId: auth.userId, apiKeyId: auth.apiKeyId, id, platform: 'LEMMY', network: 'Lemmy',
    title: `!${community.name}@${community.host} (@${person.name}@${host})`.slice(0, 200), thumbnail: community.icon,
    accessToken: sealLemmyGrant(auth.userId, id, { host, jwt, personId: person.id, communityId: community.id }),
    tokenType: 'session', timezone: body.data.timezone, audit: { server: host, community: String(community.id) },
  });
}
