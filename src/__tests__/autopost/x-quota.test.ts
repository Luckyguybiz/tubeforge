// @vitest-environment node
/**
 * X as a paid-plan feature: unit weighting, UTC months, the connect gate, the scheduling quota, the delivery-time
 * re-check in the worker and the usage in both billing responses. The database is an in-memory list of jobs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CHALLENGE, finishInApp } from './connect-confirm-helper';
import type { UploadJob } from '@prisma/client';

vi.hoisted(() => { process.env.AUTOPOST_MEDIA_DIR = '/tmp/autopost-test-media'; });

type Job = Record<string, unknown> & { id: string; userId: string; status: string; title: string; description: string | null;
  scheduledAt: Date | null; completedAt: Date | null; metadata: unknown };
type Where = Record<string, unknown>;
const m = vi.hoisted(() => ({
  jobs: [] as Job[], subs: [] as { userId: string; plan: string; status: string; periodEnd: Date | null; source: string }[],
  user: vi.fn(), limit: vi.fn(), advanceX: vi.fn(), lost: vi.fn(), tokens: { row: null as null | { token: string; identifier: string; expires: Date } },
}));

const time = (x: unknown) => (x instanceof Date ? x.getTime() : x) as number;
function matches(row: Record<string, unknown>, where: Where | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return (cond as Where[]).some(w => matches(row, w));
    if (key === 'AND') return (cond as Where[]).every(w => matches(row, w));
    if (key === 'metadata') return true;
    const value = row[key] ?? null;
    if (cond === null) return value === null;
    if (cond instanceof Date) return value instanceof Date && value.getTime() === cond.getTime();
    if (typeof cond !== 'object') return value === cond;
    const c = cond as Record<string, unknown>;
    if ('in' in c && !(c.in as unknown[]).includes(value)) return false;
    if ('notIn' in c && (c.notIn as unknown[]).includes(value)) return false;
    if ('not' in c && (c.not === null ? value === null : value === c.not)) return false;
    if ('gte' in c && (value === null || time(value) < time(c.gte))) return false;
    if ('gt' in c && (value === null || time(value) <= time(c.gt))) return false;
    if ('lte' in c && (value === null || time(value) > time(c.lte))) return false;
    if ('lt' in c && (value === null || time(value) >= time(c.lt))) return false;
    return true;
  });
}
function apply(row: Job, data: Record<string, unknown>) {
  for (const [key, value] of Object.entries(data)) {
    row[key] = value && typeof value === 'object' && 'increment' in value ? Number(row[key] ?? 0) + Number(value.increment) : value;
  }
  return row;
}

vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/lib/api-auth', () => ({ authenticateApiRequest: m.user }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.limit }));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }));
vi.mock('@/lib/autopost/social/x-delivery', () => ({ advanceXDelivery: m.advanceX, X_PROVIDER: 'autopost_x' }));
vi.mock('@/server/db', () => {
  const uploadJob = {
    findMany: vi.fn(async ({ where }: { where?: Where }) => m.jobs.filter(job => matches(job, where))),
    findFirst: vi.fn(async () => null),
    count: vi.fn(async () => 0),
    create: vi.fn(async ({ data }: { data: Omit<Job, 'id' | 'completedAt'> }) => {
      const job = { id: 'new-' + m.jobs.length, completedAt: null, ...data } as Job;
      m.jobs.push(job);
      return job;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
      const found = m.jobs.filter(job => matches(job, where));
      found.forEach(job => apply(job, data));
      return { count: found.length };
    }),
    updateManyAndReturn: vi.fn(async ({ where, data }: { where: Where; data: Record<string, unknown> }) =>
      m.jobs.filter(job => job.id === where.id).map(job => apply(job, data))),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => apply(m.jobs.find(job => job.id === where.id)!, data)),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => m.jobs.find(job => job.id === where.id)!),
  };
  const client = {
    uploadJob,
    autopostSubscription: {
      findMany: vi.fn(async ({ where }: { where: { userId: string } }) => m.subs.filter(s => s.userId === where.userId && s.status !== 'expired')),
      count: vi.fn(async () => 0),
    },
    channel: {
      count: vi.fn(async () => 1),
      findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => ({ id: where.id, userId: where.userId, platform: 'X' })),
      findUnique: vi.fn(async () => null),
    },
    autopostChannel: {
      upsert: vi.fn(async ({ where }: { where: { channelId: string } }) => ({
        channelId: where.channelId, timezone: 'UTC', autopostEnabled: false, slotTimes: [], weekdays: [], postsPerDay: 1,
        minGapMinutes: 60, pausedUntil: null, connectionLostAt: null,
      })),
      updateMany: m.lost,
    },
    verificationToken: {
      create: vi.fn(async ({ data }: { data: typeof m.tokens.row }) => { m.tokens.row = data; }),
      findUnique: vi.fn(async ({ where }: { where: { token: string } }) => (m.tokens.row?.token === where.token ? m.tokens.row : null)),
      deleteMany: vi.fn(async () => { const count = m.tokens.row ? 1 : 0; m.tokens.row = null; return { count }; }),
    },
    apiKey: { findFirst: vi.fn(async () => ({ id: 'key-1' })), update: vi.fn(async () => ({})) },
    $queryRaw: vi.fn(async () => []),
  };
  return { db: { ...client, $transaction: (run: (tx: typeof client) => unknown) => run(client) } };
});

const { xMonth, xPostUnits, xUnitsInMonth, assertXRoom, xDeliveryBlock, xConnectRefusal } = await import('@/lib/autopost/billing/x-quota');
const { assertPlanRoom } = await import('@/lib/autopost/billing/entitlement');
const { createVideo, editVideo, rescheduleVideo, restoreVideo, retryVideo } = await import('@/lib/autopost/service');
const { processSocialQueue } = await import('@/lib/autopost/social/worker');
const { POST: start } = await import('@/app/api/v1/auth/x/start/route');
const { GET: callback } = await import('@/app/api/v1/auth/x/callback/route');
const { GET: mobileBilling } = await import('@/app/api/v1/mobile/billing/route');

const NOW = new Date('2026-12-02T10:00:00Z');
const CHANNEL = 'x:1234567890';
let seq = 0;
function job(over: Partial<Job> = {}): Job {
  const row: Job = {
    id: 'job-' + ++seq, userId: 'u1', channelId: CHANNEL, consumerRef: 'autopost-app', targetPlatform: 'X', status: 'COMPLETED',
    title: 'Morning routine', description: null, scheduledAt: null, completedAt: new Date('2026-12-01T08:00:00Z'), startedAt: null,
    createdAt: new Date('2026-11-20T00:00:00Z'), lockedAt: null, lockedBy: null, retryCount: 0, errorMessage: null,
    videoUrl: 'https://tubeforge.co/media/v.mp4', privacyStatus: 'public', youtubeVideoId: null,
    metadata: { social: { platform: 'x', stage: 'published' }, autopost: {} }, ...over,
  };
  m.jobs.push(row);
  return row;
}
const plain = (count: number, over: Partial<Job> = {}) => Array.from({ length: count }, () => job(over));
const onPlan = (plan: 'SOLO' | 'STUDIO', userId = 'u1') =>
  m.subs.push({ userId, plan, status: 'active', periodEnd: new Date('2027-12-01T00:00:00Z'), source: 'STRIPE' });
type NewVideo = Parameters<typeof createVideo>[2];
// Every post gets its own December day, clear of the channel's minimum gap.
const video = (over: Partial<NewVideo> = {}): NewVideo => ({
  channelId: CHANNEL, title: 'Morning routine', description: '', fileId: 'f' + ++seq,
  publishAt: new Date(Date.UTC(2026, 11, 5 + (seq % 20), 10)).toISOString(),
  visibility: 'public', ext: 'mp4', size: 1000, durationSec: 10, videoUrl: 'https://tubeforge.co/media/v.mp4', thumbnailUrl: null, ...over,
});
const startRequest = () => new Request('https://tubeforge.co/api/v1/auth/x/start', { method: 'POST',
  headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirectUri: 'autopost://channels', timezone: 'UTC', codeChallenge: APP_CHALLENGE }) });

beforeEach(() => {
  vi.clearAllMocks();
  m.jobs = []; m.subs = []; m.tokens.row = null; seq = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40));
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_X_CLIENT_ID', 'client-id');
  vi.stubEnv('AUTOPOST_X_CLIENT_SECRET', 'client-secret');
  vi.stubEnv('AUTOPOST_X_PUBLIC', 'true');
  // The X quota is a cost guard: it must hold with the store limits switched off.
  vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', '');
  m.user.mockResolvedValue({ userId: 'u1', apiKeyId: 'key-1' });
  m.limit.mockResolvedValue({ success: true });
  m.lost.mockResolvedValue({ count: 0 });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('X units', () => {
  it('costs 1 for a plain post and 10 when the text holds a link, as the X counter sees links', () => {
    expect(xPostUnits('Morning routine', 'Day one')).toBe(1);
    expect(xPostUnits('Morning routine', 'More at https://tubeforge.co/p/1')).toBe(10);
    expect(xPostUnits('Watch tubeforge.co today', null)).toBe(10);
    expect(xPostUnits('Email me@example.com', null)).toBe(1);
    expect(xPostUnits('3.5 hours', '')).toBe(1);
  });

  it('counts calendar months in UTC', () => {
    expect(xMonth(new Date('2026-12-31T23:59:59.999Z'))).toEqual({
      start: new Date('2026-12-01T00:00:00Z'), end: new Date('2027-01-01T00:00:00Z'), key: '2026-12' });
    expect(xMonth(new Date('2027-01-01T00:00:00Z')).key).toBe('2027-01');
    // 1 January 02:00 in Almaty is still December in UTC.
    expect(xMonth(new Date('2027-01-01T02:00:00+05:00')).key).toBe('2026-12');
  });

  it('adds published, waiting and running posts of the month and leaves out failed ones and other months', async () => {
    job({ completedAt: new Date('2026-12-01T00:00:00Z') });
    job({ completedAt: new Date('2026-11-30T23:59:59Z') });
    job({ status: 'QUEUED', completedAt: null, scheduledAt: new Date('2026-12-31T23:30:00Z'), description: 'https://a.co' });
    job({ status: 'QUEUED', completedAt: null, scheduledAt: new Date('2027-01-01T00:00:00Z') });
    job({ status: 'QUEUED', completedAt: null, scheduledAt: null });
    job({ status: 'UPLOADING', completedAt: null, scheduledAt: null });
    job({ status: 'FAILED', completedAt: null, scheduledAt: new Date('2026-12-10T00:00:00Z') });
    job({ status: 'CANCELLED', completedAt: new Date('2026-12-02T00:00:00Z') });
    job({ targetPlatform: 'THREADS', completedAt: new Date('2026-12-02T00:00:00Z') });
    job({ userId: 'u2', completedAt: new Date('2026-12-02T00:00:00Z') });
    expect(await xUnitsInMonth('u1', NOW)).toBe(1 + 10 + 1 + 1);
    // Unplaced posts count only in the current month.
    expect(await xUnitsInMonth('u1', new Date('2027-01-15T00:00:00Z'))).toBe(1);
    expect(await xUnitsInMonth('u1', new Date('2026-11-15T00:00:00Z'))).toBe(1);
  });
});

describe('connecting X', () => {
  it('answers Free with the paywall error and never starts the sign-in', async () => {
    const res = await start(startRequest());
    expect(res.status).toBe(402);
    expect((await res.json()).error).toEqual({ code: 'plan_limit', limit: 'x', plan: 'FREE', allowed: 0,
      message: 'X is included in the Solo and Studio plans. Upgrade to connect X.' });
    expect(m.tokens.row).toBeNull();
    expect(m.limit).not.toHaveBeenCalled();
  });

  it('lets a paid plan and a tester on Free start the sign-in', async () => {
    onPlan('SOLO');
    expect((await start(startRequest())).status).toBe(200);
    m.subs = [];
    m.user.mockResolvedValue({ userId: 'owner', apiKeyId: 'key-1' });
    expect((await start(startRequest())).status).toBe(200);
    expect(await xConnectRefusal('owner')).toBeNull();
  });

  it('does not exchange the code when the plan ended during the sign-in', async () => {
    onPlan('SOLO');
    const url = new URL((await (await start(startRequest())).json()).authorizationUrl);
    m.subs = [];
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const res = await callback(new Request(`https://tubeforge.co/api/v1/auth/x/callback?state=${url.searchParams.get('state')}&code=c-1`));
    expect(await finishInApp(res)).toEqual({ status: 'error', reason: 'plan_limit' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('scheduling X posts', () => {
  it('refuses a post that would take the month over the quota, with limits switched off', async () => {
    onPlan('SOLO');
    plain(149);
    await expect(assertPlanRoom('u1', 'queue', 1000)).resolves.toBeUndefined();
    const { created } = await createVideo('u1', null, video(), NOW);
    expect(created).toBe(true);
    const over = createVideo('u1', null, video({ title: 'One more' }), NOW);
    await expect(over).rejects.toMatchObject({ status: 402, code: 'plan_limit',
      extra: { limit: 'x_posts', plan: 'SOLO', allowed: 150 } });
    await expect(over).rejects.toThrow('This post does not fit the monthly fair use limit for X posts, where a post with a link counts as 10. The limit renews at the start of each month (UTC).');
    vi.stubEnv('AUTOPOST_LIMITS_ENFORCED', 'false');
    await expect(createVideo('u1', null, video({ title: 'Again' }), NOW)).rejects.toMatchObject({ code: 'plan_limit' });
  });

  it('weighs a link post as 10 and counts a later month on its own', async () => {
    onPlan('SOLO');
    plain(141);
    await expect(createVideo('u1', null, video({ description: 'https://tubeforge.co' }), NOW)).rejects.toMatchObject({ code: 'plan_limit' });
    expect((await createVideo('u1', null, video({ description: 'https://tubeforge.co', publishAt: '2027-01-05T10:00:00.000Z' }), NOW)).created).toBe(true);
    expect(await xUnitsInMonth('u1', new Date('2027-01-05T00:00:00Z'))).toBe(10);
    await expect(createVideo('u1', null, video(), NOW)).resolves.toMatchObject({ created: true });
  });

  it('gives Free no X posts and exempts testers', async () => {
    await expect(createVideo('u1', null, video(), NOW)).rejects.toMatchObject({ status: 402,
      extra: { limit: 'x_posts', plan: 'FREE', allowed: 0 }, message: 'X is included in the Solo and Studio plans. Upgrade to post to X.' });
    plain(500, { userId: 'owner' });
    await expect(assertXRoom('owner', { title: 'x', description: 'https://a.co', scheduledAt: null })).resolves.toBeUndefined();
  });

  it('checks a moved, retried or edited post against its new month and cost', async () => {
    onPlan('SOLO');
    plain(149);
    const january = { status: 'QUEUED', completedAt: null, scheduledAt: new Date('2027-01-10T10:00:00Z') };
    const link = job({ ...january, description: 'https://a.co' });
    await expect(rescheduleVideo(link as unknown as UploadJob, '2026-12-20T10:00:00.000Z', NOW)).rejects.toMatchObject({ code: 'plan_limit' });
    expect(link.scheduledAt).toEqual(january.scheduledAt);
    const moved = job(january);
    await expect(rescheduleVideo(moved as unknown as UploadJob, '2026-12-20T10:00:00.000Z', NOW)).resolves.toMatchObject({ id: moved.id });
    expect(moved.scheduledAt).toEqual(new Date('2026-12-20T10:00:00Z'));

    // December is now full (150 units): a waiting post may still be edited, but not turned into a link post.
    const waiting = job({ status: 'QUEUED', completedAt: null, scheduledAt: new Date('2026-12-21T10:00:00Z') });
    m.jobs.splice(m.jobs.indexOf(moved), 1);
    await expect(editVideo(waiting as unknown as UploadJob, { description: 'More at https://tubeforge.co' })).rejects.toMatchObject({ code: 'plan_limit' });
    await expect(editVideo(waiting as unknown as UploadJob, { title: 'Evening routine' })).resolves.toMatchObject({ title: 'Evening routine' });

    // A failed post goes back to the unplaced stock of the current month.
    const failed = job({ status: 'FAILED', completedAt: null, errorMessage: 'Social API quota (x_quota_exhausted)' });
    await expect(retryVideo(failed as unknown as UploadJob, NOW)).rejects.toMatchObject({ code: 'plan_limit' });
  });
});

// X Developer Policy: never post identical or substantially similar content across multiple accounts.
describe('the same text on several X accounts', () => {
  const OTHER = 'x:2222222222';
  const waiting = { status: 'QUEUED', completedAt: null, scheduledAt: new Date('2026-12-20T10:00:00Z') };
  const refusal = { status: 409, code: 'x_duplicate_text', extra: { platform: 'x' } };

  it('refuses a post whose text another X account already has, ignoring case and spacing', async () => {
    onPlan('SOLO');
    job({ ...waiting, channelId: OTHER, description: 'Day one' });
    const twin = createVideo('u1', null, video({ title: 'morning  ROUTINE', description: ' Day one ' }), NOW);
    await expect(twin).rejects.toMatchObject(refusal);
    await expect(twin).rejects.toThrow('Another of your X accounts already has a post with this text. X does not allow the same text on several accounts: change the text for this account.');
    expect(m.jobs).toHaveLength(1);
    await expect(createVideo('u1', null, video({ description: 'Day two' }), NOW)).resolves.toMatchObject({ created: true });
  });

  it('lets the first of two accounts take a text and refuses the second, as a multi-channel post does', async () => {
    onPlan('SOLO');
    await expect(createVideo('u1', null, video(), NOW)).resolves.toMatchObject({ created: true });
    await expect(createVideo('u1', null, video({ channelId: OTHER }), NOW)).rejects.toMatchObject(refusal);
  });

  it('counts waiting, running and recently published posts, not failed, cancelled, old or other people\'s ones', async () => {
    onPlan('SOLO');
    const day = 86_400_000;
    job({ channelId: OTHER, status: 'FAILED', completedAt: null });
    job({ channelId: OTHER, status: 'CANCELLED', completedAt: new Date(NOW.getTime() - day) });
    job({ channelId: OTHER, completedAt: new Date(NOW.getTime() - 31 * day) });
    job({ channelId: OTHER, userId: 'u2', ...waiting });
    job({ channelId: 'threads:1', targetPlatform: 'THREADS', ...waiting });
    await expect(createVideo('u1', null, video(), NOW)).resolves.toMatchObject({ created: true });
    m.jobs = m.jobs.filter(row => row.channelId !== CHANNEL);

    for (const recent of [{ completedAt: new Date(NOW.getTime() - 29 * day) }, { status: 'UPLOADING', completedAt: null }, waiting]) {
      const row = job({ channelId: OTHER, ...recent });
      await expect(createVideo('u1', null, video(), NOW)).rejects.toMatchObject(refusal);
      m.jobs.splice(m.jobs.indexOf(row), 1);
    }
  });

  it('checks an edited, retried, restored or moved post the same way', async () => {
    onPlan('SOLO');
    job({ ...waiting, channelId: OTHER, title: 'Evening routine' });
    const queued = job({ ...waiting, scheduledAt: new Date('2026-12-21T10:00:00Z') });
    await expect(editVideo(queued as unknown as UploadJob, { title: 'Evening routine' })).rejects.toMatchObject(refusal);
    expect(queued.title).toBe('Morning routine');
    await expect(editVideo(queued as unknown as UploadJob, { title: 'Evening walk' })).resolves.toMatchObject({ title: 'Evening walk' });

    const failed = job({ status: 'FAILED', completedAt: null, title: 'Evening routine', errorMessage: 'Social API network' });
    await expect(retryVideo(failed as unknown as UploadJob, NOW)).rejects.toMatchObject(refusal);
    await expect(rescheduleVideo(failed as unknown as UploadJob, 'auto', NOW)).rejects.toMatchObject(refusal);
    expect(failed.status).toBe('FAILED');
    const cancelled = job({ status: 'CANCELLED', title: 'Evening routine' });
    await expect(restoreVideo(cancelled as unknown as UploadJob, true, NOW)).rejects.toMatchObject(refusal);
    expect(cancelled.status).toBe('CANCELLED');
  });
});

describe('delivering X posts', () => {
  const due = (over: Partial<Job> = {}) => job({ status: 'QUEUED', completedAt: null, scheduledAt: new Date('2026-12-02T09:59:00Z'),
    metadata: { social: { platform: 'x', stage: 'new' }, autopost: {} }, ...over });

  it('fails the post on Free without any X request and keeps the channel connected', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const post = due();
    await processSocialQueue();
    expect(m.advanceX).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
    expect(post).toMatchObject({ status: 'FAILED', errorMessage: 'Social API quota (x_plan_required)', lockedBy: null });
    expect(m.lost).not.toHaveBeenCalled();
  });

  it('holds a post after a downgrade once the month is spent, and lets a paid plan with room through', async () => {
    onPlan('SOLO');
    plain(150);
    const held = due();
    await processSocialQueue();
    expect(m.advanceX).not.toHaveBeenCalled();
    expect(held).toMatchObject({ status: 'FAILED', errorMessage: 'Social API quota (x_quota_exhausted)' });
    expect(m.lost).not.toHaveBeenCalled();

    m.jobs.splice(0, 1);
    const sent = due();
    m.advanceX.mockResolvedValue({ platform: 'x', stage: 'processing' });
    await processSocialQueue();
    expect(m.advanceX).toHaveBeenCalledTimes(1);
    expect(m.advanceX.mock.calls[0][1]).toMatchObject({ id: sent.id });
  });

  it('counts running deliveries but not later scheduled posts, and does not stop a delivery under way', async () => {
    onPlan('SOLO');
    plain(149);
    job({ status: 'QUEUED', completedAt: null, scheduledAt: new Date('2026-12-20T10:00:00Z') });
    const post = { id: 'mine', userId: 'u1', title: 'Morning routine', description: null };
    expect(await xDeliveryBlock(post, 'new')).toBeNull();
    const running = job({ status: 'UPLOADING', completedAt: null, metadata: { social: { platform: 'x', stage: 'processing' } } });
    expect(await xDeliveryBlock(post, 'new')).toBe('x_quota_exhausted');
    expect(await xDeliveryBlock(post, 'processing')).toBeNull();
    running.metadata = { social: { platform: 'x', stage: 'new' } };
    expect(await xDeliveryBlock(post, 'new')).toBeNull();
    m.subs = [];
    expect(await xDeliveryBlock(post, 'processing')).toBe('x_plan_required');
    expect(await xDeliveryBlock({ ...post, userId: 'owner' }, 'new')).toBeNull();
  });
});

describe('X usage in the billing state', () => {
  it('reports units this month next to the plan quota in the phone app and the studio', async () => {
    onPlan('STUDIO');
    plain(3);
    job({ status: 'QUEUED', completedAt: null, scheduledAt: new Date('2026-12-24T10:00:00Z'), description: 'https://a.co' });
    job({ status: 'QUEUED', completedAt: null, scheduledAt: new Date('2027-01-02T10:00:00Z') });
    const res = await mobileBilling(new Request('https://tubeforge.co/api/v1/mobile/billing', { headers: { 'x-forge-key': 'k' } }));
    const body = await res.json();
    expect(body.x).toEqual({ used: 13, allowed: 600, month: '2026-12' });
    expect(body.limits.xUnitsPerMonth).toBe(600);
    expect(body.plans.map((p: { plan: string; limits: { xUnitsPerMonth: number } }) => [p.plan, p.limits.xUnitsPerMonth]))
      .toEqual([['FREE', 0], ['SOLO', 150], ['STUDIO', 600]]);
  });
});
