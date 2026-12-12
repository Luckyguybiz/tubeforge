import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/db', () => ({ db: {} }));

import { isRussianIp, parseIp } from '@/lib/ru-data/geo';
import { handleRuWrite, type RuDeps } from '@/lib/ru-data/extension';
import { forgetRussianCache, newRecordId, RU_MARK_ACTION } from '@/lib/ru-data/marks';
import { RuDataUnavailableError, type RuStore } from '@/lib/ru-data/store';
import { ruLoginErrorPath, ruUnavailableMessage } from '@/lib/ru-data/gate';

const DASHES = String.fromCharCode(0x2013, 0x2014);

describe('Russian addresses', () => {
  it('finds Russian IPv4 and IPv6 blocks and nothing else', () => {
    for (const ip of ['77.88.55.88', '87.250.250.242', '5.255.255.242', '95.213.4.1', '2a02:6b8::2:242', '[2a02:6b8::feed]', '::ffff:77.88.55.88']) {
      expect(isRussianIp(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '1.1.1.1', '57.128.254.111', '51.81.84.97', '2001:4860:4860::8888', '2606:4700::1111']) {
      expect(isRussianIp(ip), ip).toBe(false);
    }
  });

  it('treats junk as not Russian', () => {
    for (const ip of [null, undefined, '', 'unknown', '300.1.1.1', '1.2.3', '2a02:6b8:::1', 'zz::1', '1:2:3:4:5:6:7:8:9']) {
      expect(isRussianIp(ip as string)).toBe(false);
    }
    expect(parseIp('10.0.0.1')).toEqual({ version: 4, value: 167772161 });
  });
});

type Call = [string, ...unknown[]];

function setup(options: { russianRequest?: boolean; marked?: string[]; failStore?: boolean } = {}) {
  const calls: Call[] = [];
  const marks = new Set(options.marked ?? []);
  const users: Record<string, { id: string; email: string; name: string | null; image: string | null }> = {
    u_ru: { id: 'u_ru', email: 'ru@example.com', name: 'Иван', image: null },
    u_new: { id: 'u_new', email: 'new@example.com', name: null, image: null },
    u_world: { id: 'u_world', email: 'w@example.com', name: 'W', image: null },
  };
  const channels: Record<string, { id: string; userId: string }> = {
    ch_ru: { id: 'ch_ru', userId: 'u_ru' },
    ch_world: { id: 'ch_world', userId: 'u_world' },
  };
  const accounts = [
    { userId: 'u_ru', provider: 'google', providerAccountId: 'g-ru' },
    { userId: 'u_world', provider: 'google', providerAccountId: 'g-world' },
  ];
  const main = {
    auditLog: {
      findFirst: vi.fn(async ({ where }: { where: { target: string } }) => (marks.has(where.target) ? { id: 'mark' } : null)),
      create: vi.fn(async ({ data }: { data: { target: string; action: string } }) => {
        calls.push(['main.mark', data.target]);
        if (data.action === RU_MARK_ACTION) marks.add(data.target);
        return { id: 'mark' };
      }),
      deleteMany: vi.fn(async ({ where }: { where: { target: string } }) => {
        calls.push(['main.unmark', where.target]);
        marks.delete(where.target);
        return { count: 1 };
      }),
    },
    user: {
      findUnique: vi.fn(async ({ where, select }: { where: { id?: string; email?: string }; select: Record<string, unknown> }) => {
        const user = Object.values(users).find((u) => u.id === where.id || u.email === where.email);
        if (!user) return null;
        if (!select.accounts) return { id: user.id };
        return {
          ...user,
          accounts: accounts.filter((a) => a.userId === user.id).map(({ provider, providerAccountId }) => ({ provider, providerAccountId })),
          channels: Object.values(channels).filter((c) => c.userId === user.id).map((c) => ({ id: c.id, platform: 'YOUTUBE', title: 'T', thumbnail: null })),
          auditLogs: [{ id: 'a1', action: 'autopost.sign_in', ipAddress: '77.88.55.88', userAgent: 'UA', createdAt: new Date(0) }],
        };
      }),
      findMany: vi.fn(async () => Object.values(users).map((u) => ({ id: u.id }))),
    },
    account: {
      findUnique: vi.fn(async ({ where }: { where: { provider_providerAccountId?: { provider: string; providerAccountId: string } } }) =>
        accounts.find((a) => a.providerAccountId === where.provider_providerAccountId?.providerAccountId) ?? null),
      findMany: vi.fn(async ({ where }: { where: { userId?: string } }) => accounts.filter((a) => !where.userId || a.userId === where.userId)),
    },
    channel: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => channels[where.id] ?? null),
      findMany: vi.fn(async ({ where }: { where: { userId?: string } }) => Object.values(channels).filter((c) => !where.userId || c.userId === where.userId)),
    },
  };
  const record = (name: string) => vi.fn(async (...args: unknown[]) => {
    if (options.failStore) throw new RuDataUnavailableError(name);
    calls.push([`ru.${name}`, ...args]);
  });
  const store = {
    ping: record('ping'),
    markUser: record('markUser'),
    updateUser: record('updateUser'),
    upsertAccount: record('upsertAccount'),
    deleteAccounts: record('deleteAccounts'),
    upsertChannel: record('upsertChannel'),
    deleteChannels: record('deleteChannels'),
    logAccess: record('logAccess'),
    eraseUser: record('eraseUser'),
  } as unknown as RuStore;
  const deps: RuDeps = {
    main: main as unknown as RuDeps['main'],
    store,
    request: () => (options.russianRequest === undefined ? undefined : { ip: options.russianRequest ? '77.88.55.88' : '8.8.8.8', russian: options.russianRequest }),
  };
  const query = vi.fn(async (args: unknown) => {
    calls.push(['main.write', args]);
    return { ok: true };
  });
  const write = (model: string, operation: string, args: unknown) => handleRuWrite(deps, { model, operation, args, query });
  return { calls, write, query, store, main, marks };
}

describe('Russia first', () => {
  beforeEach(() => forgetRussianCache());

  it('leaves everyone else alone', async () => {
    const t = setup({ russianRequest: false });
    await t.write('User', 'create', { data: { email: 'w2@example.com' } });
    await t.write('Channel', 'upsert', { where: { id: 'ch_world' }, create: { id: 'ch_world', userId: 'u_world', title: 'X' }, update: { title: 'X' } });
    await t.write('AuditLog', 'create', { data: { userId: 'u_world', action: 'a', ipAddress: '8.8.8.8' } });
    await t.write('Account', 'deleteMany', { where: { userId: 'u_world' } });
    expect(t.calls.filter(([name]) => name.startsWith('ru.'))).toEqual([]);
    expect(t.query).toHaveBeenNthCalledWith(1, { data: { email: 'w2@example.com' } });
  });

  it('writes a new account from Russia to ru_data before the main database', async () => {
    const t = setup({ russianRequest: true });
    await t.write('User', 'create', { data: { email: 'r@example.com', name: 'Пётр' } });
    const names = t.calls.map(([name]) => name);
    expect(names).toEqual(['ru.markUser', 'main.mark', 'main.write']);
    const [, mark] = t.calls[0] as [string, { userId: string; reason: string; profile: object }];
    expect(mark.reason).toBe('ip_signup');
    expect(mark.userId).toMatch(/^c[a-z0-9]{24}$/);
    expect(mark.profile).toEqual({ email: 'r@example.com', name: 'Пётр' });
    expect((t.calls[2][1] as { data: { id: string } }).data.id).toBe(mark.userId);
  });

  it('stops the write when ru_data does not answer', async () => {
    const t = setup({ russianRequest: true, failStore: true });
    await expect(t.write('User', 'create', { data: { email: 'r@example.com' } })).rejects.toMatchObject({ code: 'ru_data_unavailable' });
    expect(t.query).not.toHaveBeenCalled();
    expect(t.marks.size).toBe(0);
  });

  it('removes the copy in Russia when the main write of a new account fails', async () => {
    const t = setup({ russianRequest: true });
    t.query.mockRejectedValueOnce(new Error('unique email'));
    await expect(t.write('User', 'create', { data: { email: 'r@example.com' } })).rejects.toThrow('unique email');
    const names = t.calls.map(([name]) => name);
    expect(names).toEqual(['ru.markUser', 'main.mark', 'ru.eraseUser', 'main.unmark']);
    expect(t.marks.size).toBe(0);
  });

  it('moves an existing account to ru_data when it signs in from Russia', async () => {
    const t = setup({ russianRequest: true });
    await t.write('User', 'upsert', { where: { email: 'new@example.com' }, create: { email: 'new@example.com' }, update: { emailVerified: new Date() } });
    const [, mark] = t.calls[0] as [string, { userId: string; reason: string; accounts: unknown[]; access: { sourceId: string }[] }];
    expect(t.calls.map(([name]) => name)).toEqual(['ru.markUser', 'main.mark', 'main.write']);
    expect(mark).toMatchObject({ userId: 'u_new', reason: 'ip_signin' });
    expect(mark.access[0].sourceId).toBe('a1');
  });

  it('mirrors profile, channel and account changes of a marked person first', async () => {
    const t = setup({ marked: ['u_ru'] });
    await t.write('User', 'update', { where: { id: 'u_ru' }, data: { name: { set: 'Иван И.' }, plan: 'PRO' } });
    await t.write('Channel', 'upsert', { where: { id: 'ch_ru' }, create: { id: 'ch_ru', userId: 'u_ru', title: 'A' }, update: { title: 'B', thumbnail: null } });
    await t.write('Channel', 'update', { where: { id: 'ch_ru' }, data: { subscribers: 10 } });
    await t.write('Account', 'create', { data: { userId: 'u_ru', provider: 'tiktok', providerAccountId: 'tt1', access_token: 'secret' } });
    expect(t.calls.map(([name]) => name)).toEqual([
      'ru.updateUser', 'main.write',
      'ru.upsertChannel', 'main.write',
      'main.write',
      'ru.upsertAccount', 'main.write',
    ]);
    expect(t.calls[0]).toEqual(['ru.updateUser', 'u_ru', { name: 'Иван И.' }]);
    expect(t.calls[2]).toEqual(['ru.upsertChannel', 'u_ru', 'ch_ru', { title: 'B', thumbnail: null }]);
    expect(t.calls[5]).toEqual(['ru.upsertAccount', 'u_ru', 'tiktok', 'tt1']);
  });

  it('deletes in Russia first', async () => {
    const t = setup({ marked: ['u_ru'] });
    await t.write('Channel', 'deleteMany', { where: { userId: 'u_ru' } });
    await t.write('Account', 'deleteMany', { where: { userId: 'u_ru' } });
    await t.write('User', 'delete', { where: { id: 'u_ru' } });
    expect(t.calls.map(([name]) => name)).toEqual(['ru.deleteChannels', 'main.write', 'ru.deleteAccounts', 'main.write', 'ru.eraseUser', 'main.write']);
    expect(t.calls[0]).toEqual(['ru.deleteChannels', ['ch_ru']]);
    expect(t.calls[4]).toEqual(['ru.eraseUser', 'u_ru', 'account_deleted']);
  });

  it('logs the IP of a marked person in Russia under the id of the audit row', async () => {
    const t = setup({ marked: ['u_ru'] });
    await t.write('AuditLog', 'create', { data: { userId: 'u_ru', action: 'autopost.sign_in', ipAddress: '77.88.55.88', userAgent: 'UA' } });
    const [, owner, entries] = t.calls[0] as [string, string, { sourceId: string; ip: string }[]];
    expect(owner).toBe('u_ru');
    expect(entries[0].ip).toBe('77.88.55.88');
    expect((t.calls[1][1] as { data: { id: string } }).data.id).toBe(entries[0].sourceId);
  });

  it('marks whoever connects VK', async () => {
    const t = setup();
    await t.write('Channel', 'create', { data: { id: 'vk:1', userId: 'u_world', platform: 'VK', title: 'Группа' } });
    expect(t.calls.map(([name]) => name)).toEqual(['ru.markUser', 'main.mark', 'ru.upsertChannel', 'main.write']);
    expect((t.calls[0][1] as { reason: string }).reason).toBe('vk');
  });

  it('marks whoever connects OK', async () => {
    const t = setup();
    await t.write('Channel', 'create', { data: { id: 'ok:1', userId: 'u_world', platform: 'OK', title: 'Иван' } });
    expect(t.calls.map(([name]) => name)).toEqual(['ru.markUser', 'main.mark', 'ru.upsertChannel', 'main.write']);
    expect((t.calls[0][1] as { reason: string }).reason).toBe('ok');
  });

  it('ignores reads', async () => {
    const t = setup({ marked: ['u_ru'] });
    await t.write('User', 'findMany', { where: {} });
    expect(t.calls.map(([name]) => name)).toEqual(['main.write']);
  });

  it('makes ids in the shape of Prisma cuid', () => {
    const ids = new Set(Array.from({ length: 200 }, newRecordId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^c[a-z0-9]{24}$/);
  });
});

describe('Texts and routes', () => {
  it('answers in the language of the request, without long dashes', () => {
    const req = (lang: string) => new Request('https://tubeforge.co/x', { headers: { 'accept-language': lang } });
    expect(ruUnavailableMessage(req('ru-RU,ru;q=0.9'))).toMatch(/через минуту/);
    expect(ruUnavailableMessage(req('pt-BR'))).toMatch(/minuto/);
    expect(ruUnavailableMessage(req('ja'))).toMatch(/minute/);
    for (const lang of ['en', 'ru', 'es', 'pt', 'de', 'fr', 'kk']) {
      expect(ruUnavailableMessage(req(lang))).not.toMatch(new RegExp(`[${DASHES}]`));
    }
  });

  it('sends the person back to the right login page', () => {
    expect(ruLoginErrorPath('https://tubeforge.co/autopost/studio?lang=ru')).toBe('/autopost/login?error=ru_data_unavailable');
    expect(ruLoginErrorPath('/dashboard')).toBe('/login?error=ru_data_unavailable');
    expect(ruLoginErrorPath(undefined)).toBe('/login?error=ru_data_unavailable');
  });

  it('has the login text in every language', () => {
    const files = ['src/locales/en.json', 'src/locales/ru.json', 'src/locales/es.json', 'src/locales/kk.json',
      'src/app/autopost/market-copy/de.json', 'src/app/autopost/market-copy/fr.json', 'src/app/autopost/market-copy/pt-br.json'];
    for (const file of files) {
      const text = JSON.parse(readFileSync(path.join(process.cwd(), file), 'utf8'))['auth.login.ruDataUnavailable'];
      expect(text, file).toBeTruthy();
      expect(text).not.toMatch(new RegExp(`[${DASHES}]`));
    }
  });

  it('keeps the marks when old audit rows are cleaned up', () => {
    const route = readFileSync(path.join(process.cwd(), 'src/app/api/cron/cleanup/route.ts'), 'utf8');
    expect(route).toContain("action: { not: 'ru_data.marked' }");
  });

  it('has no raw SQL writes around the extension', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) {
          if (name !== '__tests__') walk(full);
        } else if (/\.tsx?$/.test(name)) {
          // One statement is allowed word for word: it only takes YouTube names out of old audit rows. ru_data never
          // receives audit metadata, so there is nothing to write there first.
          const text = readFileSync(full, 'utf8')
            .replace(`UPDATE "AuditLog" SET metadata = metadata - 'channelTitle' - 'title' WHERE`, '');
          if (/(insert\s+into|update|delete\s+from)\s+"(User|Account|Channel|AuditLog)"/i.test(text)) offenders.push(full);
        }
      }
    };
    walk(path.join(process.cwd(), 'src'));
    expect(offenders).toEqual([]);
  });

  it('gives scheduled commands a client with the extension, never a bare one', () => {
    const dir = path.join(process.cwd(), 'scripts');
    const writers = readdirSync(dir).filter(name => /\.(ts|mjs|js)$/.test(name)).map(name => [name, readFileSync(path.join(dir, name), 'utf8')] as const)
      .filter(([, text]) => /PrismaClient|openMainDatabase/.test(text));
    const bare = writers.filter(([, text]) => /new PrismaClient/.test(text)).map(([name]) => name).sort();
    // These two only read.
    expect(bare).toEqual(['autopost-android-testers.mjs', 'autopost-media-usage.mjs']);
    for (const name of bare) {
      expect(readFileSync(path.join(dir, name), 'utf8')).not.toMatch(/\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(|\$executeRaw(?!`SET TRANSACTION READ ONLY`)/);
    }
    const names = writers.filter(([, text]) => text.includes('openMainDatabase()')).map(([name]) => name);
    expect(names).toEqual(expect.arrayContaining(['youtube-data-cleanup.ts', 'youtube-revocation-check.ts']));
  });
});
