// @vitest-environment node
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { POST } from '@/app/api/v1/autopost-web/android-test/route';
import { readAndroidTestRequest } from '@/lib/autopost/android-test';
import { rememberAccountEligibility } from '@/lib/autopost/eligibility-server';

const m = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: m.auth }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));
const execute = promisify(execFile);
describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('invitation consent and Play Console export', () => {
  afterAll(() => vi.unstubAllEnvs());
  beforeAll(async () => {
    vi.stubEnv('AUTH_SECRET', 'local-invitation-test-only');
    const [identity] = await db.$queryRaw<{ name: string; directory: string }[]>`
      SELECT current_database() AS name, current_setting('data_directory') AS directory`;
    expect(identity).toEqual({ name: 'autopost_dispatch_test', directory: process.env.AUTOPOST_DISPATCH_TEST_DIR });
  });
  it('exports only the account that confirmed and withdraws it after switching away and back', async () => {
    const origin = process.env.NEXT_PUBLIC_APP_URL || 'https://tubeforge.co';
    const temp = await mkdtemp(join(tmpdir(), 'autopost-invitation-'));
    const first = 'first-' + randomUUID() + '@example.invalid';
    const second = 'play-' + randomUUID() + '@example.invalid';
    const cli = (...args: string[]) => execute(process.execPath, ['scripts/autopost-android-testers.mjs', ...args]);
    const count = async () => JSON.parse((await cli('--count')).stdout).invitationRequests;
    const action = async (tag: string, withdraw = false) => POST(new Request(origin + '/api/v1/autopost-web/android-test', {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tag, locale: 'pt-br', action: withdraw ? 'withdraw' : 'request', ...(withdraw ? {} : { consent: true }) }),
    }));
    try {
      const before = await count();
      const wrong = await db.user.create({ data: { email: first } });
      const play = await db.user.create({ data: { email: second } });
      await rememberAccountEligibility(wrong.id);
      await rememberAccountEligibility(play.id);
      const oldAccount = await readAndroidTestRequest(wrong.id);
      const playAccount = await readAndroidTestRequest(play.id);
      expect(oldAccount?.requested).toBe(false);
      expect(playAccount?.requested).toBe(false);
      if (!oldAccount || !playAccount) throw new Error('Missing fixture account');

      m.auth.mockResolvedValue({ user: { id: play.id } });
      expect((await action(playAccount.tag)).status).toBe(200);
      expect(await count()).toBe(before + 1);
      const file = join(temp, 'invites.csv');
      await cli('--csv', file);
      const rows = (await readFile(file, 'utf8')).trim().split(/\r?\n/);
      expect(rows).toContain(second);
      expect(rows).not.toContain(first);
      expect((await stat(file)).mode & 0o777).toBe(0o600);
      m.auth.mockResolvedValue({ user: { id: wrong.id } });
      expect((await readAndroidTestRequest(wrong.id))?.requested).toBe(false);
      m.auth.mockResolvedValue({ user: { id: play.id } });
      expect((await action(playAccount.tag, true)).status).toBe(200);
      expect(await count()).toBe(before);
      const remaining = join(temp, 'remaining.csv');
      await cli('--csv', remaining);
      expect((await readFile(remaining, 'utf8')).split(/\r?\n/)).not.toContain(second);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
});
