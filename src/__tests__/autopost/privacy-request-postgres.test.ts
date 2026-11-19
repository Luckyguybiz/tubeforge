// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db';
import { generateApiKey } from '@/lib/api-keys';

const mail = vi.hoisted(() => ({ sendEmail: vi.fn(), sendEmailWithReceipt: vi.fn() }));
vi.mock('@/lib/email', () => mail);
vi.mock('@/lib/env', () => ({ env: { AUTH_SECRET: 'local-disposable-privacy-test' } }));

describe.skipIf(!process.env.AUTOPOST_DISPATCH_TEST_DIR)('public account deletion requests', () => {
  let storage: string;
  beforeAll(async () => {
    const [identity] = await db.$queryRaw<{ name: string; dir: string }[]>
      `SELECT current_database() AS name, current_setting('data_directory') AS dir`;
    expect(identity).toEqual({ name: 'autopost_dispatch_test', dir: process.env.AUTOPOST_DISPATCH_TEST_DIR });
    storage = await mkdtemp(join(tmpdir(), 'autopost-privacy-'));
    vi.stubEnv('AUTOPOST_MEDIA_DIR', storage);
    vi.stubEnv('AUTH_SECRET', 'local-disposable-privacy-test');
    mail.sendEmail.mockResolvedValue(undefined);
    mail.sendEmailWithReceipt.mockResolvedValue(true);
  });
  afterAll(async () => {
    if (storage) await rm(storage, { recursive: true, force: true });
    vi.unstubAllEnvs();
    await db.$disconnect();
  });

  it('routes the public request and removes only the account that later confirms from its own device', async () => {
    const { POST } = await import('@/app/api/contact/route');
    const { DELETE } = await import('@/app/api/v1/mobile/account/route');
    const createProfile = async () => {
      const user = await db.user.create({ data: { email: randomUUID() + '@example.invalid' } });
      const key = await generateApiKey(user.id, 'disposable device');
      const channel = await db.channel.create({ data: { id: randomUUID(), title: 'QA', userId: user.id } });
      const job = await db.uploadJob.create({ data: { userId: user.id, channelId: channel.id,
        title: 'QA video', videoUrl: 'https://example.invalid/qa.mp4', scheduledAt: new Date(Date.now() + 3600000) } });
      const directory = join(storage, user.id);
      await mkdir(directory);
      const file = join(directory, 'fixture.mp4');
      await writeFile(file, 'fixture');
      return { user, key, channel, job, file };
    };
    const owner = await createProfile();
    const neighbor = await createProfile();
    const request = await POST(new NextRequest('https://example.invalid/api/contact', { method: 'POST',
      body: JSON.stringify({ product: 'autopost', topic: 'delete-account', email: owner.user.email }) }));
    expect(request.status).toBe(200);
    expect(await db.contactSubmission.count({ where: { email: owner.user.email! } })).toBe(0);
    expect(mail.sendEmailWithReceipt).toHaveBeenCalledWith(expect.objectContaining({ to: 'privacy@tubeforge.co' }));
    expect(await db.uploadJob.count({ where: { id: owner.job.id } })).toBe(1);
    expect(await readFile(owner.file, 'utf8')).toBe('fixture');
    const deviceRequest = (confirm: string) => new Request('https://example.invalid/api/v1/mobile/account', {
      method: 'DELETE', headers: { 'X-Forge-Key': owner.key.fullKey }, body: JSON.stringify({ confirm, locale: 'fr' }),
    });
    expect((await DELETE(deviceRequest(''))).status).toBe(400);
    const removed = await DELETE(deviceRequest('DELETE'));
    expect(await removed.json()).toEqual({ deleted: true, channels: 1, jobs: 1 });
    expect(await db.user.count({ where: { id: owner.user.id } })).toBe(0);
    expect(await db.channel.count({ where: { id: owner.channel.id } })).toBe(0);
    expect(await db.uploadJob.count({ where: { id: owner.job.id } })).toBe(0);
    expect(await db.apiKey.count({ where: { id: owner.key.entry.id } })).toBe(0);
    await expect(readFile(owner.file)).rejects.toMatchObject({ code: 'ENOENT' });
    expect((await DELETE(deviceRequest('DELETE'))).status).toBe(401);
    expect(await db.auditLog.count({ where: { action: 'autopost.account.delete', target: owner.user.id } })).toBe(1);
    expect(mail.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: owner.user.email, template: 'autopost-account-deleted' }));
    expect(await db.uploadJob.count({ where: { id: neighbor.job.id } })).toBe(1);
    expect(await db.apiKey.count({ where: { id: neighbor.key.entry.id, revokedAt: null } })).toBe(1);
    expect(await readFile(neighbor.file, 'utf8')).toBe('fixture');
  });
});
