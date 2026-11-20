import { linkedInDeliveryAccess } from './linkedin-delivery-access';
import { SocialApiError } from './api';

export type LinkedInDelivery =
  | { stage:'queued' }
  | { stage:'processing'; video:string; uploadedAt:number; nextCheckAt:number }
  | { stage:'publishing'; video:string }
  | { stage:'published'; video:string; postId:string };

export async function advanceLinkedInDelivery(
  state: LinkedInDelivery,
  input: { userId:string; accountId:string; scheduledAt:number; caption:string; audience:'PUBLIC' | 'CONNECTIONS'; openFile:()=>Promise<Blob> },
  save: (state:LinkedInDelivery)=>Promise<void>,
): Promise<LinkedInDelivery> {
  if (state.stage === 'published') return state;
  if (state.stage === 'publishing') throw new SocialApiError('network', false, true, 'unknown_delivery');
  const now = Date.now();
  if (!Number.isFinite(input.scheduledAt)) throw new Error('Invalid LinkedIn scheduled time');
  if (now < input.scheduledAt) return state;
  if (state.stage === 'queued') {
    const access = await linkedInDeliveryAccess(input.userId,input.accountId);
    const file = await input.openFile();
    await access.assertCurrent();
    const video = await access.client.upload(file);
    const next: LinkedInDelivery = {stage:'processing', video, uploadedAt:now, nextCheckAt:now + 60_000};
    await save(next);
    return next;
  }
  if (now - state.uploadedAt >= 24*3600_000) throw new SocialApiError('rejected', false, false, 'processing_timeout');
  if (now < state.nextCheckAt) return state;
  const access = await linkedInDeliveryAccess(input.userId,input.accountId);
  const postId = await access.client.publishWhenReady(state.video, input.caption, input.audience,
    async () => {
      await access.assertCurrent();
      await save({stage:'publishing',video:state.video});
    });
  const next: LinkedInDelivery = postId
    ? {stage:'published',video:state.video,postId}
    : {...state,nextCheckAt:now+60_000};
  await save(next);
  return next;
}
