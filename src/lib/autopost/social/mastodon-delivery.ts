import { SocialApiError } from './api';
import type { MastodonClient } from './mastodon';

type New = { stage: 'new' };
type Processing = { stage: 'processing'; mediaId: string; startedAt: number; nextCheckAt: number };
type Publishing = { stage: 'publishing'; mediaId: string };
type Published = { stage: 'published'; mediaId: string; remoteId: string };
export type MastodonDelivery = New | Processing | Publishing | Published;

export async function advanceMastodonDelivery(
  state: MastodonDelivery,
  input: { jobId: string; caption: string; description: string;
    visibility: Parameters<MastodonClient['publish']>[2]; openFile: () => Promise<Blob> },
  client: Pick<MastodonClient, 'upload' | 'ready' | 'publish'>,
  save: (next: MastodonDelivery) => Promise<void>,
): Promise<MastodonDelivery> {
  const now = Date.now();
  if (state.stage === 'published') return state;
  if (state.stage === 'publishing') throw new SocialApiError('network', false, true, 'unknown_delivery');

  if (state.stage === 'new') {
    // A detached upload is not a post. No status is created until its media ID is durable.
    const mediaId = await client.upload(await input.openFile(), input.description);
    const next: Processing = { stage: 'processing', mediaId, startedAt: now, nextCheckAt: now + 60_000 };
    await save(next);
    return next;
  }

  if (now - state.startedAt >= 24 * 3600_000) throw new SocialApiError('rejected', false, false, 'processing_timeout');
  if (now < state.nextCheckAt) return state;
  if (!await client.ready(state.mediaId)) {
    const next = { ...state, nextCheckAt: now + 60_000 };
    await save(next);
    return next;
  }

  await save({ stage: 'publishing', mediaId: state.mediaId });
  const remoteId = await client.publish(state.mediaId, input.caption, input.visibility, input.jobId);
  const next: Published = { stage: 'published', mediaId: state.mediaId, remoteId };
  await save(next);
  return next;
}
