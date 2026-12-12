import { z } from 'zod';
import { pinterestSecretBoards } from './pinterest-oauth';

const id = z.string().regex(/^\d+$/);
const board = z.object({ id, name:z.string().min(1), privacy:z.enum(['PUBLIC','PROTECTED','SECRET']) });
export type PinterestBoard = z.infer<typeof board>;
const boardPage = z.object({items:z.array(board),bookmark:z.string().nullish()});
const registration = z.object({ media_id:id, media_type:z.literal('video'), upload_url:z.string().url(),
  upload_parameters:z.record(z.string(),z.string()) });
export class PinterestApiError extends Error {
  constructor(readonly status: number) { super('Pinterest API returned HTTP '+status); }
}
export class PinterestVideo {
  constructor(private readonly token: string, private readonly scope: string) {}

  private async api(path: string, body?: object) {
    const response = await fetch('https://api.pinterest.com/v5/'+path, {
      method:body?'POST':'GET', redirect:'error', signal:AbortSignal.timeout(30_000),
      headers:{Authorization:'Bearer '+this.token,...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,
    });
    if(!response.ok) throw new PinterestApiError(response.status);
    return response.json();
  }

  async boards(bookmark?: string) {
    const params = new URLSearchParams({ page_size:'25',privacy:pinterestSecretBoards(this.scope) ? 'PUBLIC_AND_SECRET' : 'PUBLIC' });
    if (bookmark) params.set('bookmark', bookmark);
    const page = boardPage.parse(await this.api('boards?' + params));
    return { boards:page.items.filter(b => b.privacy === 'PUBLIC' || (b.privacy === 'SECRET' && pinterestSecretBoards(this.scope))), nextBookmark:page.bookmark || null };
  }

  async upload(file: Blob) {
    if(!file.size || !file.type.startsWith('video/')) throw new Error('Expected a video file');
    const plan = registration.parse(await this.api('media',{media_type:'video'}));
    const url = new URL(plan.upload_url);
    if(url.origin!=='https://pinterest-media-upload.s3-accelerate.amazonaws.com' || url.username || url.password) {
      throw new Error('Unexpected Pinterest upload destination');
    }
    const data = new FormData();
    for(const [key,value] of Object.entries(plan.upload_parameters)) data.append(key,value);
    data.append('file',file,'video');
    const response = await fetch(url,{method:'POST',body:data,redirect:'error',signal:AbortSignal.timeout(90_000)});
    if(!response.ok) throw new Error('Pinterest media upload returned HTTP '+response.status);
    return plan.media_id;
  }

  async ready(mediaId: string) {
    const media = z.object({media_id:id,media_type:z.literal('video'),status:z.enum(['registered','processing','succeeded','failed'])})
      .parse(await this.api('media/'+id.parse(mediaId)));
    if(media.media_id!==mediaId || media.status==='failed') throw new Error('Pinterest media was not processed');
    return media.status==='succeeded';
  }

  async createPin(mediaId:string,selected:Pick<PinterestBoard, 'id' | 'privacy'>,title:string,description:string) {
    const pin = await this.createPinWhenReady(mediaId, selected, title, description);
    if (!pin) throw new Error('Pinterest video is still processing');
    return pin;
  }

  /**
   * Confirms the chosen board is still there with the same visibility. Apps created after 14 September 2026 get 403
   * (PINNER_DATA_ACCESS_DENIED) when they read a board of an account that is not a business account: the board cannot be
   * confirmed then ('unreadable'), and the Pin goes to the board the person chose; the pin request itself decides.
   */
  async checkBoard(selected:Pick<PinterestBoard, 'id' | 'privacy'>): Promise<'confirmed' | 'unreadable'> {
    const boardId = id.parse(selected.id);
    if (selected.privacy !== 'PUBLIC' && !(selected.privacy === 'SECRET' && pinterestSecretBoards(this.scope))) throw new Error('Pinterest board access unavailable');
    let found: unknown;
    try { found = await this.api('boards/' + boardId); }
    catch (error) {
      // Checked by field: instanceof is not reliable in the standalone bundle.
      if ((error as { status?: unknown } | null)?.status === 403) return 'unreadable';
      throw error;
    }
    const current = board.parse(found);
    if (current.id !== boardId || current.privacy !== selected.privacy) {
      throw new Error('Confirm the Pinterest board and its current visibility');
    }
    return 'confirmed';
  }

  async createPinWhenReady(mediaId:string, selected:Pick<PinterestBoard,'id'|'privacy'>, title:string, description:string, beforePost?:()=>Promise<void>, link?:string) {
    if (selected.privacy !== 'PUBLIC' && !(selected.privacy === 'SECRET' && pinterestSecretBoards(this.scope))) throw new Error('Pinterest board access unavailable');
    if (!await this.ready(mediaId)) return null;
    await this.checkBoard(selected);
    const boardId = selected.id;
    await beforePost?.();
    // The title is optional on a Pin: a post without one sends no title field at all, never an empty string.
    const pin=z.object({id,board_id:id}).parse(await this.api('pins',{
      board_id:boardId,...(title.trim() ? {title:title.trim()} : {}),description,...(link ? {link} : {}),
      media_source:{source_type:'video_id',media_id:mediaId,cover_image_key_frame_time:0},
    }));
    if(pin.board_id!==boardId) throw new Error('Pinterest returned a different destination board');
    return pin.id;
  }
}
