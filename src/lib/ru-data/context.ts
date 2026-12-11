/**
 * Where the current request comes from. Sign-in routes run inside withRuRequest, so the database layer knows whether
 * a new account is being created from a Russian address without passing the request through every call.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { isRussianIp } from './geo';
import { ruDataEnabled } from './store';

export type RuRequest = { ip: string | null; russian: boolean };

const storage = new AsyncLocalStorage<RuRequest>();

/**
 * Caddy overwrites X-Forwarded-For with the address of the connection (header_up X-Forwarded-For {remote_host}), so its
 * first value is the client. X-Real-IP is not set by Caddy for tubeforge.co and can come from the client itself.
 */
export function requestIp(req: Request): string | null {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || req.headers.get('x-real-ip')?.trim() || null;
}

export function ruRequestOf(req: Request): RuRequest {
  const ip = requestIp(req);
  return { ip, russian: isRussianIp(ip) };
}

export function withRuRequest<T>(req: Request, work: () => Promise<T>): Promise<T> {
  if (!ruDataEnabled()) return work();
  // Prisma queries are lazy: awaiting inside run() makes them execute while the origin is still known.
  return storage.run(ruRequestOf(req), async () => await work());
}

export function currentRuRequest(): RuRequest | undefined {
  return storage.getStore();
}
