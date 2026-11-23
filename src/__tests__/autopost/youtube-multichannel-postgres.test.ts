// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { API_ENDPOINTS } from '@/lib/constants';
import { listMobileChannels } from '@/lib/autopost/present';
import { authorizationUrl, handleConnectCallback, signState } from '@/lib/autopost/youtube-connect';

vi.mock('@/lib/env', () => ({ env: {
  AUTH_SECRET: 'local-test', AUTH_GOOGLE_ID: 'test-client', AUTH_GOOGLE_SECRET: 'test-client-secret',
} }));

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('multiple YouTube channels on PostgreSQL', () => {
  beforeAll(async () => {
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
  });
  afterAll(async () => { vi.unstubAllGlobals(); await db.$disconnect(); });

  it('adds two channels, preserves the other schedule and reuses the original refresh token on reconnect', async () => {
    const owner = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
    const key = await db.apiKey.create({ data: { userId: owner.id, name: 'fixture', keyHash: randomUUID(), prefix: 'fixture' } });
    const callback = 'http://localhost/api/v1/auth/youtube/callback';
    const newState = () => signState({ k: key.id, e: null, cb: callback, r: 'autopost://connected', tz: 'UTC' });
    const prompts = new URL(authorizationUrl(newState(), callback)).searchParams.get('prompt')?.split(' ');
    expect(prompts).toContain('select_account');
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('Unexpected external request'));
    vi.stubGlobal('fetch', fetchMock);

    const upload = 'https://www.googleapis.com/auth/youtube.upload';
    const read = 'https://www.googleapis.com/auth/youtube.readonly';
    async function connect(id: string, title: string, access: string, refresh?: string, scope = read + ' ' + upload) {
      fetchMock.mockResolvedValueOnce(Response.json({
        access_token: access, refresh_token: refresh, expires_in: 3600,
        scope,
      })).mockResolvedValueOnce(Response.json({ items: [{ id, snippet: { title }, statistics: {} }] }));
      const url = new URL(callback);
      url.searchParams.set('state', newState());
      url.searchParams.set('code', 'local-code');
      const result = await handleConnectCallback(new Request(url));
      const location = new URL(result.headers.get('location')!);
      expect(location.searchParams.get('status')).toBe('ok');
      expect(location.searchParams.get('channelId')).toBe(id);
      expect(fetchMock.mock.calls.map(([address]) => new URL(String(address)).pathname)).toEqual([
        new URL(API_ENDPOINTS.GOOGLE_OAUTH_TOKEN).pathname, new URL(API_ENDPOINTS.YOUTUBE_CHANNELS).pathname,
      ]);
      fetchMock.mockClear();
    }

    const first = randomUUID(), second = randomUUID();
    await connect(first, 'First channel', 'test-a1', 'refresh-a');
    await connect(second, 'Second channel', 'test-b', 'refresh-b');
    const secondSettings = await db.autopostChannel.update({
      where: { channelId: second }, data: { slotTimes: ['17:45'], timezone: 'Asia/Almaty' },
    });
    const previousTime = new Date(Date.now() - 60_000);
    await db.autopostChannel.update({ where: { channelId: first }, data: { connectionLostAt: previousTime, autopostEnabled: true } });
    const failed = await db.uploadJob.create({ data: {
      userId: owner.id, channelId: first, consumerRef: 'autopost-app', status: 'FAILED',
      videoUrl: 'https://example.invalid/demo.mp4', title: 'Reconnect fixture',
      scheduledAt: previousTime, errorMessage: 'Token refresh failed: HTTP 401',
    } });
    // Older grants can already read the channel. The lookup result remains authoritative.
    await connect(first, 'First channel renamed', 'test-a2', undefined, upload + ' https://www.googleapis.com/auth/youtube');

    const restored = await db.uploadJob.findUniqueOrThrow({ where: { id: failed.id } });
    expect(restored.status).toBe('QUEUED');
    expect(restored.scheduledAt?.getTime() ?? 0).toBeGreaterThan(Date.now());
    expect(restored.errorMessage).toBeNull();

    // The first two working channels must survive an unsuccessful attempt to add a third.
    for (const [scope, lookup, reason] of [
      [read, null, 'scope_missing'],
      [upload, Response.json({ error: { errors: [{ reason: 'insufficientPermissions' }] } }, { status: 403 }), 'read_scope_missing'],
      [upload, Response.json({ error: { details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } }, { status: 403 }), 'read_scope_missing'],
      [upload, Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 }), 'google_error'],
      [read + ' ' + upload, Response.json({ items: [] }), 'no_channel'],
    ] as const) {
      fetchMock.mockResolvedValueOnce(Response.json({ access_token: 'unused-fixture', scope }));
      if (lookup) fetchMock.mockResolvedValueOnce(lookup);
      const url = new URL(callback);
      url.searchParams.set('state', newState());
      url.searchParams.set('code', 'local-code');
      const response = await handleConnectCallback(new Request(url));
      expect(new URL(response.headers.get('location')!).searchParams.get('reason')).toBe(reason);
      const paths = fetchMock.mock.calls.map(([endpoint]) => new URL(String(endpoint)).pathname);
      expect(paths).toEqual([new URL(API_ENDPOINTS.GOOGLE_OAUTH_TOKEN).pathname,
        ...(lookup ? [new URL(API_ENDPOINTS.YOUTUBE_CHANNELS).pathname] : [])]);
      fetchMock.mockClear();
    }

    const cancelled = new URL(callback);
    cancelled.searchParams.set('state', newState());
    cancelled.searchParams.set('error', 'access_denied');
    const result = await handleConnectCallback(new Request(cancelled));
    expect(new URL(result.headers.get('location')!).searchParams.get('reason')).toBe('cancelled');
    expect(fetchMock).not.toHaveBeenCalled();

    const list = await listMobileChannels(owner.id);
    expect(list.map(channel => [channel.id, channel.title]).sort()).toEqual([
      [first, 'First channel renamed'], [second, 'Second channel'],
    ].sort());
    const accounts = await db.account.findMany({ where: { userId: owner.id, provider: 'google' } });
    expect(accounts).toHaveLength(2);
    expect(accounts).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerAccountId: first, access_token: 'test-a2', refresh_token: 'refresh-a' }),
      expect.objectContaining({ providerAccountId: second, access_token: 'test-b', refresh_token: 'refresh-b' }),
    ]));
    expect(await db.autopostChannel.findUnique({ where: { channelId: second } })).toEqual(secondSettings);
  });
});
