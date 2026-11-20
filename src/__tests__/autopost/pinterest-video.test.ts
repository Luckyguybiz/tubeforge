// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {PinterestVideo} from '@/lib/autopost/social/pinterest-video';

const api=new PinterestVideo('fixture');
const plan={media_id:'12',media_type:'video',upload_url:'https://pinterest-media-upload.s3-accelerate.amazonaws.com/',upload_parameters:{key:'fixture',policy:'signed'}};
const file=new Blob(['video'],{type:'video/mp4'});
afterEach(()=>vi.unstubAllGlobals());
it('uses the storage form without the member token and creates a Pin on the selected board',async()=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json(plan)).mockResolvedValueOnce(new Response(null,{status:204}))
   .mockResolvedValueOnce(Response.json({media_id:'12',media_type:'video',status:'succeeded'}))
   .mockResolvedValueOnce(Response.json({id:'43',board_id:'21'})); vi.stubGlobal('fetch',req);
 expect(await api.upload(file)).toBe('12');
 const opts=req.mock.calls[1][1];expect(opts.headers).toBeUndefined();expect([...opts.body.keys()]).toEqual(['key','policy','file']);
 expect(await api.createPin('12','21','Clip','Caption')).toBe('43');
 expect(JSON.parse(req.mock.calls[3][1].body).media_source.media_id).toBe('12');
});
it('rejects an unrecognized upload host before transferring media',async()=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json({...plan,upload_url:'https://example.invalid/'})); vi.stubGlobal('fetch',req);
 await expect(api.upload(file)).rejects.toThrow('destination');expect(req).toHaveBeenCalledTimes(1);
});
it.each(['registered','processing','failed'])('does not create a Pin for %s media',async status=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json({media_id:'12',media_type:'video',status}));vi.stubGlobal('fetch',req);
 await expect(api.createPin('12','21','Test','')).rejects.toThrow();expect(req).toHaveBeenCalledTimes(1);
});
