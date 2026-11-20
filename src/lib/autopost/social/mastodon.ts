import { z } from 'zod';

const id = z.string().regex(/^\d+$/);
const attachment = z.object({ id, url: z.string().url().nullable() });
const visibility = z.enum(['public', 'unlisted', 'private', 'direct']);
const status = z.object({ id, visibility, media_attachments: z.array(z.object({ id })) });
const videoNames = new Map([
  ['video/mp4', 'video.mp4'], ['video/quicktime', 'video.mov'], ['video/webm', 'video.webm'],
]);
const instanceConfig = z.object({
  configuration: z.object({ media_attachments: z.object({
    video_size_limit: z.number().int().positive(), supported_mime_types: z.array(z.string()),
  }) }),
});

// Credentials are issued by this instance and must never follow a redirect.
export class MastodonClient {
  constructor(private readonly token: string) {}

  private async request(path: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    headers.set('Authorization', 'Bearer ' + this.token);
    const result = await fetch('https://mastodon.social' + path, {
      ...options, headers, redirect: 'error', signal: AbortSignal.timeout(90_000),
    });
    if (!result.ok) throw new Error('Mastodon request returned HTTP ' + result.status);
    return result;
  }

  async upload(file: Blob, description: string) {
    const filename = videoNames.get(file.type);
    if (!filename || !file.size) throw new Error('Empty video or unsupported file type');
    const instance = await fetch('https://mastodon.social/api/v2/instance', {
      redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    if (!instance.ok) throw new Error('Mastodon limits unavailable: HTTP ' + instance.status);
    const limits = instanceConfig.parse(await instance.json()).configuration.media_attachments;
    if (!limits.supported_mime_types.includes(file.type)) throw new Error('Video type unavailable on mastodon.social');
    if (file.size > limits.video_size_limit) throw new Error('Mastodon video size limit: ' + limits.video_size_limit + ' bytes');
    const form = new FormData();
    form.set('file', file, filename);
    form.set('description', description);
    const response = await this.request('/api/v2/media', { method: 'POST', body: form });
    return attachment.parse(await response.json()).id;
  }

  async ready(mediaId: string) {
    const response = await this.request('/api/v1/media/' + id.parse(mediaId));
    if (response.status === 206) return false;
    const media = attachment.parse(await response.json());
    if (media.id !== mediaId) throw new Error('Unexpected Mastodon attachment');
    return media.url !== null;
  }

  private async submit(mediaId: string, caption: string, audience: z.infer<typeof visibility>, jobId: string, scheduledAt?: string) {
    const body = {
      media_ids: [id.parse(mediaId)], status: caption, visibility: visibility.parse(audience),
      ...(scheduledAt ? { scheduled_at: scheduledAt } : {}),
    };
    const response = await this.request('/api/v1/statuses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': z.string().min(1).max(128).parse(jobId) },
      body: JSON.stringify(body),
    });
    return response.json();
  }

  async publish(mediaId: string, caption: string, audience: z.infer<typeof visibility>, jobId: string) {
    const published = status.parse(await this.submit(mediaId, caption, audience, jobId));
    if (published.visibility !== audience || !published.media_attachments.some(media => media.id === mediaId)) {
      throw new Error('Unexpected Mastodon publication receipt');
    }
    return published.id;
  }

  async cancelScheduled(scheduledId: string) {
    const response = await this.request('/api/v1/scheduled_statuses/' + id.parse(scheduledId), { method: 'DELETE' });
    if (response.status !== 200) throw new Error('Mastodon cancellation unconfirmed');
  }

  async schedule(mediaId: string, caption: string, audience: z.infer<typeof visibility>, jobId: string, when: Date) {
    if (!Number.isFinite(when.getTime()) || when.getTime() - Date.now() < 5 * 60_000) {
      throw new Error('Mastodon scheduling requires at least five minutes of lead time');
    }
    const receipt = z.object({
      id, scheduled_at: z.string().datetime({ offset: true }), params: z.object({ visibility }),
      media_attachments: z.array(z.object({ id })),
    }).parse(await this.submit(mediaId, caption, audience, jobId, when.toISOString()));
    if (Date.parse(receipt.scheduled_at) !== when.getTime() || receipt.params.visibility !== audience ||
        !receipt.media_attachments.some(media => media.id === mediaId)) {
      throw new Error('Unexpected Mastodon scheduling receipt');
    }
    return { scheduledId: receipt.id, scheduledAt: receipt.scheduled_at };
  }
}
