import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as api from '@/app/autopost/studio/studio-api';
import { PlansPanel } from '@/app/autopost/studio/PlansPanel';
import { studioLanguages } from '@/app/autopost/market-locales';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const limits = {
  FREE: { channels: 3, queue: 10, batch: 5, statsDays: 7, members: 1, xUnitsPerMonth: 0 },
  SOLO: { channels: 10, queue: 300, batch: 100, statsDays: 90, members: 1, xUnitsPerMonth: 30 },
  STUDIO: { channels: 30, queue: null, batch: 500, statsDays: 730, members: 3, xUnitsPerMonth: 100 },
};
const prices = (plan: string, month: number, year: number) => ({
  month: { cents: month, productId: `autopost.${plan}.month` }, year: { cents: year, productId: `autopost.${plan}.year` },
});
function billing(over: Partial<api.StudioBilling> = {}): api.StudioBilling {
  return {
    plan: 'FREE', limits: limits.FREE, usage: { channels: 5, queue: 4 }, x: { used: 0, allowed: 0, month: '2026-12' }, enforced: false, subscription: null,
    trialDays: 7, trialAvailable: true, currency: 'USD', webCheckout: true,
    plans: [
      { plan: 'FREE', limits: limits.FREE, prices: null },
      { plan: 'SOLO', limits: limits.SOLO, prices: prices('solo', 1299, 9999) },
      { plan: 'STUDIO', limits: limits.STUDIO, prices: prices('studio', 2999, 23999) },
    ],
    ...over,
  } as api.StudioBilling;
}
const storeSubscription = { source: 'APP_STORE', status: 'active', interval: 'year', willRenew: true, periodEnd: '2027-06-01T00:00:00.000Z', trialEnd: null };

it('shows server prices, the yearly saving and the free week, and asks for the chosen plan', async () => {
  const send = vi.spyOn(api, 'studioRequest').mockImplementation(async (path = '') => {
    if (path === '/billing') return billing() as never;
    throw new api.StudioError('rate_limited', 'Too many attempts');
  });
  render(<PlansPanel lang="en" />);
  expect(await screen.findByText('$99.99')).toBeVisible();
  expect(screen.getByText('$239.99')).toBeVisible();
  expect(screen.getByText('Save 36%')).toBeVisible();
  expect(screen.getAllByText('7 days free')).toHaveLength(2);
  expect(screen.getByText('Then $99.99 per year. Cancel any time.')).toBeVisible();
  // X is paid per post: none on Free, a monthly number of posts on the paid plans.
  const xRows = screen.getAllByText('X posts per month').map(label => label.nextElementSibling?.textContent);
  expect(xRows).toEqual(['Not included', '30', '100']);
  expect(screen.getByText('On X, a post with a link counts as 5 posts.')).toBeVisible();
  // Usage above the Free limit is shown calmly while limits are off.
  expect(screen.getByRole('progressbar', { name: 'Channels' })).toHaveAttribute('aria-valuetext', '5 of 3');
  expect(screen.getByText(/Limits are not switched on yet/)).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
  expect(screen.getByText('$12.99')).toBeVisible();
  expect(screen.queryByText('7 days free')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Choose Studio' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Try again in a few minutes.');
  const call = send.mock.calls.find(([path]) => path === '/billing/checkout')!;
  expect(call[1]?.method).toBe('POST');
  expect(JSON.parse(String(call[1]?.body))).toEqual({ plan: 'studio', period: 'month' });
});

it('leaves an App Store subscription to the App Store', async () => {
  vi.spyOn(api, 'studioRequest').mockResolvedValue(billing({ plan: 'STUDIO', limits: limits.STUDIO, subscription: storeSubscription, trialAvailable: false } as never));
  render(<PlansPanel lang="en" />);
  expect(await screen.findByText(/managed in the App Store/)).toBeVisible();
  expect(screen.getByText('Your plan')).toBeVisible();
  expect(screen.getByText('4 · No limit')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Manage subscription' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Choose|Try/ })).toBeNull();
});

it('offers the Stripe portal to a website subscriber and confirms the return', async () => {
  const send = vi.spyOn(api, 'studioRequest').mockImplementation(async (path = '') => {
    if (path === '/billing') return billing({ plan: 'SOLO', limits: limits.SOLO, trialAvailable: false,
      subscription: { ...storeSubscription, source: 'STRIPE', status: 'trialing', trialEnd: '2026-12-08T12:00:00.000Z' } } as never) as never;
    throw new api.StudioError('unavailable', 'down');
  });
  render(<PlansPanel lang="en" status="success" />);
  expect(await screen.findByText('All set. The Solo plan is active.')).toBeVisible();
  expect(screen.getByText(/Free trial until December 8, 2026/)).toBeVisible();
  const manage = screen.getAllByRole('button', { name: 'Manage subscription' });
  expect(manage).toHaveLength(2);
  fireEvent.click(manage[0]);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not open the payment page.');
  expect(send.mock.calls.some(([path, init]) => path === '/billing/portal' && init?.method === 'POST')).toBe(true);
});

it('keeps every studio language free of long dashes and tells a cancelled payment apart', async () => {
  for (const lang of studioLanguages) {
    vi.spyOn(api, 'studioRequest').mockResolvedValue(billing({ webCheckout: false }) as never);
    const view = render(<PlansPanel lang={lang} status="cancelled" />);
    expect(await screen.findAllByRole('progressbar')).toHaveLength(2);
    expect(view.container.textContent).not.toMatch(new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']'));
    expect(screen.getByRole('status')).toBeVisible();
    expect(screen.queryByRole('button', { name: /7/ })).toBeNull();
    cleanup();
    vi.restoreAllMocks();
  }
});
