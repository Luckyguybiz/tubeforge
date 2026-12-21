// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { SALES_OPEN } from '@/lib/sales-availability';
import { billingRouter } from '@/server/routers/billing';
vi.mock('@/server/trpc', async () => {
  const { initTRPC } = await import('@trpc/server');
  const trpc = initTRPC.create();
  return { router: trpc.router, protectedProcedure: trpc.procedure };
});
vi.mock('@/lib/cache', () => ({ cache: {} }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/lib/constants', () => ({ RATE_LIMIT_ERROR: '' }));

it('blocks real dashboard purchase and reactivation before touching any provider', async () => {
  expect(SALES_OPEN).toBe(false);
  const caller = billingRouter.createCaller({} as Parameters<typeof billingRouter.createCaller>[0]);
  await expect(caller.createCheckout({ plan: 'PRO' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(caller.reactivateSubscription()).rejects.toMatchObject({ code: 'FORBIDDEN' });
});
