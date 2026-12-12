import { invalidSignedRequest, parseMetaSignedRequest, readMetaSignedRequest, runMetaCallback, type MetaCallbackKind } from './meta-callbacks';

/**
 * Meta calls these when a person removes Auto Post Scheduler from Threads (uninstall) or asks for their data to be
 * deleted (delete). Both arrive as a form field `signed_request`, signed with the Threads app secret. Threads sends the
 * same user id that /me returns at connect, so it is the id in the channel (`threads:<id>`).
 * https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
 */
export const parseThreadsSignedRequest = parseMetaSignedRequest;

async function threadsCallback(req: Request, kind: MetaCallbackKind) {
  const { appUserId } = await readMetaSignedRequest(req, 'threads');
  if (!appUserId) return invalidSignedRequest();
  return runMetaCallback(req, 'threads', kind, appUserId);
}

/** The person removed the app in Threads: its token is dead and is deleted, the channel is marked as needing a reconnect. */
export function threadsUninstall(req: Request) {
  return threadsCallback(req, 'deauthorize');
}

/** The person asked Meta to delete their data: answered with a status URL and a code they can quote to support. */
export function threadsDataDeletion(req: Request) {
  return threadsCallback(req, 'deletion');
}
