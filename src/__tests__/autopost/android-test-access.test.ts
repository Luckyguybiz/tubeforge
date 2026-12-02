// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
const ctx = vi.hoisted(() => ({ auth: vi.fn(), account: vi.fn(), receipt: vi.fn(), saved: vi.fn(), gate: vi.fn() }));
vi.mock('@/server/auth', () => ({ auth: ctx.auth }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/autopost/eligibility-server', () => ({ AGE_COOKIE: 'age', isEligibleReceipt: ctx.receipt, accountIsEligible: ctx.saved, ageGateEnabled: ctx.gate }));
vi.mock('@/lib/autopost/android-test', () => ({ readAndroidTestRequest: ctx.account }));
vi.mock('@/app/autopost/access/OnlineAccess', () => ({ OnlineAccess: () => null }));
vi.mock('@/app/autopost/android-test/AndroidTestRequest', () => ({ AndroidTestRequest: () => null }));
import AndroidTestPage from '@/app/autopost/android-test/page';
import { AndroidTestRequest } from '@/app/autopost/android-test/AndroidTestRequest';
import { OnlineAccess } from '@/app/autopost/access/OnlineAccess';

const page = () => AndroidTestPage({ searchParams: Promise.resolve({ lang: 'fr' }) });
beforeEach(() => {
  vi.resetAllMocks();
  ctx.auth.mockResolvedValue({ user: { id: 'verified-author' } });
  ctx.account.mockResolvedValue({ email: 'a@example.invalid', tag: 'test', requested: false });
  ctx.gate.mockReturnValue(true);
});

it('opens the invitation for a new account without the age question when the gate is off', async () => {
  ctx.gate.mockReturnValue(false);
  expect((await page()).type).toBe(AndroidTestRequest);
  expect(ctx.receipt).not.toHaveBeenCalled();
  expect(ctx.saved).not.toHaveBeenCalled();
  expect(ctx.account).toHaveBeenCalledWith('verified-author');
});

it('honours a saved account declaration after its short browser receipt expires', async () => {
  ctx.saved.mockResolvedValue(true);
  expect((await page()).type).toBe(AndroidTestRequest);
  expect(ctx.account).toHaveBeenCalledWith('verified-author');
});
it('requires an age check for an account with neither declaration when the gate is on', async () => {
  expect((await page()).type).toBe(OnlineAccess);
  expect(ctx.account).not.toHaveBeenCalled();
});
it('uses a current receipt without an extra account lookup', async () => {
  ctx.receipt.mockReturnValue(true);
  expect((await page()).type).toBe(AndroidTestRequest);
  expect(ctx.saved).not.toHaveBeenCalled();
});

it.each(['en','ru','es','kk','de','fr','pt-br'])('loads new and returning tester actions for %s', async lang => {
  ctx.auth.mockResolvedValue(null);
  const view = await AndroidTestPage({ searchParams: Promise.resolve({ lang }) });
  expect(view.type).toBe(AndroidTestRequest);
  expect(view.props.initial.locale).toBe(lang);
  for (const key of ['signinHint','register','signIn','switchAccount','switchFailure']) {
    expect(view.props.initial.labels['autopost.androidTest.' + key]).toBeTruthy();
  }
});
