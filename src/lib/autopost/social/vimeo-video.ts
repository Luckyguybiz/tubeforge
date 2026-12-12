import { z } from 'zod';
import { VIMEO_ACCEPT } from './vimeo-oauth';
import { isVimeoUrl, type VimeoPrivacy } from './vimeo-input';

export { VIMEO_DESCRIPTION_MAX, VIMEO_TITLE_MAX, isVimeoUrl, vimeoFileAccept, vimeoMediaType, vimeoPrivacies, type VimeoPrivacy } from './vimeo-input';

export class VimeoApiError extends Error {
  constructor(readonly status: number, readonly code: number | null) { super('Vimeo API returned HTTP ' + status + (code ? ' (' + code + ')' : '')); }
}
/** The video exists on Vimeo but its file transfer could not be confirmed. */
export class VimeoTransferError extends Error {
  constructor(readonly link: string, cause: string) { super('Vimeo upload incomplete: ' + cause); }
}

export type VimeoVideoDraft = { videoId: string; link: string; uploadLink: string; size: number };

const created = z.object({
  uri: z.string().regex(/^\/videos\/\d{1,30}$/),
  link: z.string().refine(isVimeoUrl),
  upload: z.object({ approach: z.literal('tus'), upload_link: z.string().refine(isVimeoUrl), size: z.number().int().nonnegative() }),
});

const TUS = { 'Tus-Resumable': '1.0.0' };
const ATTEMPTS = 3;

export class VimeoVideo {
  constructor(private readonly token: string) {}

  /** Creates the video entry. Nothing is published if this throws. */
  async create(input: { size: number; name: string; description: string; privacy: VimeoPrivacy }): Promise<VimeoVideoDraft> {
    if (!Number.isSafeInteger(input.size) || input.size <= 0) throw new Error('Expected a video file');
    const response = await fetch('https://api.vimeo.com/me/videos?fields=uri,link,upload', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: 'Bearer ' + this.token, Accept: VIMEO_ACCEPT, 'Content-Type': 'application/json' },
      body: JSON.stringify({ upload: { approach: 'tus', size: input.size }, ...(input.name ? { name: input.name } : {}), description: input.description, privacy: { view: input.privacy } }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error_code?: unknown } | null;
      throw new VimeoApiError(response.status, typeof body?.error_code === 'number' ? body.error_code : null);
    }
    const video = created.parse(await response.json());
    if (video.upload.size !== input.size) throw new Error('Vimeo registered a different file size');
    return { videoId: video.uri.slice('/videos/'.length), link: video.link, uploadLink: video.upload.upload_link, size: input.size };
  }

  /** Streams the file with tus, resuming from the confirmed offset, and checks the final offset. */
  async transfer(draft: VimeoVideoDraft, file: Blob) {
    if (!isVimeoUrl(draft.uploadLink)) throw new VimeoTransferError(draft.link, 'unexpected upload destination');
    if (file.size !== draft.size) throw new VimeoTransferError(draft.link, 'file changed');
    let offset = 0;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (offset < draft.size) {
        try {
          const patch = await fetch(draft.uploadLink, {
            method: 'PATCH', redirect: 'error', signal: AbortSignal.timeout(15 * 60_000),
            headers: { ...TUS, 'Upload-Offset': String(offset), 'Content-Type': 'application/offset+octet-stream' },
            body: file.slice(offset),
          });
          if (patch.status === 404 || patch.status === 410) throw new VimeoTransferError(draft.link, 'upload link expired');
        } catch (error) {
          if (error instanceof VimeoTransferError) throw error;
          // Network failures fall through to the offset check and resume.
        }
      }
      offset = await this.offset(draft);
      if (offset === draft.size) return;
    }
    throw new VimeoTransferError(draft.link, 'offset ' + offset + ' of ' + draft.size);
  }

  private async offset(draft: VimeoVideoDraft) {
    const head = await fetch(draft.uploadLink, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(30_000), headers: { ...TUS, Accept: VIMEO_ACCEPT } })
      .catch(() => null);
    const value = head?.ok ? head.headers.get('Upload-Offset') : null;
    if (value === null || !/^\d{1,15}$/.test(value)) throw new VimeoTransferError(draft.link, 'offset unavailable');
    const offset = Number(value);
    if (offset > draft.size) throw new VimeoTransferError(draft.link, 'offset beyond file');
    return offset;
  }
}
