/**
 * Scheduled delivery of app posts to Misskey: new -> drive upload -> processing (file id saved) -> publishing -> published.
 *
 * drive/files/create stores the file and its thumbnail before it answers, so the note can follow at once. An upload is
 * not a post, so a lost upload is simply repeated. The step is saved before notes/create; a definite refusal keeps the
 * uploaded file for the next attempt, a lost answer is reported and never resent (notes/create has no idempotency key).
 */
import { db } from '@/server/db';
import { SocialApiError } from './api';
import { characters, socialCaption } from './caption';
import { misskeyEnabled } from './config';
import type { Delivery } from './delivery';
import { InstanceHttpError, instanceJson, instanceRequest, multipartBody, uploadDeadlineMs } from './instance-net';
import { channelAccount, localVideo, typeAllowed } from './instance-profile';
import { MISSKEY_PROVIDER, misskeyApi, misskeyHostOf, MisskeyProfile } from './misskey-auth';
import { openToken } from './security';
import { z } from 'zod';

export interface InstanceJob { userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

async function misskeyAccess(userId: string, channelId: string) {
  if (!misskeyEnabled(userId)) throw new SocialApiError('auth', false, false, 'client_changed');
  const found = await channelAccount(MisskeyProfile, userId, 'misskey', channelId);
  // The server is part of the channel id; the profile and the row must name the same one.
  if (!found?.row.access_token || found.profile.host !== found.row.session_state || found.profile.host !== misskeyHostOf(channelId)) {
    throw new SocialApiError('auth');
  }
  const { row, profile } = found;
  return {
    profile, host: profile.host, token: openToken(row.access_token!, `${userId}:misskey:${channelId}:access`),
    async assertCurrent() {
      if (!misskeyEnabled(userId) || !await db.account.findFirst({ where: { id: row.id, userId, provider: MISSKEY_PROVIDER }, select: { id: true } })) {
        throw new SocialApiError('auth');
      }
    },
  };
}

/**
 * Maps a Misskey answer. `mutating` marks notes/create: after it, a failure without a definite answer may have posted.
 * Codes from the API: AUTHENTICATION_FAILED, CREDENTIAL_REQUIRED and PERMISSION_DENIED (the token), RATE_LIMIT_EXCEEDED,
 * MAX_FILE_SIZE_EXCEEDED, NO_FREE_SPACE, UNALLOWED_FILE_TYPE, INAPPROPRIATE and NO_SUCH_FILE (drive and note checks).
 */
export function misskeyError(error: unknown, mutating: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof InstanceHttpError) {
    const { status, code } = error;
    if (status === 401 || ['AUTHENTICATION_FAILED', 'CREDENTIAL_REQUIRED', 'PERMISSION_DENIED'].includes(code)) return new SocialApiError('auth');
    if (status === 429 || code === 'RATE_LIMIT_EXCEEDED') return new SocialApiError('quota', true, false, 'misskey_rate_limit');
    const known: Record<string, string> = {
      MAX_FILE_SIZE_EXCEEDED: 'misskey_too_large', NO_FREE_SPACE: 'misskey_drive_full', UNALLOWED_FILE_TYPE: 'misskey_file_type',
      INAPPROPRIATE: 'misskey_inappropriate', YOUR_ACCOUNT_SUSPENDED: 'misskey_account_suspended', YOUR_ACCOUNT_MOVED: 'misskey_account_moved',
      ROLE_PERMISSION_DENIED: 'misskey_role_denied', CONTAINS_PROHIBITED_WORDS: 'misskey_prohibited_words',
    };
    if (known[code]) return new SocialApiError('rejected', false, false, known[code]);
    if (status >= 400 && status < 500) return new SocialApiError('rejected', false, false, `misskey_${status}${code ? '_' + code.toLowerCase() : ''}`.slice(0, 80));
  }
  return mutating ? new SocialApiError('network', false, true, 'unknown_delivery') : new SocialApiError('network', true);
}

const DriveFile = z.object({ id: z.string().regex(/^[A-Za-z0-9]{1,32}$/) }).passthrough();
const Created = z.object({ createdNote: z.object({ id: z.string().regex(/^[A-Za-z0-9]{1,32}$/) }).passthrough() }).passthrough();

export async function misskeyUpload(host: string, token: string, file: { filename: string; blob: Blob }) {
  const form = multipartBody({ name: file.filename, isSensitive: 'false' }, { field: 'file', filename: file.filename, blob: file.blob });
  const response = await instanceRequest(host, '/api/drive/files/create', {
    method: 'POST', body: form.blob, deadlineMs: uploadDeadlineMs(form.blob.size),
    headers: { 'Content-Type': form.contentType, Authorization: 'Bearer ' + token },
  });
  const json = instanceJson(response);
  if (response.status < 200 || response.status >= 300) {
    const code = (json as { error?: { code?: unknown } } | null)?.error?.code;
    throw new InstanceHttpError('Misskey', 'drive/files/create', response.status,
      typeof code === 'string' && /^[A-Z0-9_]{1,80}$/.test(code) ? code : '');
  }
  return DriveFile.parse(json).id;
}

export async function advanceMisskeyDelivery(state: Delivery, job: InstanceJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  // notes/create was sent and its answer lost: the owner checks the account before retrying.
  if (state.stage === 'publishing' || state.stage === 'initializing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const access = await misskeyAccess(job.userId, job.channelId);
  const text = socialCaption(job.title, job.description);
  if (characters(text) > access.profile.textMax) throw new SocialApiError('rejected', false, false, 'caption_too_long');

  if (state.stage === 'new' || !state.providerId) {
    const file = await localVideo(job.videoUrl);
    if (!typeAllowed(file.type, access.profile.types)) throw new SocialApiError('rejected', false, false, 'misskey_file_type');
    if (access.profile.fileBytes && file.size > access.profile.fileBytes) throw new SocialApiError('rejected', false, false, 'misskey_too_large');
    await access.assertCurrent();
    let fileId: string;
    try { fileId = await misskeyUpload(access.host, access.token, file); }
    catch (error) { throw misskeyError(error, false); }
    await persist({ stage: 'processing', providerId: fileId, startedAt: new Date().toISOString() });
  }

  await access.assertCurrent();
  await persist({ stage: 'publishing' });
  let noteId: string;
  try {
    noteId = Created.parse(await misskeyApi(access.host, 'notes/create',
      { ...(text ? { text } : {}), fileIds: [state.providerId], visibility: 'public' }, access.token, 'notes/create')).createdNote.id;
  } catch (error) {
    const known = misskeyError(error, true);
    if (known.uncertain) throw known;
    // A definite refusal: nothing was posted. A file deleted from the drive in between is uploaded again.
    const gone = error instanceof InstanceHttpError && error.code === 'NO_SUCH_FILE';
    await persist(gone ? { stage: 'new', providerId: undefined } : { stage: 'processing' });
    throw gone ? new SocialApiError('network', true) : known;
  }
  return persist({ stage: 'published', remoteId: noteId, externalUrl: `https://${access.host}/notes/${noteId}` });
}
