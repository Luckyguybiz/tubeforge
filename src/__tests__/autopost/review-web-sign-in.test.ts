// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ findFirst: vi.fn(), issueCode: vi.fn(), send: vi.fn() }));
vi.mock('@/server/db', () => ({ db: { verificationToken: { findFirst: m.findFirst }, user: { findUnique: vi.fn() } } }));
vi.mock('@/lib/email-code', () => ({ issueCode: m.issueCode, hashCode: () => 'h', normalizeEmail: (s: string) => s.trim().toLowerCase(), CODE_TTL_MS: 900000 }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));
vi.mock('@/lib/email', () => ({ sendEmail: m.send, sendEmailWithReceipt: m.send }));

const { POST: send } = await import('@/app/api/auth/email/send/route');
const { POST: verify } = await import('@/app/api/auth/email/verify/route');

const req = (path: string, body: object) =>
  new NextRequest('https://tubeforge.co' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv('AUTOPOST_REVIEW_EMAIL', 'Review@Example.invalid');
  vi.stubEnv('AUTOPOST_REVIEW_CODE', '482913');
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it('does not mail or issue a code to the review address in the studio', async () => {
  const res = await send(req('/api/auth/email/send', { email: 'review@example.invalid', journey: 'autopost' }));
  expect(res.status).toBe(200);
  expect(m.issueCode).not.toHaveBeenCalled();
  expect(m.send).not.toHaveBeenCalled();
});

it('accepts only the fixed review code for the review address', async () => {
  expect((await verify(req('/api/auth/email/verify', { email: 'review@example.invalid', code: '482913' }))).status).toBe(200);
  expect((await verify(req('/api/auth/email/verify', { email: 'review@example.invalid', code: '000000' }))).status).toBe(400);
  expect(m.findFirst).not.toHaveBeenCalled();
});

it('keeps ordinary addresses on mailed codes', async () => {
  m.findFirst.mockResolvedValue(null);
  expect((await verify(req('/api/auth/email/verify', { email: 'creator@example.invalid', code: '482913' }))).status).toBe(400);
  expect(m.findFirst).toHaveBeenCalled();
});

it('is off when the review code is not set', async () => {
  vi.stubEnv('AUTOPOST_REVIEW_CODE', '');
  m.findFirst.mockResolvedValue(null);
  expect((await verify(req('/api/auth/email/verify', { email: 'review@example.invalid', code: '482913' }))).status).toBe(400);
});
