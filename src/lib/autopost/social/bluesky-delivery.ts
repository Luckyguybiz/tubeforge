/**
 * Scheduled delivery of app posts to Bluesky. Every step is saved before it runs:
 * new -> initializing (upload to the video service) -> processing (job polling) -> publishing (createRecord) -> published.
 * The upload is not public, so a lost upload answer may start over. A publish whose answer was lost is never resent:
 * the post key was saved first, so the PDS is asked whether that exact post exists.
 */
import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { localPathFromUrl } from '../media';
import { SocialApiError } from './api';
import { AtprotoHttpError } from './atproto-net';
import { blueskyTextProblem, socialCaption } from './caption';
import { blueskyAccess } from './bluesky-session';
import {
  BLUESKY_VIDEO_BYTES, BLUESKY_VIDEO_TYPES, checkUploadLimits, createPost, findPost, newRecordKey, postRecord, postUrl,
  uploadVideo, videoAspect, videoJob, type BlobRef,
} from './bluesky-video';
import type { Delivery } from './delivery';

const POLL = 20_000;

export interface BlueskyJob { userId: string; channelId: string; videoUrl: string; title: string; description: string | null }

/** A definite HTTP answer is a rejection; anything else (timeouts, 5xx, broken bodies) may be retried or is unknown. */
function blueskyError(error: unknown, uncertain: boolean): SocialApiError {
  if (error instanceof SocialApiError) return error;
  if (error instanceof AtprotoHttpError) {
    if (error.status === 401) return new SocialApiError('auth');
    if (error.status === 429) return new SocialApiError('quota', true, false, 'bluesky_rate_limit');
    if (error.status >= 400 && error.status < 500) return new SocialApiError('rejected', false, false, ('bluesky_' + (error.code || error.status)).slice(0, 80));
  }
  return new SocialApiError('network', !uncertain, uncertain);
}

async function localVideo(videoUrl: string) {
  const path = localPathFromUrl(videoUrl);
  const ext = path?.split('.').pop()?.toLowerCase() ?? '';
  if (!path) throw new SocialApiError('rejected', false, false, 'file_missing');
  if (!BLUESKY_VIDEO_TYPES[ext]) throw new SocialApiError('rejected', false, false, 'bluesky_format');
  let size: number;
  try { size = (await stat(path)).size; } catch { throw new SocialApiError('rejected', false, false, 'file_missing'); }
  if (!size) throw new SocialApiError('rejected', false, false, 'file_missing');
  if (size > BLUESKY_VIDEO_BYTES) throw new SocialApiError('rejected', false, false, 'bluesky_too_large');
  return { path, ext, size, blob: await openAsBlob(path, { type: BLUESKY_VIDEO_TYPES[ext] }) };
}

export async function advanceBlueskyDelivery(state: Delivery, job: BlueskyJob, save: (state: Delivery) => Promise<void>): Promise<Delivery> {
  const persist = async (patch: Partial<Delivery>) => { state = { ...state, ...patch }; await save(state); return state; };
  if (state.stage === 'published') return state;
  const text = socialCaption(job.title, job.description);
  const access = await blueskyAccess(job.userId, job.channelId);

  if (state.stage === 'publishing') {
    // The answer to createRecord was lost. Only a post under the saved key proves it went through.
    if (!state.recordKey || !state.media) throw new SocialApiError('network', false, true, 'unknown_delivery');
    const found = await findPost(access.session.pds, access.did, state.recordKey).catch(() => undefined);
    if (found && found.value.embed?.video?.ref.$link === state.media.ref.$link) {
      return persist({ stage: 'published', remoteId: found.uri, externalUrl: postUrl(access.did, state.recordKey) });
    }
    throw new SocialApiError('network', false, true, 'unknown_delivery');
  }
  if (state.stage !== 'new' && state.startedAt && Date.now() - Date.parse(state.startedAt) > 24 * 3600_000) {
    throw new SocialApiError('rejected', false, false, 'processing_timeout');
  }

  if (state.stage === 'new' || state.stage === 'initializing') {
    if (blueskyTextProblem(text)) throw new SocialApiError('rejected', false, false, 'caption_too_long');
    const file = await localVideo(job.videoUrl);
    await checkUploadLimits(access, file.size).catch(error => { throw blueskyError(error, false); });
    const aspectRatio = await videoAspect(file.path);
    await persist({ stage: 'initializing', startedAt: state.startedAt ?? new Date().toISOString(), ...(aspectRatio ? { aspectRatio } : {}) });
    try {
      const upload = await uploadVideo(access, file.blob, file.ext);
      return persist({ stage: 'processing', providerId: upload.jobId, ...(upload.blob ? { media: upload.blob } : {}),
        nextCheckAt: new Date(Date.now() + (upload.blob ? 0 : POLL)).toISOString() });
    } catch (error) {
      // Nothing is public yet, so the upload may start over.
      await persist({ stage: 'new' });
      throw blueskyError(error, false);
    }
  }

  if (!state.providerId) throw new SocialApiError('invalid_response', false, true);
  let media: BlobRef | undefined = state.media;
  if (!media) {
    const status = await videoJob(state.providerId).catch(error => { throw blueskyError(error, false); });
    if (status.blob) media = status.blob;
    else if (status.state === 'JOB_STATE_FAILED') {
      throw new SocialApiError('rejected', false, false, ('bluesky_' + (status.failureCode || 'processing_failed')).slice(0, 80));
    } else return persist({ nextCheckAt: new Date(Date.now() + POLL).toISOString() });
  }

  const recordKey = newRecordKey();
  await access.assertCurrent();
  await persist({ stage: 'publishing', media, recordKey });
  try {
    const post = await createPost(access, recordKey, postRecord(text, media, state.aspectRatio ?? null));
    return persist({ stage: 'published', remoteId: post.uri, externalUrl: postUrl(access.did, recordKey) });
  } catch (error) {
    const known = blueskyError(error, true);
    if (!known.uncertain && error instanceof AtprotoHttpError) {
      // The PDS answered with a refusal, so nothing was posted. A rejected post starts over (and may be retried by
      // the owner); a rate limit or an expired token keeps the processed video and posts it on the next attempt.
      await persist(known.code === 'rejected'
        ? { stage: 'new', providerId: undefined, media: undefined, recordKey: undefined }
        : { stage: 'processing', recordKey: undefined });
    }
    throw known;
  }
}
