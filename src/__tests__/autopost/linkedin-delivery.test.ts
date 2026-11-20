// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { advanceLinkedInDelivery, type LinkedInDelivery } from '@/lib/autopost/social/linkedin-delivery';
import { LinkedInMemberVideo } from '@/lib/autopost/social/linkedin-video';

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()});
function fixture(){
  vi.useFakeTimers();
  const owner='urn:li:person:test', video='urn:li:video:abc';
  const client=new LinkedInMemberVideo('fixture',owner);
  vi.spyOn(client,'upload').mockResolvedValue(video);
  const input={scheduledAt:Date.now()+120000,caption:'Demo',audience:'CONNECTIONS' as const,openFile:vi.fn(async()=>new Blob(['video']))};
  let state:LinkedInDelivery={stage:'queued'};
  const save=vi.fn(async(next:LinkedInDelivery)=>{state=next;});
  return {input,owner,video,save,tick:()=>advanceLinkedInDelivery(state,input,client,save)};
}
it('waits for its slot and stores the confirmation only after an available owned video is posted',async()=>{
  const f=fixture(),req=vi.fn();vi.stubGlobal('fetch',req);
  await f.tick();expect(f.input.openFile).not.toHaveBeenCalled();
  vi.advanceTimersByTime(120000);await f.tick();
  vi.advanceTimersByTime(60000);req.mockResolvedValueOnce(Response.json({id:f.video,owner:f.owner,status:'PROCESSING'}));await f.tick();
  vi.advanceTimersByTime(60000);req.mockResolvedValueOnce(Response.json({id:f.video,owner:f.owner,status:'AVAILABLE'}))
    .mockResolvedValueOnce(new Response(null,{status:201,headers:{'x-restli-id':'urn:li:share:19'}}));
  await f.tick();expect((await f.tick()).stage).toBe('published');
  expect(f.save.mock.calls.map(([s])=>s.stage)).toEqual(['processing','processing','publishing','published']);
  expect(req.mock.calls.filter(([,opts])=>opts.method==='POST')).toHaveLength(1);
});
it('does not resend an unconfirmed post after restart',async()=>{
  const f=fixture(),req=vi.fn();vi.stubGlobal('fetch',req);
  vi.advanceTimersByTime(120000);await f.tick();
  vi.advanceTimersByTime(60000);req.mockResolvedValueOnce(Response.json({id:f.video,owner:f.owner,status:'AVAILABLE'}))
    .mockRejectedValueOnce(new Error('connection interrupted'));
  await expect(f.tick()).rejects.toThrow('interrupted');
  await expect(f.tick()).rejects.toMatchObject({uncertain:true,providerCode:'unknown_delivery'});
  expect(req).toHaveBeenCalledTimes(2);
});
