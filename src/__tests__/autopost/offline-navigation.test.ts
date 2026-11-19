// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const worker = readFileSync('public/autopost-worker.js', 'utf8');
const origin = 'https://tubeforge.co';
type Navigation = { request: { url: string; mode: string; method: string }; respondWith(value: Promise<Response>): void };

function navigate(path: string, languages: string[], method = 'GET', mode = 'navigate') {
  let handle!: (event: Navigation) => void;
  let pending: Promise<Response> | undefined;
  const fetch = vi.fn().mockRejectedValue(new TypeError('Offline'));
  const self = {
    location: { origin },
    navigator: { languages, language: languages[0] },
    addEventListener(type: string, callback: typeof handle) {
      if (type === 'fetch') handle = callback;
    },
  };
  runInNewContext(worker, { self, fetch, URL, Response });
  handle({ request: { url: new URL(path, origin).href, mode, method }, respondWith(value) { pending = value; } });
  return pending;
}

describe('offline navigation', () => {
  it.each([
    ['/autopost/fr', ['en'], 'fr', 'connexion'],
    ['/autopost/de/privacy', ['en'], 'de', 'Verbindung'],
    ['/autopost/pt-br', ['de'], 'pt-BR', 'conexão'],
    ['/autopost/studio?lang=es', ['ru'], 'es', 'conexión'],
    ['/autopost/open', ['it-IT', 'fr-CA'], 'fr', 'connexion'],
    ['/autopost/open', ['pt-PT'], 'pt-BR', 'conexão'],
    ['/autopost/open', ['kk-KZ'], 'kk', 'Интернет'],
    ['/autopost/open', ['ru'], 'ru', 'подключения'],
    ['/autopost/open?lang=constructor', ['ja'], 'en', 'offline'],
  ] as const)('returns a localized retry for %s with %s', async (path, languages, locale, word) => {
    const reply = await navigate(path, [...languages]);
    expect(reply?.status).toBe(503);
    expect(reply?.headers.get('cache-control')).toBe('no-store');
    const html = await reply!.text();
    expect(html).toContain('lang="' + locale + '"');
    expect(html.toLowerCase()).toContain(word.toLowerCase());
    expect(html).toContain('href=""');
  });

  it('leaves API calls, subresources, writes and other origins to the browser', () => {
    expect(navigate('/api/v1/autopost-web/uploads', [])).toBeUndefined();
    expect(navigate('/autopost/icon.png', [], 'GET', 'no-cors')).toBeUndefined();
    expect(navigate('/autopost/open', [], 'POST')).toBeUndefined();
    expect(navigate('https://example.com/autopost', [])).toBeUndefined();
  });
});
