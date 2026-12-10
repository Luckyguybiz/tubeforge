// @vitest-environment node
/**
 * Pinterest Developer Guidelines: the end user must choose each Pin to be published. A Pinterest post without the
 * board the person chose is refused when it is scheduled; delivery never picks a board (grant-delivery.test.ts).
 */
import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/server/db', () => ({ db: {
  channel: { findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => ({ id: where.id, userId: where.userId, platform: 'PINTEREST' })) },
  account: { findFirst: vi.fn(async () => null) },
  $transaction: m.transaction,
} }));
vi.mock('@/lib/autopost/social/grant-client', () => ({ channelGrantFromOtherApp: vi.fn(async () => false) }));
vi.mock('@/lib/autopost/social/new-post', () => ({ prepareSocialPost: vi.fn(async () => ({ platform: 'pinterest', stage: 'new' })) }));

const { createVideo } = await import('@/lib/autopost/service');

type NewVideo = Parameters<typeof createVideo>[2];
const post = (over: Partial<NewVideo> = {}): NewVideo => ({
  channelId: 'pinterest:1', title: 'Morning routine', description: 'Day one', fileId: 'f1', publishAt: 'auto', visibility: 'public',
  ext: 'mp4', size: 1000, durationSec: 10, videoUrl: 'https://tubeforge.co/media/v.mp4', thumbnailUrl: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  // The checks under test run before the create transaction; reaching it means the post passed them.
  m.transaction.mockRejectedValue(new Error('reached the create transaction'));
});

it('refuses a Pinterest post without a board before anything is queued', async () => {
  const refused = createVideo('u1', null, post());
  await expect(refused).rejects.toMatchObject({ status: 400, code: 'pinterest_board_required', extra: { platform: 'pinterest' } });
  await expect(refused).rejects.toThrow('Choose a Pinterest board for this post');
  expect(m.transaction).not.toHaveBeenCalled();
});

it('lets a Pinterest post with the chosen board through to scheduling', async () => {
  await expect(createVideo('u1', null, post({ pinterestBoardId: '901' }))).rejects.toThrow('reached the create transaction');
});
