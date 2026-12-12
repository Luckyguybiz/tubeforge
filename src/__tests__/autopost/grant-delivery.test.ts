// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Delivery } from '@/lib/autopost/social/delivery';

const m = vi.hoisted(() => ({
  findFirst: vi.fn(), updateMany: vi.fn(), config: vi.fn(),
  prepare: vi.fn(), threadsPublish: vi.fn(), permalink: vi.fn(),
  linkedinUpload: vi.fn(), linkedinPublish: vi.fn(),
  boards: vi.fn(), pinUpload: vi.fn(), createPin: vi.fn(), checkBoard: vi.fn(),
  file: '',
}));
vi.mock('@/server/db', () => ({ db: { account: { findFirst: m.findFirst, updateMany: m.updateMany } } }));
vi.mock('@/lib/autopost/social/config', () => ({ studioGrantConfig: m.config }));
vi.mock('@/lib/autopost/social/security', () => ({ openToken: (v: string) => v.replace('sealed:', ''), sealToken: (v: string) => 'sealed:' + v }));
vi.mock('@/lib/autopost/media', () => ({ localPathFromUrl: () => m.file }));
vi.mock('@/lib/autopost/social/threads-oauth', () => ({ renewThreadsToken: vi.fn(), ThreadsTokenRevoked: class extends Error {} }));
vi.mock('@/lib/autopost/social/pinterest-oauth', () => ({ refreshPinterestToken: vi.fn() }));
vi.mock('@/lib/autopost/social/threads-video', () => ({ ThreadsVideo: class {
  prepare = m.prepare; publishWhenReady = m.threadsPublish; permalink = m.permalink;
} }));
vi.mock('@/lib/autopost/social/linkedin-video', () => ({ LinkedInMemberVideo: class {
  upload = m.linkedinUpload; publishWhenReady = m.linkedinPublish;
} }));
vi.mock('@/lib/autopost/social/pinterest-video', () => ({
  PinterestApiError: class extends Error { constructor(readonly status: number) { super('HTTP ' + status); } },
  PinterestVideo: class { boards = m.boards; upload = m.pinUpload; createPinWhenReady = m.createPin; checkBoard = m.checkBoard; },
}));

const { advanceGrantDelivery } = await import('@/lib/autopost/social/grant-delivery');

const job = (channelId: string, title = 'Morning routine', description: string | null = 'Day one') =>
  ({ userId: 'owner', channelId, videoUrl: 'https://tubeforge.co/media/v.mp4', title, description });
function run(platform: 'threads' | 'linkedin' | 'pinterest', initial: Partial<Delivery> = {}) {
  let state = { platform, stage: 'new', ...initial } as Delivery;
  const stages: string[] = [];
  const save = vi.fn(async (next: Delivery) => { state = next; stages.push(next.stage); });
  return { stages, save, get state() { return state; }, step: (j: ReturnType<typeof job>) => advanceGrantDelivery(state, j, save) };
}

beforeEach(() => {
  vi.clearAllMocks();
  const dir = mkdtempSync(join(tmpdir(), 'grant-'));
  m.file = join(dir, 'v.mp4');
  writeFileSync(m.file, 'video-bytes');
  m.config.mockReturnValue({ clientId: 'client', clientSecret: 'secret' });
  m.findFirst.mockResolvedValue({ id: 'acc', access_token: 'sealed:tok', refresh_token: null, expires_at: null,
    scope: 'threads_basic,threads_content_publish w_member_social pins:write boards:read' });
});

describe('scheduled delivery to Threads, LinkedIn and Pinterest', () => {
  it('Threads: saves the container, then posts only after the grant is confirmed current', async () => {
    m.prepare.mockResolvedValue('901');
    m.threadsPublish.mockImplementation(async (_id: string, before: () => Promise<void>) => { await before(); return '777'; });
    m.permalink.mockResolvedValue('https://www.threads.com/@me/post/abc');
    const d = run('threads');
    await d.step(job('threads:42'));
    expect(m.prepare).toHaveBeenCalledWith('https://tubeforge.co/media/v.mp4', 'Morning routine\n\nDay one');
    expect(d.state).toMatchObject({ stage: 'processing', providerId: '901' });
    await d.step(job('threads:42'));
    expect(d.stages).toEqual(['initializing', 'processing', 'publishing', 'published', 'published']);
    expect(d.state).toMatchObject({ remoteId: '777', externalUrl: 'https://www.threads.com/@me/post/abc' });
  });

  it('Threads: refuses a caption over 500 characters before calling the network', async () => {
    const d = run('threads');
    await expect(d.step(job('threads:42', 'x'.repeat(400), 'y'.repeat(200)))).rejects.toMatchObject({ code: 'rejected', providerCode: 'caption_too_long' });
    expect(m.prepare).not.toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
  });

  it('never resends a publish whose answer was lost', async () => {
    const d = run('linkedin', { stage: 'publishing', providerId: 'urn:li:video:1', startedAt: new Date().toISOString() });
    await expect(d.step(job('urn:li:person:p'))).rejects.toMatchObject({ uncertain: true, providerCode: 'unknown_delivery' });
    expect(m.linkedinPublish).not.toHaveBeenCalled();
  });

  it('LinkedIn: uploads the local file and posts publicly', async () => {
    m.linkedinUpload.mockResolvedValue('urn:li:video:1');
    m.linkedinPublish.mockResolvedValue('urn:li:share:5');
    const d = run('linkedin');
    await d.step(job('urn:li:person:p'));
    expect(m.linkedinUpload.mock.calls[0][0]).toBeInstanceOf(Blob);
    await d.step(job('urn:li:person:p'));
    expect(m.linkedinPublish.mock.calls[0].slice(0, 3)).toEqual(['urn:li:video:1', 'Morning routine\n\nDay one', 'PUBLIC']);
    expect(d.state).toMatchObject({ stage: 'published', externalUrl: 'https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A5/' });
  });

  it('Pinterest: a post without a board the person chose fails and no board is picked for them', async () => {
    // Pinterest Developer Guidelines: the end user must choose each Pin to be published.
    m.boards.mockResolvedValue({ boards: [{ id: '12', name: 'Shorts', privacy: 'PUBLIC' }] });
    const d = run('pinterest');
    await expect(d.step(job('pinterest:1'))).rejects.toMatchObject({ code: 'rejected', retryable: false, uncertain: false,
      providerCode: 'pinterest_board_required' });
    expect(m.boards).not.toHaveBeenCalled();
    expect(m.checkBoard).not.toHaveBeenCalled();
    expect(m.pinUpload).not.toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
  });

  it('Pinterest: checks again later while the video is processing, on the chosen board', async () => {
    m.checkBoard.mockResolvedValue(undefined);
    m.pinUpload.mockResolvedValue('555');
    m.createPin.mockResolvedValue(null);
    const d = run('pinterest', { target: '12' });
    await d.step(job('pinterest:1'));
    expect(d.state).toMatchObject({ stage: 'processing', providerId: '555', target: '12' });
    // Still processing at Pinterest: check again later without a new upload.
    await d.step(job('pinterest:1'));
    expect(m.createPin.mock.calls[0].slice(0, 4)).toEqual(['555', { id: '12', privacy: 'PUBLIC' }, 'Morning routine', 'Day one']);
    expect(m.pinUpload).toHaveBeenCalledTimes(1);
    expect(d.state.stage).toBe('processing');
  });

  it('Pinterest: pins to the board chosen in the composer while it stays public', async () => {
    m.checkBoard.mockRejectedValueOnce(new Error('Confirm the Pinterest board and its current visibility'));
    await expect(run('pinterest', { target: '31' }).step(job('pinterest:1'))).rejects.toMatchObject({ providerCode: 'pinterest_board_unavailable' });
    expect(m.pinUpload).not.toHaveBeenCalled();

    m.checkBoard.mockResolvedValueOnce(undefined);
    m.pinUpload.mockResolvedValue('556');
    const d = run('pinterest', { target: '31' });
    await d.step(job('pinterest:1'));
    expect(m.checkBoard).toHaveBeenLastCalledWith({ id: '31', privacy: 'PUBLIC' });
    expect(m.boards).not.toHaveBeenCalled();
    expect(d.state).toMatchObject({ stage: 'processing', providerId: '556', target: '31' });

    // A personal account: Pinterest refuses to read the board (403), the chosen board is still used.
    m.checkBoard.mockResolvedValueOnce('unreadable');
    m.pinUpload.mockResolvedValue('557');
    const personal = run('pinterest', { target: '32' });
    await personal.step(job('pinterest:1'));
    expect(personal.state).toMatchObject({ stage: 'processing', providerId: '557', target: '32' });
  });

  it('reports a lost connection when the grant or its publish permission is gone', async () => {
    m.findFirst.mockResolvedValue({ id: 'acc', access_token: 'sealed:tok', refresh_token: null, expires_at: null, scope: 'threads_basic' });
    await expect(run('threads').step(job('threads:42'))).rejects.toMatchObject({ code: 'auth' });
    m.config.mockReturnValue(null);
    await expect(run('threads').step(job('threads:42'))).rejects.toMatchObject({ code: 'auth' });
  });

  it('starts over after a failed upload because nothing can be public yet', async () => {
    m.linkedinUpload.mockRejectedValue(new Error('LinkedIn video API returned HTTP 503'));
    const d = run('linkedin');
    await expect(d.step(job('urn:li:person:p'))).rejects.toMatchObject({ code: 'network', retryable: true });
    expect(d.state.stage).toBe('new');
  });
});
