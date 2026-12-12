// @vitest-environment node
import { expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ findFirst: vi.fn() }));
vi.mock('@/server/db', () => ({ db: { auditLog: { findFirst: m.findFirst } } }));
const { metaDeletionStatus } = await import('@/lib/autopost/meta-deletion-status');

it('finds a code that the Facebook data deletion callback handed out', async () => {
  const code = 'fedcba9876543210';
  m.findFirst.mockResolvedValue({ action: 'autopost.facebook.data_deletion', createdAt: new Date('2026-12-10T08:00:00Z'), metadata: { confirmation: code, removed: 2, channels: 2 } });
  expect(await metaDeletionStatus(code)).toEqual({ state: 'found', network: 'facebook', receivedAt: new Date('2026-12-10T08:00:00Z'), removed: 2, channels: 2 });
  expect(m.findFirst.mock.calls[0][0].where.action.in).toContain('autopost.facebook.data_deletion');
});
