/**
 * Phone app: POST /api/v1/mobile/ghost/connect { siteUrl, adminKey, timezone? }.
 * The address must be a public https Ghost site (checked: no private addresses, no ports, no credentials); the site
 * endpoint names it, an authenticated read proves the key, and the key is stored sealed with the site address.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, readBody, requireUser } from '@/lib/autopost/http';
import { isValidTimeZone } from '@/lib/autopost/time';
import { rateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { ghostChannelId, tokenNetworkEnabled } from './config';
import { failureNote } from './failure-note';
import { GhostApiError, ghostHttps, parseGhostAdminKey, parseGhostSiteUrl, readGhostSite, verifyGhostKey, type GhostSend } from './ghost-api';
import { sealGhostKey } from './ghost-delivery';
import { saveTokenChannel } from './token-channel';

const log = createLogger('autopost-ghost-connect');
const Input = z.object({
  siteUrl: z.string().max(300), adminKey: z.string().max(200), timezone: z.string().refine(isValidTimeZone).default('UTC'),
}).strict();

export async function connectGhostRoute(req: Request, send: GhostSend = ghostHttps) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  if (!tokenNetworkEnabled('ghost', auth.userId)) return fail(503, 'not_configured', 'This network is not available for this account yet');
  const limit = await rateLimit({ identifier: `social-connect:${auth.userId}`, limit: 10, window: 600 });
  if (!limit.success) return fail(429, 'rate_limited', 'Try again later');
  const body = await readBody(req, Input);
  if (!body.ok) return body.response;
  const base = parseGhostSiteUrl(body.data.siteUrl);
  if (!base) return fail(400, 'ghost_site_invalid', 'Enter the https address of your Ghost site, as the integration page shows it');
  const key = parseGhostAdminKey(body.data.adminKey);
  if (!key) return fail(400, 'ghost_key_invalid', 'Paste the Admin API key of a custom integration (Settings, Integrations)');

  let site;
  try { site = await readGhostSite(base, send); }
  catch (error) {
    log.warn('Ghost site check failed', { reason: failureNote(error) });
    if (error instanceof GhostApiError && error.status < 500) {
      return fail(400, 'ghost_site_invalid', 'This address does not answer as a Ghost site. Copy the API URL from the integration page.');
    }
    return fail(502, 'ghost_unreachable', 'The site did not answer. Check the address or try again in a minute.');
  }
  try { await verifyGhostKey(site.base, key, send); }
  catch (error) {
    log.warn('Ghost key check failed', { reason: failureNote(error) });
    if (error instanceof GhostApiError && (error.status === 401 || error.status === 403)) {
      return fail(400, 'ghost_key_invalid', 'The site does not accept this Admin API key. Copy it again from the integration page.');
    }
    return fail(502, 'ghost_unreachable', 'The site did not answer. Check the address or try again in a minute.');
  }

  const id = ghostChannelId(site.base);
  return saveTokenChannel({
    userId: auth.userId, apiKeyId: auth.apiKeyId, id, platform: 'GHOST', network: 'Ghost', title: site.title, thumbnail: site.icon,
    accessToken: sealGhostKey(auth.userId, id, { base: site.base.href, id: key.id, secret: key.secret }), tokenType: 'admin_api_key',
    timezone: body.data.timezone, audit: { site: site.base.host, keyId: key.id },
  });
}
