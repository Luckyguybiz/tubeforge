// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger, redactSecrets } from '@/lib/logger';

describe('secrets stay out of the log', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  it('replaces token values at any depth and keeps the rest', () => {
    const when = new Date('2026-12-10T00:00:00Z');
    const clean = redactSecrets({
      user: { id: 'u1' },
      account: { provider: 'google', access_token: 'ya29.a', refresh_token: '1//b', id_token: 'e.y.j', expires_at: 1796789401 },
      headers: [{ Authorization: 'Bearer c', Cookie: 'session=d' }],
      password: 'p', clientSecret: 's', code_verifier: 'v', token: 't',
      tokenCount: 3, when,
    });
    expect(JSON.stringify(clean)).not.toMatch(/ya29|1\/\/b|e\.y\.j|Bearer c|session=d|"p"|"s"|"v"|"t"/);
    expect(clean).toMatchObject({
      user: { id: 'u1' },
      account: { provider: 'google', access_token: '[redacted]', refresh_token: '[redacted]', expires_at: 1796789401 },
      headers: [{ Authorization: '[redacted]', Cookie: '[redacted]' }],
      tokenCount: 3, when,
    });
  });

  it('leaves empty values readable and survives cycles and deep nesting', () => {
    expect(redactSecrets({ refresh_token: null, access_token: '', token: undefined }))
      .toEqual({ refresh_token: null, access_token: '', token: undefined });
    const loop: Record<string, unknown> = { name: 'a' };
    loop.self = loop;
    expect(() => JSON.stringify(redactSecrets(loop))).not.toThrow();
    let deep: Record<string, unknown> = { refresh_token: '1//deep' };
    for (let level = 0; level < 12; level++) deep = { next: deep };
    expect(JSON.stringify(redactSecrets(deep))).not.toContain('1//deep');
  });

  it('masks fields of class instances too', () => {
    class Account { provider = 'google'; access_token = 'ya29.instance'; }
    const line = JSON.stringify(redactSecrets({ account: new Account() }));
    expect(line).not.toContain('ya29.instance');
    expect(line).toContain('google');
  });

  it('masks a token that a module passes to the logger', () => {
    vi.stubEnv('LOG_LEVEL', 'debug');
    const out = vi.spyOn(console, 'log').mockImplementation(() => {});
    createLogger('test').debug('linked', { account: { refresh_token: '1//secret-value', scope: 'openid' } });
    const line = String(out.mock.calls[0]?.[0]);
    expect(line).not.toContain('secret-value');
    expect(line).toContain('[redacted]');
    expect(line).toContain('openid');
  });

  it('gives the auth library no way to write its metadata', () => {
    // Auth.js passes tokens, PKCE verifiers and the profile to logger.debug. The step name is enough.
    const source = readFileSync('src/server/auth.ts', 'utf8');
    expect(source).toMatch(/debug\(message: string\) \{/);
    expect(source).not.toMatch(/authLog\.debug\([^)]*,/);
    expect(source).toContain('debug: false');
  });
});
