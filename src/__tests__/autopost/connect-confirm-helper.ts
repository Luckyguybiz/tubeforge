/** Test helpers for connections parked by connect-binding.ts: the confirmation page and the bound app. */
import { createHash } from 'node:crypto';
import { expect } from 'vitest';

/** The code verifier a bound app keeps, and the challenge it sends to /start. */
export const APP_VERIFIER = 'app-verifier-'.padEnd(64, 'v');
export const APP_CHALLENGE = createHash('sha256').update(APP_VERIFIER).digest('base64url');

/** The bound app claims the connection from its redirect; the answer has the redirect's params (status, channelId, reason). */
export async function finishInApp(redirect: Response, verifier = APP_VERIFIER): Promise<Record<string, string>> {
  const { finishConnectionRoute } = await import('@/lib/autopost/connect-resume');
  const back = new URL(redirect.headers.get('location')!);
  expect(back.searchParams.get('status')).toBe('confirm');
  const res = await finishConnectionRoute(new Request('https://tubeforge.co/api/v1/auth/connect/finish', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ connection: back.searchParams.get('connection'), codeVerifier: verifier }),
  }));
  expect(res.status).toBe(200);
  return res.json();
}

export async function tapOnConfirmPage(page: Response, decision: 'connect' | 'cancel' = 'connect') {
  const { confirmConnectionRoute } = await import('@/lib/autopost/connect-resume');
  expect(page.status).toBe(200);
  expect(page.headers.get('content-type')).toContain('text/html');
  const html = await page.text();
  const href = html.match(/href="([^"]*decision=connect)"/)?.[1].replaceAll('&amp;', '&');
  expect(href).toBeTruthy();
  const cookie = page.headers.get('set-cookie')!.split(';')[0];
  const url = new URL(href!, 'https://tubeforge.co');
  url.searchParams.set('decision', decision);
  return confirmConnectionRoute(new Request(url, { headers: { cookie, 'sec-fetch-site': 'same-origin' } }));
}
