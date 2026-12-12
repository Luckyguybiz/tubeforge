import { z } from 'zod';

const id = z.string().regex(/^\d{1,90}$/);
const receipt = z.object({ id });
export class ThreadsVideo {
  constructor(private readonly token:string) {}

  private async request(path:string, params:Record<string,string>, method:'GET'|'POST', timeout=30_000) {
    const url = new URL('/v1.0/'+path,'https://graph.threads.com');
    const form = new URLSearchParams(params);
    if (method==='GET') url.search=form.toString();
    const response = await fetch(url,{method,headers:{Authorization:'Bearer '+this.token},
      ...(method==='POST' ? {body:form} : {}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout)});
    if (!response.ok) throw new Error('Threads returned HTTP '+response.status);
    return response.json();
  }

  async prepare(videoUrl:string,caption:string) {
    return receipt.parse(await this.request('me/threads',{media_type:'VIDEO',video_url:videoUrl,...(caption ? {text:caption} : {})},'POST')).id;
  }

  async permalink(postId:string) {
    const post = receipt.extend({permalink:z.string().url()}).parse(
      await this.request(id.parse(postId),{fields:'id,permalink'},'GET',3000)
    );
    const link = new URL(post.permalink);
    if (post.id !== postId || !['https://threads.com','https://www.threads.com','https://threads.net','https://www.threads.net'].includes(link.origin)
        || link.username || link.password || !/^\/@[\w.]+\/post\/[\w-]+\/?$/.test(link.pathname)) return null;
    return link.origin + link.pathname;
  }

  async publishWhenReady(containerId:string, beforePublish:()=>Promise<void>) {
    const result = z.object({id,status:z.string()}).parse(await this.request(id.parse(containerId),{fields:'id,status'},'GET'));
    if (result.id!==containerId) throw new Error('Unexpected Threads container');
    if (result.status==='IN_PROGRESS') return null;
    if (result.status!=='FINISHED') throw new Error('Threads container unavailable');
    await beforePublish();
    return receipt.parse(await this.request('me/threads_publish',{creation_id:containerId},'POST')).id;
  }
}
