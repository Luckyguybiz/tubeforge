import { z } from 'zod';

const videoUrn = z.string().regex(/^urn:li:video:[\w-]+$/);
const personUrn = z.string().regex(/^urn:li:person:[\w-]+$/);
const uploadPlan = z.object({ value: z.object({
  video: videoUrn, uploadToken: z.string(), uploadUrlsExpireAt: z.number(),
  uploadInstructions: z.array(z.object({
    firstByte: z.number().int().nonnegative(), lastByte: z.number().int().nonnegative(), uploadUrl: z.string().url(),
  })).nonempty(),
}) });

export class LinkedInMemberVideo {
  constructor(private readonly token: string, private readonly owner: string) { personUrn.parse(owner); }

  private async api(path: string, body?: object) {
    const response = await fetch('https://api.linkedin.com/rest/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: 'Bearer ' + this.token, 'LinkedIn-Version': '202610', 'X-Restli-Protocol-Version': '2.0.0',
        ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error('LinkedIn video API returned HTTP ' + response.status);
    return response;
  }

  async upload(file: Blob) {
    if (file.size === 0) throw new Error('Empty video');
    const init = await this.api('videos?action=initializeUpload', { initializeUploadRequest: {
      owner: this.owner, fileSizeBytes: file.size, uploadCaptions: false, uploadThumbnail: false,
    } });
    const plan = uploadPlan.parse(await init.json()).value;
    let offset = 0;
    for (const part of plan.uploadInstructions) {
      const url = new URL(part.uploadUrl);
      if (url.origin !== 'https://www.linkedin.com' || !url.pathname.startsWith('/dms-uploads/') || url.username || url.password) {
        throw new Error('Unexpected LinkedIn upload destination');
      }
      if (offset >= file.size || part.firstByte !== offset || part.lastByte < offset) throw new Error('Invalid LinkedIn byte ranges');
      offset = Math.min(file.size, part.lastByte + 1);
    }
    if (offset !== file.size) throw new Error('Incomplete LinkedIn upload instructions');
    const uploadedPartIds: string[] = [];
    for (const part of plan.uploadInstructions) {
      if (Date.now() >= plan.uploadUrlsExpireAt) throw new Error('LinkedIn upload instructions expired');
      const response = await fetch(part.uploadUrl, { method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(90_000),
        headers: { 'Content-Type': 'application/octet-stream' }, body: file.slice(part.firstByte, part.lastByte + 1),
      });
      if (!response.ok) throw new Error('LinkedIn upload returned HTTP ' + response.status);
      const etag = response.headers.get('ETag')?.trim().replace(/^"(.*)"$/, '$1');
      if (!etag) throw new Error('Missing LinkedIn part receipt');
      uploadedPartIds.push(etag);
    }
    await this.api('videos?action=finalizeUpload', { finalizeUploadRequest: { video: plan.video, uploadToken: plan.uploadToken, uploadedPartIds } });
    return plan.video;
  }

  async ready(video: string) {
    const response = await this.api('videos/' + encodeURIComponent(videoUrn.parse(video)));
    const asset = z.object({ id: videoUrn, owner: personUrn, status: z.enum(['WAITING_UPLOAD','PROCESSING','PROCESSING_FAILED','AVAILABLE']) }).parse(await response.json());
    if (asset.id !== video || asset.owner !== this.owner) throw new Error('Unexpected LinkedIn video owner or ID');
    if (asset.status === 'PROCESSING_FAILED') throw new Error('LinkedIn could not process the video');
    return asset.status === 'AVAILABLE';
  }

  async publish(video: string, commentary: string, visibility: 'PUBLIC' | 'CONNECTIONS') {
    const postId = await this.publishWhenReady(video, commentary, visibility);
    if (!postId) throw new Error('LinkedIn video is still processing');
    return postId;
  }

  async publishWhenReady(video: string, commentary: string, visibility: 'PUBLIC' | 'CONNECTIONS', beforePost?: () => Promise<void>) {
    const audience = z.enum(['PUBLIC', 'CONNECTIONS']).parse(visibility);
    if (!await this.ready(video)) return null;
    await beforePost?.();
    const response = await this.api('posts', {
      author: this.owner, commentary, visibility: audience,
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { media: { id: video } }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
    });
    const postId = response.headers.get('x-restli-id');
    if (response.status !== 201 || !postId || !/^urn:li:(share|ugcPost):\d+$/.test(postId)) {
      throw new Error('LinkedIn did not confirm the post ID. Check the profile before retrying.');
    }
    return postId;
  }

}
