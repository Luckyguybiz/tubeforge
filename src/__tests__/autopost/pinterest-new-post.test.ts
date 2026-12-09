// @vitest-environment node
import { expect, it, vi } from 'vitest';

vi.mock('@/lib/autopost/social/tokens', () => ({ socialToken: vi.fn() }));
const { prepareSocialPost } = await import('@/lib/autopost/social/new-post');
const pin = { id: 'pinterest:42', platform: 'PINTEREST' };
const post = { title: 't', description: '', visibility: 'public', durationSec: 10 };

it('keeps the board chosen in the studio as the Pinterest delivery target', async () => {
  await expect(prepareSocialPost('owner', pin, { ...post, pinterestBoardId: '901' })).resolves.toEqual({ platform: 'pinterest', stage: 'new', target: '901' });
  // The phone app sends no board: delivery picks the first public board as before.
  await expect(prepareSocialPost('owner', pin, post)).resolves.toEqual({ platform: 'pinterest', stage: 'new' });
  await expect(prepareSocialPost('owner', pin, { ...post, visibility: 'private', pinterestBoardId: '901' })).rejects.toMatchObject({ providerCode: 'public_only' });
});
