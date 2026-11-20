// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { LinkedInMemberVideo } from '@/lib/autopost/social/linkedin-video';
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
