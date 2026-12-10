// @vitest-environment node
/** AUTOPOST_AGE_GATE: off by default (no age question), "true" brings back the earlier age step. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ctx = vi.hoisted(() => ({ auth: vi.fn(), cookie: vi.fn(), marker: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: ctx.auth }));
vi.mock('@/server/db', () => ({ db: { verificationToken: { findUnique: ctx.marker } } }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: ctx.cookie }) }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/app/autopost/studio/Studio', () => ({ Studio: () => null }));
vi.mock('@/app/autopost/access/OnlineAccess', () => ({ OnlineAccess: () => null }));
vi.mock('@/components/auth/LoginScreen', () => ({ default: () => null }));

import StudioPage from '@/app/autopost/studio/page';
import LoginPage from '@/app/autopost/login/page';
import { Studio } from '@/app/autopost/studio/Studio';
import { OnlineAccess } from '@/app/autopost/access/OnlineAccess';
import { ageGateEnabled } from '@/lib/autopost/eligibility-server';
import { autopostPrivacy } from '@/app/(legal)/autopost-copy';

const studio = () => StudioPage({ searchParams: Promise.resolve({}) });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AUTH_SECRET', 'age-gate-fixture');
  ctx.auth.mockResolvedValue({ user: { id: 'new-account' } });
  ctx.marker.mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

describe('age gate flag', () => {
  it('is off unless set to "true"', () => {
    expect(ageGateEnabled()).toBe(false);
    for (const value of ['', 'false', '1', 'TRUE']) { vi.stubEnv('AUTOPOST_AGE_GATE', value); expect(ageGateEnabled()).toBe(false); }
    vi.stubEnv('AUTOPOST_AGE_GATE', 'true');
    expect(ageGateEnabled()).toBe(true);
  });

  it('opens the web studio for a new account without the age question when off', async () => {
    expect((await studio()).type).toBe(Studio);
    expect(ctx.marker).not.toHaveBeenCalled();
  });

  it('shows the age question in the web studio to an undeclared account when on', async () => {
    vi.stubEnv('AUTOPOST_AGE_GATE', 'true');
    expect((await studio()).type).toBe(OnlineAccess);
    ctx.marker.mockResolvedValue({ expires: new Date(Date.now() + 60_000) });
    expect((await studio()).type).toBe(Studio);
  });

  it('lets the web login go straight to email and Apple when off, and asks first when on', async () => {
    expect((await LoginPage()).props.initialAgePassed).toBe(true);
    vi.stubEnv('AUTOPOST_AGE_GATE', 'true');
    expect((await LoginPage()).props.initialAgePassed).toBe(false);
  });
});

describe('age wording in the privacy policy', () => {
  const dir = join(process.cwd(), 'src/app/autopost/legal-copy');
  const pages = ['en', 'ru', 'de', 'fr', 'es', 'pt-br'].map(lang => JSON.parse(readFileSync(join(dir, lang + '.json'), 'utf8')).privacy);
  const texts = [...pages.map(page => JSON.stringify(page)), JSON.stringify(autopostPrivacy)];

  it('no longer says that a declared age or region is checked', () => {
    for (const text of texts) {
      expect(text).not.toMatch(/age band|возрастную группу|Altersgruppe|tranche d’âge|franja de edad|faixa etária|eligible account|разрешённый аккаунт/i);
      expect(text).toMatch(/13/);
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });
  it('carries the new revision date', () => {
    expect(pages.map(page => page.revision)).toEqual([
      'Revised 10 December 2026', 'Редакция от 10 декабря 2026 года', 'Stand: 10. Dezember 2026',
      'Mise à jour le 10 décembre 2026', 'Revisión del 10 de diciembre de 2026', 'Revisão de 10 de dezembro de 2026',
    ]);
    expect([autopostPrivacy.en.revision, autopostPrivacy.ru.revision]).toEqual(['Revised 10 December 2026', 'Редакция от 10 декабря 2026']);
  });
});
