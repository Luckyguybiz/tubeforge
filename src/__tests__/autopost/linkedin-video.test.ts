// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { LinkedInMemberVideo, littleText } from '@/lib/autopost/social/linkedin-video';
const owner = 'urn:li:person:member';
const video = 'urn:li:video:asset';
const client = new LinkedInMemberVideo('fixture',owner);
const url = 'https://www.linkedin.com/dms-uploads/fixture';
const part = (firstByte:number,lastByte:number) => ({ firstByte,lastByte,uploadUrl:url });
const init = (uploadInstructions:ReturnType<typeof part>[]) => Response.json({value:{video,uploadToken:'',uploadUrlsExpireAt:Date.now()+10_000,uploadInstructions}});
afterEach(()=>vi.unstubAllGlobals());

it('uploads inclusive byte ranges and submits ordered receipts without forwarding the member token', async()=>{
  const req=vi.fn().mockResolvedValueOnce(init([part(0,2),part(3,7)]))
    .mockResolvedValueOnce(new Response(null,{headers:{ETag:'"a"'}})).mockResolvedValueOnce(new Response(null,{headers:{ETag:'b'}})).mockResolvedValueOnce(new Response());
  vi.stubGlobal('fetch',req);
  expect(await client.upload(new Blob(['abcdef']))).toBe(video);
  expect(await req.mock.calls[1][1].body.text()).toBe('abc');
  expect(await req.mock.calls[2][1].body.text()).toBe('def');
  expect(req.mock.calls[1][1].headers.Authorization).toBeUndefined();
  expect(JSON.parse(req.mock.calls[3][1].body).finalizeUploadRequest).toEqual({video,uploadToken:'',uploadedPartIds:['a','b']});
});
it.each([[part(0,1),part(3,7)],[part(0,2)],[{...part(0,7),uploadUrl:'https://example.invalid/dms-uploads/x'}]])('validates the full plan before sending bytes',async(...parts)=>{
  const req=vi.fn().mockResolvedValueOnce(init(parts));vi.stubGlobal('fetch',req);
  await expect(client.upload(new Blob(['abcdef']))).rejects.toThrow();expect(req).toHaveBeenCalledTimes(1);
});
it('only accepts an available video belonging to the connected member',async()=>{
  const req=vi.fn();vi.stubGlobal('fetch',req);
  for(const status of ['WAITING_UPLOAD','PROCESSING','AVAILABLE']){
    req.mockResolvedValueOnce(Response.json({id:video,owner,status}));
    expect(await client.ready(video)).toBe(status==='AVAILABLE');
  }
  req.mockResolvedValueOnce(Response.json({id:video,owner:'urn:li:person:other',status:'AVAILABLE'}));
  await expect(client.ready(video)).rejects.toThrow('owner');
});

it.each(['PUBLIC','CONNECTIONS'] as const)('publishes for the connected member with %s visibility', async visibility => {
  const req=vi.fn().mockResolvedValueOnce(Response.json({id:video,owner,status:'AVAILABLE'}))
    .mockResolvedValueOnce(new Response(null,{status:201,headers:{'x-restli-id':'urn:li:ugcPost:42'}}));
  vi.stubGlobal('fetch',req);
  expect(await client.publish(video,'Demo caption',visibility)).toBe('urn:li:ugcPost:42');
  expect(req.mock.calls[0][0]).toBe('https://api.linkedin.com/rest/videos/'+encodeURIComponent(video));
  const [url, options]=req.mock.calls[1];
  expect(url).toBe('https://api.linkedin.com/rest/posts');
  expect(JSON.parse(options.body)).toMatchObject({author:owner,visibility,lifecycleState:'PUBLISHED',content:{media:{id:video}},commentary:'Demo caption'});
});
// LinkedIn reads commentary as little text: every reserved character is escaped, so the post shows the text as written.
// https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/little-text-format
it('escapes the reserved characters of little text', () => {
  expect(littleText('Launch (beta) [v2] {draft} a|b')).toBe('Launch \\(beta\\) \\[v2\\] \\{draft\\} a\\|b');
  expect(littleText('Thanks @team <3 > all')).toBe('Thanks \\@team \\<3 \\> all');
  expect(littleText('*bold* _snake_case_ ~tilde~ back\\slash')).toBe('\\*bold\\* \\_snake\\_case\\_ \\~tilde\\~ back\\\\slash');
  expect(littleText('Plain text, 100% fine.\nNext line')).toBe('Plain text, 100% fine.\nNext line');
});
it('keeps hashtags as LinkedIn hashtags and escapes any other #', () => {
  expect(littleText('#news and #Новости_2026')).toBe('{hashtag|\\#|news} and {hashtag|\\#|Новости\\_2026}');
  expect(littleText('C# is #1, (#tips)')).toBe('C\\# is \\#1, \\({hashtag|\\#|tips}\\)');
  expect(littleText('# heading ##')).toBe('\\# heading \\#\\#');
});
it('sends the escaped commentary', async () => {
  const req=vi.fn().mockResolvedValueOnce(Response.json({id:video,owner,status:'AVAILABLE'}))
    .mockResolvedValueOnce(new Response(null,{status:201,headers:{'x-restli-id':'urn:li:share:7'}}));
  vi.stubGlobal('fetch',req);
  await client.publish(video,'Q&A (live) with @ana #AI <now>','PUBLIC');
  expect(JSON.parse(req.mock.calls[1][1].body).commentary).toBe('Q&A \\(live\\) with \\@ana {hashtag|\\#|AI} \\<now\\>');
});
it('does not create a post while the video is processing',async()=>{
  const req=vi.fn().mockResolvedValueOnce(Response.json({id:video,owner,status:'PROCESSING'}));
  vi.stubGlobal('fetch',req);
  await expect(client.publish(video,'Demo','CONNECTIONS')).rejects.toThrow('still processing');
  expect(req).toHaveBeenCalledTimes(1);
});
it.each([[201,'urn:li:video:42'],[200,'urn:li:share:42'],[201,'']] as const)('requires a real post creation receipt',async(status,id)=>{
  const req=vi.fn().mockResolvedValueOnce(Response.json({id:video,owner,status:'AVAILABLE'}))
    .mockResolvedValueOnce(new Response(null,{status,headers:{'x-restli-id':id}}));
  vi.stubGlobal('fetch',req);
  await expect(client.publish(video,'Demo','PUBLIC')).rejects.toThrow('confirm the post ID');
  expect(req).toHaveBeenCalledTimes(2);
});
