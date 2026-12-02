// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const findUser = vi.hoisted(() => vi.fn());
vi.mock('@/server/db', () => ({ db: { user: { findUnique: findUser } } }));
vi.mock('@/lib/email-code', () => ({ issueCode: async () => '012345', normalizeEmail: (s: string) => s.trim().toLowerCase(), CODE_TTL_MS: 900000 }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ success: true }) }));

import { POST as browserCode } from '@/app/api/auth/email/send/route';
import { POST as mobileCode } from '@/app/api/v1/mobile/auth/code/route';
import { AGE_COOKIE, onlineReceipt } from '@/lib/autopost/eligibility-server';
import { withDisplayName } from '@/lib/email';

type Envelope = { from: string; subject: string; html: string; text: string; };
let envelopes: Envelope[];
let accepted = true;
beforeEach(() => {
  envelopes = []; accepted = true;
  vi.stubEnv('RESEND_API_KEY', 're_test_mail_sink');
  vi.stubEnv('EMAIL_FROM', 'Original Site <login@example.invalid>');
  vi.stubEnv('AUTH_SECRET', 'mail-fixture-only');
  vi.stubEnv('AUTOPOST_REVIEW_EMAIL', '');
  vi.stubEnv('AUTOPOST_REVIEW_CODE', '');
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => {
    envelopes.push(JSON.parse(String(options.body)));
    return Response.json(accepted ? { id: 'local-receipt' } : { name: 'application_error', message: 'Fixture unavailable' }, {
      status: accepted ? 200 : 503,
    });
  });
  findUser.mockResolvedValue(null);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

function request(path: string, body: object, access?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (access) headers.set('cookie', AGE_COOKIE + '=' + access);
  return new NextRequest('https://example.invalid' + path, { method: 'POST', headers, body: JSON.stringify(body) });
}

describe('mail delivered to the provider', () => {
  it.each(['en', 'ru', 'es', 'fr', 'de', 'pt-br', 'kk'])('uses the selected product name and language in the browser (%s)', async locale => {
    const response = await browserCode(request('/api/auth/email/send', { email: 'creator@example.invalid', locale, journey: 'autopost' }, onlineReceipt()));
    expect(response.status).toBe(200);
    expect(envelopes).toHaveLength(1);
    const name = locale === 'ru' ? 'Автопостинг видео' : 'Auto Post Scheduler';
    expect(envelopes[0].from).toBe(name + ' <login@example.invalid>');
    expect(envelopes[0].subject).toContain(name);
    expect(envelopes[0].html).toContain('lang="' + locale + '"');
    expect(envelopes[0].text).toContain('012345');
  });
  it.each(['en', 'ru', 'es', 'fr', 'de', 'pt-BR'])('delivers the selected native language (%s)', async locale => {
    const response = await mobileCode(request('/api/v1/mobile/auth/code', { email: 'creator@example.invalid', locale, access: onlineReceipt() }));
    expect(response.status).toBe(200);
    expect(envelopes[0].html).toContain('lang="' + locale.toLowerCase() + '"');
    expect(envelopes[0].from).toContain(locale === 'ru' ? 'Автопостинг видео' : 'Auto Post Scheduler');
  });
  it('keeps the original sender and template for the main site', async () => {
    await browserCode(request('/api/auth/email/send', { email: 'creator@example.invalid', locale: 'en' }));
    expect(envelopes[0].from).toBe('Original Site <login@example.invalid>');
    expect(envelopes[0].subject).not.toContain('Auto Post Scheduler');
  });
  it('uses the existing verified address for named and bare senders', () => {
    expect(withDisplayName('sandbox@example.invalid', 'Auto Post Scheduler')).toBe('Auto Post Scheduler <sandbox@example.invalid>');
    expect(withDisplayName('"Team, Inc." <sender@example.invalid>', 'Автопостинг видео')).toBe('Автопостинг видео <sender@example.invalid>');
  });
  it('lets the web client retry when delivery cannot be confirmed after the age step', async () => {
    accepted = false;
    const res = await browserCode(request('/api/auth/email/send', { email: 'creator@example.invalid', locale: 'fr', journey: 'autopost' }, onlineReceipt()));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: 'email_unavailable' });
  });
  it('keeps the legacy browser acknowledgement neutral when delivery is skipped or rejected with the gate on', async () => {
    vi.stubEnv('AUTOPOST_AGE_GATE', 'true');
    const read = async () => {
      const res = await browserCode(request('/api/auth/email/send', { email: 'creator@example.invalid', locale: 'fr', journey: 'autopost' }));
      expect(res.status).toBe(200);
      return res.json();
    };
    const skipped = await read();
    expect(envelopes).toHaveLength(0);
    findUser.mockResolvedValue({ id: 'fixture' });
    accepted = false;
    expect(await read()).toEqual(skipped);
    expect(envelopes).toHaveLength(1);
  });
  it('sends the browser code to a new address without an age receipt when the gate is off', async () => {
    const res = await browserCode(request('/api/auth/email/send', { email: 'new@example.invalid', locale: 'en', journey: 'autopost' }));
    expect(res.status).toBe(200);
    expect(envelopes).toHaveLength(1);
    expect(envelopes[0].text).toContain('012345');
    expect(findUser).not.toHaveBeenCalled();
    accepted = false;
    const failed = await browserCode(request('/api/auth/email/send', { email: 'new@example.invalid', locale: 'en', journey: 'autopost' }));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ ok: false, error: 'email_unavailable' });
  });
  it('mails a new phone user only the code when the gate is off, and the age link when it is on', async () => {
    const plain = await mobileCode(request('/api/v1/mobile/auth/code', { email: 'new@example.invalid', locale: 'en' }));
    expect(plain.status).toBe(200);
    expect(envelopes[0].text).toContain('012345');
    for (const part of [envelopes[0].html, envelopes[0].text]) expect(part).not.toContain('ticket=');
    vi.stubEnv('AUTOPOST_AGE_GATE', 'true');
    await mobileCode(request('/api/v1/mobile/auth/code', { email: 'new@example.invalid', locale: 'en' }));
    expect(envelopes[1].text).toContain('/autopost/access?ticket=');
    expect(envelopes[1].html).toContain('ticket=');
  });
});
