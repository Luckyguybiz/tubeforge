// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {PinterestVideo} from '@/lib/autopost/social/pinterest-video';

const api=new PinterestVideo('fixture','boards:read_secret,pins:write_secret');
const plan={media_id:'12',media_type:'video',upload_url:'https://pinterest-media-upload.s3-accelerate.amazonaws.com/',upload_parameters:{key:'fixture',policy:'signed'}};
const selected={id:'21',name:'Demo',privacy:'SECRET'} as const;
const file=new Blob(['video'],{type:'video/mp4'});
afterEach(()=>vi.unstubAllGlobals());
it('uses the storage form without the member token and creates a Pin on the selected board',async()=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json(plan)).mockResolvedValueOnce(new Response(null,{status:204}))
   .mockResolvedValueOnce(Response.json({media_id:'12',media_type:'video',status:'succeeded'}))
   .mockResolvedValueOnce(Response.json(selected)).mockResolvedValueOnce(Response.json({id:'43',board_id:'21'})); vi.stubGlobal('fetch',req);
 expect(await api.upload(file)).toBe('12');
 const opts=req.mock.calls[1][1];expect(opts.headers).toBeUndefined();expect([...opts.body.keys()]).toEqual(['key','policy','file']);
 expect(await api.createPin('12',selected,'Clip','Caption')).toBe('43');
 expect(JSON.parse(req.mock.calls[4][1].body).media_source.media_id).toBe('12');
});
it('rejects an unrecognized upload host before transferring media',async()=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json({...plan,upload_url:'https://example.invalid/'})); vi.stubGlobal('fetch',req);
 await expect(api.upload(file)).rejects.toThrow('destination');expect(req).toHaveBeenCalledTimes(1);
});
it.each(['registered','processing','failed'])('does not create a Pin for %s media',async status=>{
 const req=vi.fn().mockResolvedValueOnce(Response.json({media_id:'12',media_type:'video',status}));vi.stubGlobal('fetch',req);
 await expect(api.createPin('12',selected,'Test','')).rejects.toThrow();expect(req).toHaveBeenCalledTimes(1);
});

it('lists board visibility and round-trips opaque bookmarks through an empty final page',async()=>{
  const req=vi.fn().mockResolvedValueOnce(Response.json({items:[selected],bookmark:'opaque+/=&'}))
    .mockResolvedValueOnce(Response.json({items:[],bookmark:null}));
  vi.stubGlobal('fetch',req);
  const first=await api.boards();
  expect(first.boards).toEqual([selected]);
  expect(await api.boards(first.nextBookmark!)).toEqual({boards:[],nextBookmark:null});
  const query=new URL(req.mock.calls[1][0]).searchParams;
  expect(query.get('bookmark')).toBe('opaque+/=&');
  expect(query.get('privacy')).toBe('PUBLIC_AND_SECRET');
});
it.each([{...selected,privacy:'PUBLIC'},{...selected,id:'99'}])('stops before creation if the confirmed destination changed',async current=>{
  const req=vi.fn().mockResolvedValueOnce(Response.json({media_id:'12',media_type:'video',status:'succeeded'}))
    .mockResolvedValueOnce(Response.json(current));
  vi.stubGlobal('fetch',req);
  await expect(api.createPin('12',selected,'Demo','')).rejects.toThrow('Confirm');
  expect(req.mock.calls.every(([,options])=>options.method==='GET')).toBe(true);
});

it('excludes secret boards and stops before dispatch when secret posting was not granted',async()=>{
 const limited=new PinterestVideo('fixture','boards:read pins:write');
 const req=vi.fn().mockResolvedValueOnce(Response.json({items:[selected,{...selected,id:'22',privacy:'PUBLIC'}]}));
 vi.stubGlobal('fetch',req);
 expect((await limited.boards()).boards.map(b=>b.id)).toEqual(['22']);
 expect(new URL(req.mock.calls[0][0]).searchParams.get('privacy')).toBe('PUBLIC');
 await expect(limited.createPin('12',selected,'Demo','')).rejects.toThrow('access');
 expect(req).toHaveBeenCalledTimes(1);
});

// Apps created after 14 September 2026 get 403 PINNER_DATA_ACCESS_DENIED when they read a board of an account that is
// not a business account. The board the person chose is used as is; the pin request itself is the final answer.
it('pins to the chosen board when Pinterest refuses to read boards of a personal account',async()=>{
  const req=vi.fn().mockResolvedValueOnce(Response.json({media_id:'12',media_type:'video',status:'succeeded'}))
    .mockResolvedValueOnce(Response.json({code:2,message:'PINNER_DATA_ACCESS_DENIED'},{status:403}))
    .mockResolvedValueOnce(Response.json({id:'44',board_id:'21'}));
  vi.stubGlobal('fetch',req);
  const before=vi.fn(async()=>undefined);
  expect(await api.createPinWhenReady('12',selected,'Clip','Caption',before)).toBe('44');
  expect(before).toHaveBeenCalledTimes(1);
  expect(req.mock.calls[1][0]).toBe('https://api.pinterest.com/v5/boards/21');
  expect(JSON.parse(req.mock.calls[2][1].body)).toMatchObject({board_id:'21',title:'Clip',description:'Caption'});
});
it('treats only a refused board read as unreadable: a missing board still stops the pin',async()=>{
  const req=vi.fn().mockResolvedValueOnce(new Response(null,{status:403}));
  vi.stubGlobal('fetch',req);
  await expect(api.checkBoard(selected)).resolves.toBe('unreadable');
  req.mockResolvedValueOnce(Response.json(selected));
  await expect(api.checkBoard(selected)).resolves.toBe('confirmed');
  req.mockResolvedValueOnce(new Response(null,{status:404}));
  await expect(api.checkBoard(selected)).rejects.toMatchObject({status:404});
  req.mockResolvedValueOnce(Response.json({media_id:'12',media_type:'video',status:'succeeded'})).mockResolvedValueOnce(new Response(null,{status:404}));
  await expect(api.createPinWhenReady('12',selected,'Clip','')).rejects.toMatchObject({status:404});
  expect(req.mock.calls.every(([,options])=>options.method==='GET')).toBe(true);
});
