import { createLogger } from '@/lib/logger';
import { invalidSignedRequest, metaCallbackPing, readMetaSignedRequest, runMetaCallback, type MetaCallbackKind } from './meta-callbacks';

const log = createLogger('instagram-meta-callbacks');

/**
 * Meta calls these when a person removes the app from Instagram (deauthorize) or asks for their data to be deleted.
 * Both arrive as a form field `signed_request`, signed with the Instagram app secret (same format as Threads).
 * https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
 *
 * The Instagram app is shared with Lucky Team (luckyteam.space), and Meta keeps one URL per app: a request whose
 * signature checks out is also passed on unchanged to Lucky Team's own endpoints. Anything else gets 400 and goes nowhere.
 */
const LUCKY_TEAM = {
  deauthorize: 'https://luckyteam.space/api/instagram/deauthorize',
  deletion: 'https://luckyteam.space/api/instagram/data-deletion',
} as const;

async function forward(kind: MetaCallbackKind, body: string, contentType: string) {
  try {
    const res = await fetch(LUCKY_TEAM[kind], {
      method: 'POST', body, headers: { 'content-type': contentType || 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(5000), redirect: 'manual',
    });
    if (!res.ok) log.warn('Lucky Team forward failed', { kind, status: res.status });
  } catch (error) {
    log.warn('Lucky Team forward failed', { kind, reason: error instanceof Error ? error.name : 'unknown' });
  }
}

/**
 * The channel is found by the id Meta sends: the professional account id our channel carries, or the app-scoped id
 * recorded at connect (meta-app-users.ts).
 */
async function instagramCallback(req: Request, kind: MetaCallbackKind) {
  const { body, contentType, appUserId } = await readMetaSignedRequest(req, 'instagram');
  if (!appUserId) return invalidSignedRequest();
  await forward(kind, body, contentType);
  return runMetaCallback(req, 'instagram', kind, appUserId);
}

/** The person removed the app in Instagram: its token is dead and is deleted, the channel is marked as needing a reconnect. */
export function instagramDeauthorize(req: Request) {
  return instagramCallback(req, 'deauthorize');
}

/** The person asked Meta to delete their data: answered with a status URL and a confirmation code. */
export function instagramDataDeletion(req: Request) {
  return instagramCallback(req, 'deletion');
}

/** Meta sometimes checks that the URL answers before it saves it. */
export function instagramCallbackPing() {
  return metaCallbackPing('Instagram');
}
