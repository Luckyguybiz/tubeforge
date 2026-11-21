// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {ThreadsVideo} from '@/lib/autopost/social/threads-video';
const client=new ThreadsVideo('demo-token');
afterEach(()=>vi.unstubAllGlobals());
it('waits for the prepared container and returns only the published post ID',async()=>{
  const request=vi.fn().mockResolvedValueOnce(Response.json({id:'81'}))
    .mockResolvedValueOnce(Response.json({id:'81',status:'IN_PROGRESS'}))
    .mockResolvedValueOnce(Response.json({id:'81',status:'FINISHED'}))
    .mockResolvedValueOnce(Response.json({id:'92'}));
  vi.stubGlobal('fetch',request);
  const confirm=vi.fn();
  expect(await client.prepare('https://fixture.invalid/test.mp4','Demo')).toBe('81');
  expect(request.mock.calls[0][1].body.get('media_type')).toBe('VIDEO');
  expect(await client.publishWhenReady('81',confirm)).toBeNull();
  expect(confirm).not.toHaveBeenCalled();
  expect(await client.publishWhenReady('81',confirm)).toBe('92');
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[3][0].pathname).toBe('/v1.0/me/threads_publish');
  expect(request.mock.calls[3][1].body.get('creation_id')).toBe('81');
});
it.each([['81','ERROR'],['81','EXPIRED'],['81','PUBLISHED'],['87','FINISHED']])('stops on container %s with status %s',async(id,status)=>{
  const request=vi.fn().mockResolvedValue(Response.json({id,status}));vi.stubGlobal('fetch',request);
  const confirm=vi.fn();await expect(client.publishWhenReady('81',confirm)).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);expect(confirm).not.toHaveBeenCalled();
});

it.each([
  ['92','https://www.threads.com/@demo/post/Ab_C-4?tracking=1','https://www.threads.com/@demo/post/Ab_C-4'],
  ['92','https://www.threads.net/@demo/post/abc','https://www.threads.net/@demo/post/abc'],
  ['91','https://www.threads.com/@demo/post/abc',null],
  ['92','https://example.invalid/@demo/post/abc',null],
  ['92','https://www.threads.com/login',null],
])('only links the matching published Threads post', async(id,url,expected)=>{
  const req=vi.fn().mockResolvedValue(Response.json({id,permalink:url}));vi.stubGlobal('fetch',req);
  expect(await client.permalink('92')).toBe(expected);
  expect(req.mock.calls[0][0].pathname).toBe('/v1.0/92');
});
