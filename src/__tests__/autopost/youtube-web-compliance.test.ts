// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/auth', () => ({ auth: vi.fn(async () => ({ user: { id: 'u1' } })) }));
vi.mock('@/server/db', () => ({ db: {} }));
vi.mock('@/lib/env', () => ({ env: { AUTH_GOOGLE_ID: 'client-id', AUTH_GOOGLE_SECRET: 'client-secret', AUTH_SECRET: 'x'.repeat(40) } }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ success: true })) }));

const { uploadJobsRouter } = await import('@/server/routers/uploadJobs');
const { youtubeRouter } = await import('@/server/routers/youtube');
const { declaredMadeForKids, youtubeUploadStatus } = await import('@/lib/autopost/youtube-options');

const CHANNEL = 'UCdemoAAAAAAAAAAAAAAAAAA';
const session = { user: { id: 'u1' }, expires: '2099-01-01T00:00:00Z' };

describe('TubeForge /publish sends the "made for kids" choice to YouTube', () => {
  function caller() {
    const create = vi.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'job1', status: 'QUEUED', scheduledAt: null, createdAt: new Date(), ...args }));
    const db = { channel: { findFirst: vi.fn(async () => ({ id: CHANNEL })) }, uploadJob: { create } };
    return { create, api: uploadJobsRouter.createCaller({ db, session } as never) };
  }
  const input = { channelId: CHANNEL, videoUrl: 'https://cdn.example.com/v.mp4', title: 'A video', privacyStatus: 'public' as const };

  it.each([true, false])('stores the choice %s with the job', async madeForKids => {
    const { create, api } = caller();
    await api.create({ ...input, madeForKids });
    expect(create.mock.calls[0][0].data.metadata).toEqual({ madeForKids });
  });

  it('a job without a choice keeps no metadata, as before', async () => {
    const { create, api } = caller();
    await api.create(input);
    expect(create.mock.calls[0][0].data.metadata).toBeUndefined();
  });

  it('the upload worker reads the choice of a web job and of an app job', () => {
    expect(declaredMadeForKids({ metadata: { madeForKids: true } })).toBe(true);
    expect(declaredMadeForKids({ metadata: { madeForKids: false } })).toBe(false);
    expect(declaredMadeForKids({ metadata: { autopost: { madeForKids: true } } })).toBe(true);
    expect(declaredMadeForKids({ metadata: { requestHash: 'x' } })).toBeUndefined();
    expect(declaredMadeForKids({ metadata: null })).toBeUndefined();
    expect(declaredMadeForKids({ metadata: { madeForKids: 'yes' } })).toBeUndefined();
    expect(youtubeUploadStatus({ visibility: 'public', scheduledAt: null, fromApp: false,
      madeForKids: declaredMadeForKids({ metadata: { madeForKids: false } }) })).toEqual({ privacyStatus: 'public', selfDeclaredMadeForKids: false });
  });
});

describe('TubeForge web channel disconnect', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps only the channel id in the audit row, not the YouTube channel name', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    const audit = vi.fn(async () => ({}));
    const db = {
      channel: { findFirst: vi.fn(async () => ({ id: CHANNEL, title: 'Channel name from YouTube' })), count: vi.fn(async () => 1), delete: vi.fn() },
      uploadJob: { count: vi.fn(async () => 0), deleteMany: vi.fn() },
      externalUser: { updateMany: vi.fn() },
      account: { findFirst: vi.fn(async () => ({ access_token: 'at', refresh_token: 'rt' })) },
      auditLog: { create: audit },
      $transaction: vi.fn(async () => []),
    };
    await youtubeRouter.createCaller({ db, session } as never).disconnectChannel({ channelId: CHANNEL });
    expect(audit).toHaveBeenCalledOnce();
    const row = (audit.mock.calls[0] as unknown as [{ data: { target: string; metadata: Record<string, unknown> } }])[0].data;
    expect(row.target).toBe(CHANNEL);
    expect(JSON.stringify(row)).not.toContain('Channel name from YouTube');
    expect(row.metadata).toEqual({ revokedAtGoogle: true, wasOnlyChannel: true });
  });
});

describe('Atlas chat route', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('answers 404 before reading the session unless ATLAS_CHAT_ENABLED is 1', async () => {
    const { auth } = await import('@/server/auth');
    const { POST } = await import('@/app/api/atlas/chat/route');
    for (const value of [undefined, '', '0', 'true']) {
      if (value === undefined) vi.stubEnv('ATLAS_CHAT_ENABLED', undefined as unknown as string);
      else vi.stubEnv('ATLAS_CHAT_ENABLED', value);
      const response = await POST(new Request('https://tubeforge.co/api/atlas/chat', { method: 'POST', body: '{}' }));
      expect(response.status).toBe(404);
    }
    expect(auth).not.toHaveBeenCalled();
    vi.stubEnv('ATLAS_CHAT_ENABLED', '1');
    const enabled = await POST(new Request('https://tubeforge.co/api/atlas/chat', { method: 'POST', body: '{}' }));
    expect(enabled.status).toBe(400);
    expect(auth).toHaveBeenCalledOnce();
  });
});
