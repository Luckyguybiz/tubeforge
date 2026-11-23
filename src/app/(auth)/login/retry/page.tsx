'use client';

import { useState } from 'react';
import { signIn, useSession } from 'next-auth/react';
import { useLocaleStore } from '@/stores/useLocaleStore';

export default function RetryGoogleSignIn() {
  const t = useLocaleStore(state => state.t);
  const { status } = useSession();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function restart() {
    setPending(true);
    setFailed(false);
    try {
      await signIn('google', { redirectTo: status === 'authenticated' ? '/settings#channels' : '/dashboard' });
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <section className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-6" aria-labelledby="retry-title">
        <h1 id="retry-title" className="text-2xl font-semibold">{t('auth.googleRetry.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('auth.googleRetry.description')}</p>
        <button type="button" onClick={restart} disabled={pending || status === 'loading'}
          className="min-h-11 w-full rounded-xl bg-brand-600 px-4 py-2 font-semibold text-white disabled:opacity-50">
          {t('auth.googleRetry.action')}
        </button>
        {failed && <p role="alert" className="text-sm">{t('auth.googleRetry.failed')}</p>}
      </section>
    </main>
  );
}
