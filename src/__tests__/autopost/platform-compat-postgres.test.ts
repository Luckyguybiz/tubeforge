// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { db } from '@/server/db';
import { generateApiKey } from '@/lib/api-keys';
import { GET as channels } from '@/app/api/v1/mobile/channels/route';
import { GET as posts } from '@/app/api/v1/mobile/posts/route';
import { ownedChannel, ownedJob } from '@/lib/autopost/service';

it.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('keeps v1 mobile reads usable with a future provider in PostgreSQL', async () => {
  const [identity] = await db.$queryRaw<{name:string;dir:string}[]>`SELECT current_database() as name, current_setting('data_directory') as dir`;
  expect(identity).toEqual({name:'autopost_dispatch_test',dir:process.env.AUTOPOST_DISPATCH_TEST_DIR});
  await db.$executeRawUnsafe("ALTER TYPE \"ChannelPlatform\" ADD VALUE IF NOT EXISTS 'LINKEDIN'");
  const user = await db.user.create({data:{email:randomUUID()+'@example.invalid'}});
  try {
    const id = randomUUID(), queued = randomUUID();
    const channel = await db.channel.create({data:{id:randomUUID(),title:'Visible',userId:user.id}});
    const post = await db.uploadJob.create({data:{userId:user.id,channelId:channel.id,title:'Visible',videoUrl:'https://fixture.invalid/file'}});
    await db.$executeRaw`INSERT INTO "Channel"(id,title,"userId",platform,"updatedAt") VALUES (${id},'New',${user.id},'LINKEDIN',now())`;
    await db.$executeRaw`INSERT INTO "UploadJob"(id,title,"userId","channelId","videoUrl","targetPlatform") VALUES (${queued},'New',${user.id},${id},'https://fixture.invalid/asset','LINKEDIN')`;
    await db.autopostChannel.create({data:{channelId:id}});
    const key=await generateApiKey(user.id,'fixture');
    const req=(path:string)=>new Request('https://fixture.invalid/api/v1/mobile/'+path,{headers:{'X-Forge-Key':key.fullKey}});
    const list=await channels(req('channels')), feed=await posts(req('posts'));
    expect(list.status).toBe(200); expect(feed.status).toBe(200);
    expect((await list.json()).channels.map((c:{id:string})=>c.id)).toEqual([channel.id]);
    expect((await feed.json()).posts.map((p:{id:string})=>p.id)).toEqual([post.id]);
    await expect(ownedChannel(user.id,id)).rejects.toMatchObject({status:404});
    await expect(ownedJob(user.id,queued)).rejects.toMatchObject({status:404});
  } finally { await db.user.delete({where:{id:user.id}}); await db.$disconnect(); }
});
