import { z } from 'zod';

const id = z.string().regex(/^\d+$/);
const attachment = z.object({ id, url: z.string().url().nullable() });
const visibility = z.enum(['public', 'unlisted', 'private', 'direct']);
const status = z.object({ id, visibility, media_attachments: z.array(z.object({ id })) });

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
    const form = new FormData();
    form.set('file', file, 'video.mp4');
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

  async publish(mediaId: string, caption: string, audience: z.infer<typeof visibility>, jobId: string) {
    const body = { media_ids: [id.parse(mediaId)], status: caption, visibility: visibility.parse(audience) };
    const response = await this.request('/api/v1/statuses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': z.string().min(1).max(128).parse(jobId) },
      body: JSON.stringify(body),
    });
    const published = status.parse(await response.json());
    if (published.visibility !== audience || !published.media_attachments.some(media => media.id === mediaId)) {
      throw new Error('Unexpected Mastodon publication receipt');
    }
    return published.id;
  }
}
