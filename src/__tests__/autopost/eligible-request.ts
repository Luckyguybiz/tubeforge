import { vi } from 'vitest';
import { AGE_COOKIE, onlineReceipt } from '@/lib/autopost/eligibility-server';

export function eligibleRequest(input: string | URL | Request, init?: RequestInit): Request {
  if (!process.env.AUTH_SECRET) vi.stubEnv('AUTH_SECRET','test-only-eligibility-signing-secret');
  const request = new Request(input,init);
  request.headers.append('cookie', AGE_COOKIE + '=' + onlineReceipt());
  return request;
}
