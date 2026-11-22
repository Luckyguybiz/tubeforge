import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import LoginScreen from '@/components/auth/LoginScreen';

const state = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(state.query) }));
vi.mock('next-auth/react', () => ({
  useSession: () => ({ status: 'unauthenticated' }),
  getProviders: async () => ({}),
  signIn: vi.fn(),
}));

afterEach(() => { cleanup(); localStorage.clear(); state.query = ''; });

it('uses the registration heading on the eligibility form opened from the invitation', () => {
  state.query = 'register=1&callbackUrl=' + encodeURIComponent('/autopost/android-test?lang=de');
  render(<LoginScreen autopost />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Konto erstellen');
});

it('offers email-code registration even if password sign-in was previously preferred', () => {
  localStorage.setItem('tf-login-mode', 'password');
  state.query = 'register=1&callbackUrl=' + encodeURIComponent('/autopost/android-test?lang=de');
  render(<LoginScreen autopost initialAgePassed />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Konto erstellen');
  expect(document.querySelector('input[type=password]')).toBeNull();
});

it('preserves password preference for returning users starting at sign-in', () => {
  localStorage.setItem('tf-login-mode', 'password');
  state.query = 'callbackUrl=' + encodeURIComponent('/autopost/android-test?lang=de');
  render(<LoginScreen autopost />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('anmelden');
  expect(document.querySelector('input[type=password]')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Konto erstellen' }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Konto erstellen');
});
