// @vitest-environment node
/**
 * The whole chain against real databases: a scratch copy of the main database (DATABASE_URL) and ru_data (RU_DATA_URL).
 * Skipped in the normal run. Run by scripts/ru-data/live-check.sh, which makes and drops the scratch copy.
 *   RU_DATA_LIVE=1       everything works: Russia first, deletion first, other people untouched
 *   RU_DATA_LIVE=down    ru_data does not answer: the write stops and the main database stays clean
 */
import { describe, expect, it } from 'vitest';

const mode = process.env.RU_DATA_LIVE;

describe.skipIf(mode !== '1')('ru_data live', () => {
  it('writes Russia first, deletes Russia first and leaves others alone', async () => {
    const { db } = await import('@/server/db');
    const { withRuRequest } = await import('@/lib/ru-data/context');
    const { PrismaClient } = await import('@prisma/client');
    const ru = new PrismaClient({ datasourceUrl: process.env.RU_DATA_URL });
    const fromRussia = new Request('https://tubeforge.co/api/auth/callback/email-code', { headers: { 'x-forwarded-for': '77.88.55.88' } });
    const fromElsewhere = new Request('https://tubeforge.co/api/auth/callback/email-code', { headers: { 'x-forwarded-for': '8.8.8.8' } });
    const stamp = Date.now();
    const email = `ru-live-${stamp}@example.invalid`;

    const user = await withRuRequest(fromRussia, () => db.user.create({ data: { email, name: 'Проверка' } }));
    expect(user.id).toMatch(/^c[a-z0-9]{24}$/);
    expect(await ru.$queryRaw`SELECT email, name, mark_reason FROM ru_user WHERE user_id = ${user.id}`)
      .toEqual([{ email, name: 'Проверка', mark_reason: 'ip_signup' }]);

    const channelId = `ru-live-${stamp}`;
    await db.$transaction(async (tx) => {
      await tx.account.create({ data: { userId: user.id, type: 'oauth', provider: 'ru-live', providerAccountId: `acc-${stamp}` } });
      await tx.channel.upsert({ where: { id: channelId }, create: { id: channelId, userId: user.id, title: 'Канал', platform: 'YOUTUBE' }, update: {} });
      await tx.auditLog.create({ data: { userId: user.id, action: 'ru.live', ipAddress: '77.88.55.88', userAgent: 'live-check' } });
    });
    await db.channel.update({ where: { id: channelId }, data: { title: 'Новое название' } });
    await db.channel.update({ where: { id: channelId }, data: { subscribers: 5 } });
    await db.user.update({ where: { id: user.id }, data: { name: 'Иван' } });

    expect(await ru.$queryRaw`SELECT provider, provider_account_id FROM ru_account WHERE user_id = ${user.id}`)
      .toEqual([{ provider: 'ru-live', provider_account_id: `acc-${stamp}` }]);
    expect(await ru.$queryRaw`SELECT title FROM ru_channel WHERE channel_id = ${channelId}`).toEqual([{ title: 'Новое название' }]);
    expect(await ru.$queryRaw`SELECT name FROM ru_user WHERE user_id = ${user.id}`).toEqual([{ name: 'Иван' }]);
    const audit = await db.auditLog.findFirst({ where: { userId: user.id, action: 'ru.live' }, select: { id: true } });
    expect(await ru.$queryRaw`SELECT source_id, host(ip) AS ip, user_agent FROM ru_access_log WHERE user_id = ${user.id}`)
      .toEqual([{ source_id: audit!.id, ip: '77.88.55.88', user_agent: 'live-check' }]);

    // Account deletion the way src/server/routers/user.ts does it: one batch transaction.
    await db.$transaction([
      db.channel.deleteMany({ where: { userId: user.id } }),
      db.account.deleteMany({ where: { userId: user.id } }),
      db.user.delete({ where: { id: user.id } }),
    ]);
    expect(await db.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await ru.$queryRaw`SELECT count(*)::int AS n FROM ru_user WHERE user_id = ${user.id}`).toEqual([{ n: 0 }]);
    expect(await ru.$queryRaw`SELECT count(*)::int AS n FROM ru_channel WHERE channel_id = ${channelId}`).toEqual([{ n: 0 }]);
    expect(await ru.$queryRaw`SELECT count(*)::int AS n FROM ru_access_log WHERE user_id = ${user.id}`).toEqual([{ n: 0 }]);
    expect(await ru.$queryRaw`SELECT reason FROM ru_erasure WHERE user_id = ${user.id}`).toEqual([{ reason: 'account_deleted' }]);

    const other = await withRuRequest(fromElsewhere, () => db.user.create({ data: { email: `world-live-${stamp}@example.invalid` } }));
    expect(await ru.$queryRaw`SELECT count(*)::int AS n FROM ru_user WHERE user_id = ${other.id}`).toEqual([{ n: 0 }]);
    await db.user.delete({ where: { id: other.id } });

    await ru.$executeRaw`DELETE FROM ru_erasure WHERE user_id = ${user.id}`;
    await ru.$disconnect();
  }, 120_000);

  it('keeps both databases the same when the nightly YouTube commands refresh or remove a name', async () => {
    const { openMainDatabase, closeMainDatabase } = await import('@/lib/ru-data/client');
    const { withRuRequest } = await import('@/lib/ru-data/context');
    const { refreshStaleYouTubeChannels } = await import('@/lib/autopost/youtube-refresh');
    const { checkGoogleGrants, REVOKED_CHANNEL_TITLE } = await import('@/lib/autopost/youtube-revocation');
    const { db: site } = await import('@/server/db');
    const { PrismaClient } = await import('@prisma/client');
    const ru = new PrismaClient({ datasourceUrl: process.env.RU_DATA_URL });
    const db = openMainDatabase();
    const stamp = Date.now();
    const channelId = ('UC' + String(stamp) + 'x'.repeat(22)).slice(0, 24);
    const token = `live-check-token-${stamp}`;
    const fromRussia = new Request('https://tubeforge.co/x', { headers: { 'x-forwarded-for': '77.88.55.88' } });
    const user = await withRuRequest(fromRussia, () => site.user.create({ data: { email: `ru-night-${stamp}@example.invalid` } }));
    await db.account.create({ data: { userId: user.id, type: 'oauth', provider: 'google', providerAccountId: channelId, refresh_token: token } });
    await db.channel.create({ data: { id: channelId, userId: user.id, title: 'Старое название', platform: 'YOUTUBE',
      updatedAt: new Date(stamp - 28 * 86_400_000), autopost: { create: { slotTimes: ['10:15'] } } } });
    const ruTitle = async () => (await ru.$queryRaw<{ title: string }[]>`SELECT title FROM ru_channel WHERE channel_id = ${channelId}`)[0]?.title;
    expect(await ruTitle()).toBe('Старое название');

    // A pretend Google: it knows only this grant, so the other rows of the scratch copy stay as they are.
    let revoked = false;
    const google = (async (url: string | URL | Request, init?: RequestInit) => {
      const ours = String(url).includes('oauth2.googleapis.com') ? String(init?.body).includes(token) : String(url).includes(channelId);
      if (!ours) return new Response('{}', { status: 503 });
      if (String(url).includes('oauth2.googleapis.com')) {
        return revoked ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: 'pretend' });
      }
      return Response.json({ items: [{ id: channelId, snippet: { title: 'Новое название', thumbnails: {} }, statistics: { subscriberCount: '7' } }] });
    }) as typeof fetch;
    const client = { id: 'live-check', secret: 'live-check' };

    await refreshStaleYouTubeChannels(db, client, { fetcher: google });
    expect((await db.channel.findUnique({ where: { id: channelId } }))?.title).toBe('Новое название');
    expect(await ruTitle()).toBe('Новое название');

    revoked = true;
    await checkGoogleGrants(db, client, { fetcher: google });
    expect((await db.channel.findUnique({ where: { id: channelId } }))?.title).toBe(REVOKED_CHANNEL_TITLE);
    expect(await ruTitle()).toBe(REVOKED_CHANNEL_TITLE);

    await db.channel.deleteMany({ where: { userId: user.id } });
    await db.account.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
    expect(await ru.$queryRaw`SELECT count(*)::int AS n FROM ru_user WHERE user_id = ${user.id}`).toEqual([{ n: 0 }]);
    await ru.$executeRaw`DELETE FROM ru_erasure WHERE user_id = ${user.id}`;
    await ru.$disconnect();
    await closeMainDatabase(db);
  }, 120_000);
});

describe.skipIf(mode !== 'down')('ru_data down', () => {
  it('stops a sign-up from Russia and keeps the main database clean', async () => {
    const { db } = await import('@/server/db');
    const { withRuRequest } = await import('@/lib/ru-data/context');
    const email = `ru-down-${Date.now()}@example.invalid`;
    const fromRussia = new Request('https://tubeforge.co/x', { headers: { 'x-forwarded-for': '77.88.55.88' } });
    const marksBefore = await db.auditLog.count({ where: { action: 'ru_data.marked' } });
    await expect(withRuRequest(fromRussia, () => db.user.create({ data: { email } }))).rejects.toMatchObject({ code: 'ru_data_unavailable' });
    expect(await db.user.findUnique({ where: { email } })).toBeNull();
    expect(await db.auditLog.count({ where: { action: 'ru_data.marked' } })).toBe(marksBefore);
  }, 60_000);
});
