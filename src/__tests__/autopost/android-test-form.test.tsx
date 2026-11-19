import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AndroidTestRequest } from '@/app/autopost/android-test/AndroidTestRequest';

const account = { email: 'test@example.com', tag: 'a'.repeat(64), requested: false };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Android invitation form', () => {
  it('sends guests to sign-in and keeps the invitation page as their destination', () => {
    render(<AndroidTestRequest account={null} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign in to request an invitation' })).toHaveAttribute('href', '/autopost/login?callbackUrl=%2Fautopost%2Fandroid-test');
  });
  it('preserves the decision after an error and supports withdrawing a saved request', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ error: { code: 'temporary' } }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ requested: true })).mockResolvedValueOnce(Response.json({ requested: false }));
    vi.stubGlobal('fetch', fetch);
    render(<AndroidTestRequest account={account} />);
    expect(screen.getByText(account.email)).toBeVisible();
    const submit = screen.getByRole('button', { name: 'Request invitation' });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('checkbox')).toBeChecked(); fireEvent.click(submit);
    expect(await screen.findByRole('heading', { name: 'Request received' })).toBeVisible();
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ action: 'request', tag: account.tag, locale: 'en', consent: true });
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw request' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Request withdrawn'));
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ action: 'withdraw', tag: account.tag, locale: 'en' });
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });
});
