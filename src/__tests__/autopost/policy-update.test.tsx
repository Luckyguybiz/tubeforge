/**
 * Privacy policy update of 10 December 2026: who is asked to accept it again, how the answer is
 * kept, and what the dialog shows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

interface Log { userId: string; action: string; target: string | null; ipAddress: string; userAgent: string | null }
let users: Record<string, { createdAt: Date; email?: string }> = {};
let googleAccounts = new Set<string>();
let googleChannels = new Set<string>();
let logs: Log[] = [];

vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'test-secret' } }));

vi.mock('@/server/db', () => ({
  db: {
    user: { findUnique: async ({ where }: { where: { id: string } }) => users[where.id] ?? null },
    account: { findFirst: async ({ where }: { where: { userId: string } }) => (googleAccounts.has(where.userId) ? { provider: 'google' } : null) },
    channel: { findFirst: async ({ where }: { where: { userId: string } }) => (googleChannels.has(where.userId) ? { id: 'yt' } : null) },
    auditLog: {
      findMany: async ({ where }: { where: { userId: string; action: string } }) => logs.filter((l) => l.userId === where.userId && l.action === where.action).map((l) => ({ target: l.target })),
      findFirst: async ({ where }: { where: { userId: string; action: string; target: string } }) => logs.find((l) => l.userId === where.userId && l.action === where.action && l.target === where.target) ?? null,
      create: async ({ data }: { data: Log }) => { logs.push(data); return data; },
    },
  },
}));

import { acceptPolicyUpdate, POLICY_ACCEPTED, POLICY_UPDATE_VERSION, policyUpdateDue, policyUpdateNeeded } from '@/lib/autopost/policy-update';
import { PolicyUpdateDialog, policyUpdateCopy } from '@/components/legal/PolicyUpdateDialog';

const before = new Date('2026-11-20T10:00:00Z');
const after = new Date('2026-12-11T10:00:00Z');

beforeEach(() => {
  users = {};
  googleAccounts = new Set();
  googleChannels = new Set();
  logs = [];
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); try { sessionStorage.clear(); } catch { /* jsdom only */ } });

describe('who is asked', () => {
  it('asks only accounts that gave Google data before the new policy and did not accept it', () => {
    expect(policyUpdateDue({ createdBefore: true, hasGoogleData: true, acceptedVersions: [] })).toBe(true);
    expect(policyUpdateDue({ createdBefore: true, hasGoogleData: true, acceptedVersions: [POLICY_UPDATE_VERSION] })).toBe(false);
    expect(policyUpdateDue({ createdBefore: true, hasGoogleData: false, acceptedVersions: [] })).toBe(false);
    expect(policyUpdateDue({ createdBefore: false, hasGoogleData: true, acceptedVersions: [] })).toBe(false);
  });

  it('reads the account, its Google links and earlier answers', async () => {
    users = { old: { createdAt: before }, fresh: { createdAt: after }, mail: { createdAt: before }, channel: { createdAt: before } };
    googleAccounts = new Set(['old', 'fresh']);
    googleChannels = new Set(['channel']);
    expect(await policyUpdateNeeded('old')).toBe(true);
    expect(await policyUpdateNeeded('channel')).toBe(true);
    expect(await policyUpdateNeeded('fresh')).toBe(false);
    expect(await policyUpdateNeeded('mail')).toBe(false);
    expect(await policyUpdateNeeded('missing')).toBe(false);
  });

  it("never asks the reviewers' account", async () => {
    vi.stubEnv('AUTOPOST_REVIEW_EMAIL', 'review@example.com');
    vi.stubEnv('AUTOPOST_REVIEW_CODE', '123456');
    users = { review: { createdAt: before, email: 'Review@Example.com' }, person: { createdAt: before, email: 'person@example.com' } };
    googleAccounts = new Set(['review', 'person']);
    expect(await policyUpdateNeeded('review')).toBe(false);
    expect(await policyUpdateNeeded('person')).toBe(true);
    vi.unstubAllEnvs();
  });

  it('keeps one answer in the audit log and stops asking after it', async () => {
    users = { old: { createdAt: before } };
    googleAccounts = new Set(['old']);
    await acceptPolicyUpdate('old', '203.0.113.7', 'Browser/1.0');
    await acceptPolicyUpdate('old', '203.0.113.7', 'Browser/1.0');
    expect(logs).toEqual([{ userId: 'old', action: POLICY_ACCEPTED, target: POLICY_UPDATE_VERSION, metadata: { document: 'privacy' }, ipAddress: '203.0.113.7', userAgent: 'Browser/1.0' }]);
    expect(await policyUpdateNeeded('old')).toBe(false);
  });
});

describe('dialog', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  });

  it('shows the update when the server asks for it and records the acceptance', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ needed: true, version: POLICY_UPDATE_VERSION })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accepted: true, version: POLICY_UPDATE_VERSION })));
    render(<PolicyUpdateDialog lang="en" privacyHref="/autopost/en/privacy" manageHref="/settings" />);
    expect(await screen.findByRole('heading', { name: 'We updated our Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read the Privacy Policy' })).toHaveAttribute('href', '/autopost/en/privacy');
    expect(screen.getByRole('link', { name: 'Connected accounts' })).toHaveAttribute('href', '/settings');
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'We updated our Privacy Policy' })).toBeNull());
    const [, init] = fetchMock.mock.calls[1];
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ version: POLICY_UPDATE_VERSION });
  });

  it('stays closed when nothing is due and keeps an error visible when saving fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ needed: false, version: POLICY_UPDATE_VERSION })));
    const { unmount } = render(<PolicyUpdateDialog lang="ru" privacyHref="/privacy" />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('heading')).toBeNull();
    unmount();
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ needed: true, version: POLICY_UPDATE_VERSION })))
      .mockResolvedValueOnce(new Response('{}', { status: 500 }));
    render(<PolicyUpdateDialog lang="ru" privacyHref="/privacy" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Принимаю' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось сохранить ответ. Попробуйте ещё раз.');
  });

  it('has the same three points in every language, without long dashes', () => {
    for (const copy of Object.values(policyUpdateCopy)) {
      expect(copy.points).toHaveLength(3);
      const text = JSON.stringify(copy);
      expect(text).not.toMatch(new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']'));
      expect(copy.points[2]).toMatch(/7/);
    }
  });
});
