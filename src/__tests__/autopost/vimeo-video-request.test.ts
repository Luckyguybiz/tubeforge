// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/autopost-web/vimeo/videos/route';
import { eligibleRequest } from './eligible-request';
import { sealToken } from '@/lib/autopost/social/security';
import { VimeoApiError, VimeoTransferError } from '@/lib/autopost/social/vimeo-video';

const m = vi.hoisted(() => ({ account: vi.fn(), create: vi.fn(), read: vi.fn(), consume: vi.fn(), file: vi.fn(), audit: vi.fn(), draft: vi.fn(), transfer: vi.fn(), session: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: m.session }));
vi.mock('@/server/db', () => ({ db: { account: { findFirst: m.account }, verificationToken: { create: m.create, findUnique: m.read, deleteMany: m.consume }, auditLog: { create: m.audit } } }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));
vi.mock('@/lib/autopost/media', () => ({ findVideo: m.file, isFileId: (id: unknown) => typeof id === 'string' && id.length > 0, mediaUrl: () => '/asset', localPathFromUrl: () => __filename }));
vi.mock('@/lib/autopost/social/vimeo-video', async load => {
  const real = await load<typeof import('@/lib/autopost/social/vimeo-video')>();
  return { ...real, VimeoVideo: class { create = m.draft; transfer = m.transfer; } };
});

const origin = 'https://tubeforge.co', accountId = 'vimeo:12345';
const call = (body: unknown) => POST(eligibleRequest(origin + '/api/v1/autopost-web/vimeo/videos', { method: 'POST', headers: { origin }, body: JSON.stringify(body) }));
const prep = (over: object = {}) => call({ step: 'prepare', accountId, fileId: 'owned', title: 'Demo', description: 'Travel', privacy: 'anybody', ...over });
const draft = { videoId: '777', link: 'https://vimeo.com/777', uploadLink: 'https://files.tus.vimeo.com/x', size: 2048 };
let rows: { token: string; identifier: string; expires: Date }[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'q'.repeat(40)); vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  vi.stubEnv('AUTOPOST_VIMEO_CLIENT_ID', 'app'); vi.stubEnv('AUTOPOST_VIMEO_CLIENT_SECRET', 'secret');
  m.session.mockResolvedValue({ user: { id: 'owner' } });
  m.account.mockImplementation(async ({ where }) => where.providerAccountId === accountId
    ? { id: 'row', scope: 'public private upload', access_token: sealToken('token', 'owner:vimeo:' + accountId + ':access') } : null);
  m.file.mockResolvedValue({ ext: 'mp4', size: 2048 });
  m.audit.mockResolvedValue({});
  m.transfer.mockResolvedValue(undefined);
  rows = [];
  m.create.mockImplementation(async ({ data }) => { rows.push(data); });
  m.read.mockImplementation(async ({ where }) => rows.find(row => row.token === where.token) ?? null);
  m.consume.mockImplementation(async ({ where }) => { const before = rows.length; rows = rows.filter(row => row.token !== where.token); return { count: before - rows.length }; });
});
afterEach(() => vi.unstubAllEnvs());

it('is available only to studio testers with a Vimeo grant', async () => {
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'someone-else');
  expect((await prep()).status).toBe(403);
  vi.stubEnv('AUTOPOST_SOCIAL_TEST_USER_IDS', 'owner');
  expect((await prep({ accountId: 'vimeo:999' })).status).toBe(409);
  expect((await prep({ accountId: 'pinterest:1' })).status).toBe(400);
  expect((await prep({ title: 'x'.repeat(129) })).status).toBe(400);
  expect((await prep({ privacy: 'password' })).status).toBe(400);
  expect(m.create).not.toHaveBeenCalled();
  m.session.mockResolvedValueOnce(null);
  expect((await prep()).status).toBe(401);
});

it('prepares without contacting Vimeo and creates exactly one video for overlapping confirmations', async () => {
  const response = await prep();
  expect(response.status).toBe(200);
  const { ticket, status } = await response.json();
  expect(status).toBe('ready');
  expect(m.draft).not.toHaveBeenCalled();
  m.draft.mockResolvedValue(draft);
  const publish = () => call({ step: 'publish', confirm: true, accountId, ticket });
  const responses = await Promise.all([publish(), publish()]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  expect(m.draft).toHaveBeenCalledTimes(1);
  expect(m.draft).toHaveBeenCalledWith({ size: 2048, name: 'Demo', description: 'Travel', privacy: 'anybody' });
  const done = responses.find(r => r.status === 200)!;
  expect(await done.json()).toEqual({ status: 'processing', videoId: '777', link: 'https://vimeo.com/777' });
  expect(m.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'autopost.vimeo.publish', target: accountId }) });
  expect((await publish()).status).toBe(409);
  expect(m.draft).toHaveBeenCalledTimes(1);
});

it('requires confirmation and refuses changed settings or another account', async () => {
  const { ticket } = await (await prep()).json();
  expect((await call({ step: 'publish', accountId, ticket })).status).toBe(400);
  expect((await call({ step: 'publish', confirm: true, accountId, ticket, title: 'Changed' })).status).toBe(400);
  m.account.mockResolvedValueOnce({ id: 'row', scope: 'upload', access_token: sealToken('token', 'owner:vimeo:vimeo:42:access') });
  expect((await call({ step: 'publish', confirm: true, accountId: 'vimeo:42', ticket })).status).toBe(400);
  expect(m.draft).not.toHaveBeenCalled();
});

it('explains missing upload approval and keeps the ticket for a retry', async () => {
  const { ticket } = await (await prep()).json();
  m.draft.mockRejectedValueOnce(new VimeoApiError(403, 3400)).mockResolvedValueOnce(draft);
  const publish = () => call({ step: 'publish', confirm: true, accountId, ticket });
  const refused = await publish();
  expect(refused.status).toBe(403);
  expect((await refused.json()).error.code).toBe('vimeo_upload_unapproved');
  expect((await publish()).status).toBe(200);
  expect(m.draft).toHaveBeenCalledTimes(2);
});

it.each([
  [new VimeoApiError(403, 4102), 'vimeo_quota'],
  [new VimeoApiError(401, 8003), 'channel_lost'],
  [new VimeoApiError(429, null), 'rate_limited'],
])('maps Vimeo refusal %s to %s', async (error, code) => {
  const { ticket } = await (await prep()).json();
  m.draft.mockRejectedValueOnce(error);
  expect((await (await call({ step: 'publish', confirm: true, accountId, ticket })).json()).error.code).toBe(code);
});

it('maps a plan refusal of unlisted videos and reports an unconfirmed transfer without a retry', async () => {
  const { ticket } = await (await prep({ privacy: 'unlisted' })).json();
  m.draft.mockRejectedValueOnce(new VimeoApiError(400, 2204)).mockResolvedValueOnce(draft);
  expect((await (await call({ step: 'publish', confirm: true, accountId, ticket })).json()).error.code).toBe('vimeo_privacy_unavailable');
  m.transfer.mockRejectedValueOnce(new VimeoTransferError(draft.link, 'offset'));
  const failed = await call({ step: 'publish', confirm: true, accountId, ticket });
  expect(failed.status).toBe(502);
  expect((await failed.json()).error).toMatchObject({ code: 'upload_incomplete', link: draft.link });
  expect((await call({ step: 'publish', confirm: true, accountId, ticket })).status).toBe(409);
  expect(m.draft).toHaveBeenCalledTimes(2);
});

it('refuses grants without upload access and missing or changed files', async () => {
  m.account.mockResolvedValueOnce({ id: 'row', scope: 'public private', access_token: 'sealed' });
  expect((await (await prep()).json()).error.code).toBe('vimeo_upload_unapproved');
  m.file.mockResolvedValueOnce({ ext: 'webm', size: 10 });
  expect((await (await prep()).json()).error.code).toBe('unsupported_vimeo_video');
  const { ticket } = await (await prep()).json();
  m.file.mockResolvedValueOnce({ ext: 'mp4', size: 99 });
  expect((await (await call({ step: 'publish', confirm: true, accountId, ticket })).json()).error.code).toBe('file_missing');
  expect(m.draft).not.toHaveBeenCalled();
});
