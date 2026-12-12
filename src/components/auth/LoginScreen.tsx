'use client';

/**
 * Login pilot migration to Tailwind v4 + shadcn primitives.
 *
 * Logic preserved 1:1 from the inline-styled predecessor:
 *   - Two modes (email-code OTP / email + password), persisted in localStorage
 *   - Code mode: email step → 6-digit step with paste/auto-advance/auto-submit
 *   - Password mode: email + password single-step
 *   - All error/loading states; rate-limit, expired-code, invalid distinctions
 *   - Referral code captured from URL → localStorage
 *
 * What changed: ~470 lines of inline styles replaced by Tailwind utility
 * classes + Button/Input primitives. Pure visual / structural refactor.
 */

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { getProviders, signIn, useSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { OnlineAccess } from '@/app/autopost/access/OnlineAccess';
import { demoLinkText, isMarketLocale, marketDemoPath, productDocumentPath, productName, type MarketLocale } from '@/app/autopost/market-locales';
import { extraMarketCopy } from '@/app/autopost/market-copy/extra';
import { useLocaleStore } from '@/stores/useLocaleStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const RESEND_COOLDOWN_SECONDS = 60;
const CODE_LENGTH = 6;
const MODE_STORAGE_KEY = 'tf-login-mode';

const registerLabels = {
  en: 'Create an account', ru: 'Создать аккаунт', es: 'Crear una cuenta',
  de: 'Konto erstellen', fr: 'Créer un compte', 'pt-br': 'Criar uma conta', kk: 'Тіркелгі жасау',
};

/** The Auto Post sign-in line: continuing means accepting the product Terms and Privacy Policy, both linked. */
const autopostAgreement: Record<MarketLocale, { before: string; terms: string; between: string; privacy: string; after: string }> = {
  en: { before: 'By continuing, you agree to the ', terms: 'Terms', between: ' and the ', privacy: 'Privacy Policy', after: '.' },
  ru: { before: 'Продолжая, вы соглашаетесь с ', terms: 'Условиями использования', between: ' и ', privacy: 'Политикой конфиденциальности', after: '.' },
  es: { before: 'Al continuar, aceptas las ', terms: 'Condiciones', between: ' y la ', privacy: 'Política de privacidad', after: '.' },
  'pt-br': { before: 'Ao continuar, você concorda com os ', terms: 'Termos de Uso', between: ' e a ', privacy: 'Política de Privacidade', after: '.' },
  de: { before: 'Wenn du fortfährst, stimmst du den ', terms: 'Nutzungsbedingungen', between: ' und der ', privacy: 'Datenschutzerklärung', after: ' zu.' },
  fr: { before: 'En continuant, vous acceptez les ', terms: 'Conditions d’utilisation', between: ' et la ', privacy: 'Politique de confidentialité', after: '.' },
  kk: { before: 'Жалғастыра отырып, сіз ', terms: 'Пайдалану шарттарымен', between: ' және ', privacy: 'Құпиялық саясатымен', after: ' келісесіз.' },
};

type LoginStep = 'email' | 'code';
type LoginMode = 'code' | 'password';

function isValidEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function LoginContent({ autopost = false, initialAgePassed = false }: { autopost?: boolean; initialAgePassed?: boolean }) {
  const siteT = useLocaleStore((s) => s.t);
  const locale = useLocaleStore((s) => s.locale);
  const { status } = useSession();
  const searchParams = useSearchParams();
  const requestedCallback = searchParams.get('callbackUrl');
  const isProductCallback = ['/autopost/studio', '/autopost/android-test'].includes(requestedCallback?.split('?')[0] ?? '');
  const callbackUrl = autopost && !isProductCallback ? '/autopost/studio' : requestedCallback ?? '/dashboard';
  const isAutopost = autopost || isProductCallback;
  const invitationLocale = isAutopost ? new URLSearchParams(callbackUrl.split('?')[1] ?? '').get('lang') : null;
  const marketCopy = extraMarketCopy(invitationLocale);
  const t = useCallback((key: string) => marketCopy?.[key] ?? siteT(key), [marketCopy, siteT]);
  const mailLocale = invitationLocale && isMarketLocale(invitationLocale) ? invitationLocale : locale;
  const setLocale = useLocaleStore((state) => state.setLocale);
  useEffect(() => {
    if (invitationLocale === 'ru' || invitationLocale === 'en' || invitationLocale === 'kk' || invitationLocale === 'es') setLocale(invitationLocale);
  }, [invitationLocale, setLocale]);

  const [agePassed, setAgePassed] = useState(initialAgePassed);
  const [registering, setRegistering] = useState(searchParams.get('register') === '1');
  const [appleAvailable, setAppleAvailable] = useState(false);
  useEffect(() => {
    if (!isAutopost) return;
    let mounted = true;
    void getProviders().then(providers => { if (mounted) setAppleAvailable(Boolean(providers?.apple)); }).catch(() => {});
    return () => { mounted = false; };
  }, [isAutopost, agePassed]);

  const [mode, setMode] = useState<LoginMode>('code');
  const [step, setStep] = useState<LoginStep>('email');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  // Back from a sign-in whose data could not reach the database in Russia (src/lib/ru-data/gate.ts).
  const [ruDataNotice, setRuDataNotice] = useState(searchParams.get('error') === 'ru_data_unavailable');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeDigits, setCodeDigits] = useState<string[]>(() =>
    Array(CODE_LENGTH).fill(''),
  );
  const [resendIn, setResendIn] = useState(0);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [signingInPassword, setSigningInPassword] = useState(false);
  const codeRefs = useRef<Array<HTMLInputElement | null>>([]);
  const verifyingCode = useRef(false);

  // Restore mode preference
  useEffect(() => {
    if (isAutopost && registering) {
      setMode('code');
      return;
    }
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === 'password' || saved === 'code') setMode(saved);
    } catch {
      /* ignore */
    }
  }, [isAutopost, registering]);

  const switchMode = useCallback((next: LoginMode) => {
    setMode(next);
    setEmailError(null);
    setPasswordError(null);
    setCodeError(null);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  // Already-authenticated → redirect to dashboard
  useEffect(() => {
    if (status === 'authenticated') window.location.href = callbackUrl;
  }, [status, callbackUrl]);

  // Capture referral code from URL
  useEffect(() => {
    try {
      const refCode = searchParams.get('ref');
      if (refCode) localStorage.setItem('tf-ref', refCode);
    } catch {
      /* ignore */
    }
  }, [searchParams]);

  // Resend cooldown countdown
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => {
      setResendIn((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  // Auto-focus first code box
  useEffect(() => {
    if (step === 'code') {
      const id = setTimeout(() => codeRefs.current[0]?.focus(), 50);
      return () => clearTimeout(id);
    }
  }, [step]);

  const sendCode = useCallback(
    async (forResend = false) => {
      const trimmed = email.trim();
      if (!isValidEmail(trimmed)) {
        setEmailError(t('auth.login.email.invalid'));
        return;
      }
      setEmailError(null);
      setSending(true);
      try {
        const res = await fetch('/api/auth/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmed, locale: isAutopost ? mailLocale : locale === 'ru' ? 'ru' : 'en', journey: isAutopost ? 'autopost' : undefined }),
        });
        if (res.status === 429) {
          const data = await res.json().catch(() => ({}));
          const wait = data.retryAt
            ? Math.max(0, Math.ceil((data.retryAt - Date.now()) / 1000))
            : 60;
          setEmailError(t('auth.login.email.rateLimit'));
          setResendIn(wait);
          return;
        }
        if (!res.ok) {
          setEmailError(t('auth.login.email.serverError'));
          return;
        }
        if (!forResend) setStep('code');
        setCodeDigits(Array(CODE_LENGTH).fill(''));
        setCodeError(null);
        setResendIn(RESEND_COOLDOWN_SECONDS);
      } catch {
        setEmailError(t('auth.login.email.serverError'));
      } finally {
        setSending(false);
      }
    },
    [email, isAutopost, locale, mailLocale, t],
  );

  const submitCode = useCallback(async () => {
    if (verifyingCode.current) return;
    const code = codeDigits.join('');
    if (code.length !== CODE_LENGTH) {
      setCodeError(t('auth.login.code.incomplete'));
      return;
    }
    verifyingCode.current = true;
    setVerifying(true);
    setCodeError(null);
    try {
      const pre = await fetch('/api/auth/email/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code }),
      });
      if (!pre.ok) {
        const data = await pre.json().catch(() => ({}));
        if (pre.status === 429) {
          setCodeError(t('auth.login.code.tooMany'));
        } else if (data.error === 'expired_code') {
          setCodeError(t('auth.login.code.expired'));
        } else {
          setCodeError(t('auth.login.code.invalid'));
        }
        setVerifying(false);
        return;
      }
      const result = await signIn('email-code', {
        email: email.trim(),
        code,
        redirect: false,
      });
      if (result?.code === 'ru_data_unavailable' || result?.error === 'ru_data_unavailable') {
        setCodeError(t('auth.login.ruDataUnavailable'));
        setVerifying(false);
        return;
      }
      if (result?.error) {
        setCodeError(t('auth.login.code.invalid'));
        setVerifying(false);
        return;
      }
      window.location.href = callbackUrl;
    } catch {
      setCodeError(t('auth.login.code.serverError'));
      setVerifying(false);
    } finally {
      verifyingCode.current = false;
    }
  }, [codeDigits, email, callbackUrl, t]);

  const submitPassword = useCallback(async () => {
    const trimmedEmail = email.trim();
    if (!isValidEmail(trimmedEmail)) {
      setEmailError(t('auth.login.email.invalid'));
      return;
    }
    if (password.length < 8) {
      setPasswordError(t('auth.login.password.tooShort'));
      return;
    }
    setEmailError(null);
    setPasswordError(null);
    setSigningInPassword(true);
    try {
      const result = await signIn('email-password', {
        email: trimmedEmail,
        password,
        redirect: false,
      });
      if (result?.error === 'ru_data_unavailable') {
        setPasswordError(t('auth.login.ruDataUnavailable'));
        setSigningInPassword(false);
        return;
      }
      if (result?.error) {
        setPasswordError(t('auth.login.password.invalid'));
        setSigningInPassword(false);
        return;
      }
      window.location.href = callbackUrl;
    } catch {
      setPasswordError(t('auth.login.password.serverError'));
      setSigningInPassword(false);
    }
  }, [email, password, callbackUrl, t]);

  const handleDigitChange = (idx: number, value: string) => {
    const digits = value.replace(/\D/g, '');
    if (!digits.length) {
      const next = [...codeDigits];
      next[idx] = '';
      setCodeDigits(next);
      return;
    }
    if (digits.length === 1) {
      const next = [...codeDigits];
      next[idx] = digits;
      setCodeDigits(next);
      if (idx < CODE_LENGTH - 1) codeRefs.current[idx + 1]?.focus();
      return;
    }
    const next = [...codeDigits];
    for (let i = 0; i < digits.length && idx + i < CODE_LENGTH; i++) {
      next[idx + i] = digits[i];
    }
    setCodeDigits(next);
    const lastFilled = Math.min(idx + digits.length, CODE_LENGTH - 1);
    codeRefs.current[lastFilled]?.focus();
  };

  const handleDigitKeyDown = (
    idx: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === 'Backspace' && !codeDigits[idx] && idx > 0) {
      codeRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      codeRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < CODE_LENGTH - 1) {
      codeRefs.current[idx + 1]?.focus();
    } else if (e.key === 'Enter') {
      void submitCode();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (/^\d+$/.test(text.replace(/\s/g, ''))) {
      e.preventDefault();
      handleDigitChange(0, text);
    }
  };

  // Auto-submit on full code
  useEffect(() => {
    if (codeDigits.every((d) => d) && !verifying) {
      void submitCode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeDigits.join('')]);

  // Loading / already-authenticated splash
  if (status === 'loading' || status === 'authenticated') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" />
      </main>
    );
  }

  const productLocale = invitationLocale && isMarketLocale(invitationLocale) ? invitationLocale : locale;
  const registerLabel = registerLabels[isMarketLocale(productLocale) ? productLocale : 'en'];
  const emailHeading = isAutopost ? t('autopost.loginTitle') : t('auth.login.title');
  if (isAutopost && registering && !agePassed) {
    return <OnlineAccess locale={productLocale} heading={registerLabel} accepted={() => {
      setAgePassed(true);
      if (searchParams.get('provider') === 'apple') void signIn('apple', { redirectTo: callbackUrl });
    }} />;
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-5 py-10">
      {/* Logo */}
      <div className="mb-8 flex items-center gap-2.5">
        <Image src="/autopost/icon.png" width={36} height={36} alt="" className="rounded-lg" />
        <span className="text-xl font-bold tracking-tight text-foreground">
          {isAutopost ? productName(productLocale) : siteT('publishing.name')}
        </span>
      </div>

      {/* Card */}
      <section
        className="w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 shadow-xl sm:p-8"
        aria-labelledby="login-title"
      >
        {step === 'email' ? (
          <>
            <h1
              id="login-title"
              className="mb-1.5 text-center text-2xl font-semibold tracking-tight text-foreground"
            >
              {isAutopost && registering && mode === 'code' ? registerLabel : emailHeading}
            </h1>
            {appleAvailable && <button type="button" onClick={() => { void signIn('apple', { redirectTo: callbackUrl }); }}
              className="my-3 flex h-[50px] w-full items-center justify-center overflow-hidden rounded-[10px] bg-black focus-visible:outline-2 focus-visible:outline-offset-2">
              <Image src={'/autopost/apple-login/' + (['ru','en','fr','es','pt-br','de'].includes(invitationLocale || locale) ? invitationLocale || locale : 'en') + '.png'}
                width={300} height={50} unoptimized className="h-full max-w-full object-contain"
                alt={({
                  ru: 'Продолжить с Apple', en: 'Continue with Apple', es: 'Continuar con Apple',
                  de: 'Mit Apple fortfahren', fr: 'Continuer avec Apple', 'pt-br': 'Continuar com a Apple',
                  kk: 'Apple арқылы жалғастыру',
                } as Record<string,string>)[invitationLocale || locale] || 'Continue with Apple'} />
            </button>}
            {isAutopost && !registering && !agePassed && <button type="button" onClick={() => setRegistering(true)}
              className="mb-3 min-h-11 w-full rounded-lg text-sm font-semibold text-brand-500 underline underline-offset-4">
              {registerLabel}
            </button>}
            {/* The subtitle follows the selected tab. The static
                "no password needed" line used to stay on screen while the
                Password tab was open, which read as "this app has no
                password sign-in" to anyone landing here with credentials. */}
            <p className="mb-6 text-center text-sm text-muted-foreground">
              {mode === 'password'
                ? t('auth.login.subtitlePassword')
                : t('auth.login.subtitle')}
            </p>

            {/* Mode toggle */}
            <div
              role="tablist"
              className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-muted/40 p-1"
            >
              <ModeTabButton
                active={mode === 'code'}
                onClick={() => switchMode('code')}
                label={t('auth.login.tab.code')}
              />
              <ModeTabButton
                active={mode === 'password'}
                onClick={() => switchMode('password')}
                label={t('auth.login.tab.password')}
              />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (mode === 'code') void sendCode();
                else void submitPassword();
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  {t('auth.login.email.label')}
                </label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder={t('auth.login.email.placeholder')}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(null);
                    if (ruDataNotice) setRuDataNotice(false);
                  }}
                  disabled={sending || signingInPassword}
                  aria-invalid={!!emailError}
                />
                {(emailError || ruDataNotice) && <FieldError>{emailError ?? t('auth.login.ruDataUnavailable')}</FieldError>}
              </div>

              {mode === 'password' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    {t('auth.login.password.label')}
                  </label>
                  <Input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder={t('auth.login.password.placeholder')}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    disabled={signingInPassword}
                    aria-invalid={!!passwordError}
                  />
                  {passwordError && <FieldError>{passwordError}</FieldError>}
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                size="lg"
                loading={mode === 'code' ? sending : signingInPassword}
              >
                {mode === 'code'
                  ? t('auth.login.email.send')
                  : t('auth.login.password.signIn')}
              </Button>
            </form>
          </>
        ) : (
          <>
            <h1
              id="login-title"
              className="mb-1.5 text-center text-2xl font-semibold tracking-tight text-foreground"
            >
              {t('auth.login.code.title')}
            </h1>
            <p className="mb-6 text-center text-sm text-muted-foreground">
              {t(isAutopost ? 'autopost.codeFor' : 'auth.login.code.subtitle')}{' '}
              <strong className="text-foreground">{email}</strong>
            </p>

            {codeError && (
              <div
                role="alert"
                className="mb-5 flex items-center gap-2.5 rounded-xl border border-error/20 bg-error/10 px-4 py-3 text-sm text-error"
              >
                <ErrorIcon />
                <span>{codeError}</span>
              </div>
            )}

            <div className="flex justify-center gap-2">
              {codeDigits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    codeRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  pattern="\d*"
                  maxLength={CODE_LENGTH}
                  value={digit}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                  onPaste={handlePaste}
                  disabled={verifying}
                  aria-label={`${t('auth.login.code.digit')} ${idx + 1}`}
                  aria-invalid={!!codeError}
                  className={cn(
                    'h-14 w-11 rounded-lg border bg-input text-center font-mono text-xl font-semibold text-foreground',
                    'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    codeError ? 'border-error/40' : 'border-border',
                  )}
                />
              ))}
            </div>

            <Button
              onClick={() => void submitCode()}
              disabled={verifying || codeDigits.some((d) => !d)}
              loading={verifying}
              className="mt-5 w-full"
              size="lg"
            >
              {t('auth.login.code.verify')}
            </Button>

            <div className="mt-5 flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setCodeError(null);
                  setCodeDigits(Array(CODE_LENGTH).fill(''));
                }}
                className="font-medium text-brand-300 transition-colors hover:text-brand-200"
              >
                {t('auth.login.code.changeEmail')}
              </button>
              <button
                type="button"
                onClick={() => void sendCode(true)}
                disabled={resendIn > 0 || sending}
                className={cn(
                  'font-medium transition-colors',
                  resendIn > 0 || sending
                    ? 'cursor-not-allowed text-muted-foreground/60'
                    : 'text-brand-300 hover:text-brand-200',
                )}
              >
                {resendIn > 0
                  ? `${t('auth.login.code.resendIn')} ${resendIn}s`
                  : t('auth.login.code.resend')}
              </button>
            </div>
          </>
        )}
      </section>

      {isAutopost && step === 'email' && <a href={marketDemoPath(productLocale)} className="mt-3 inline-flex min-h-11 items-center rounded px-3 text-sm font-semibold text-brand-500 underline-offset-4 hover:underline focus-visible:outline-2">{demoLinkText[productLocale]}</a>}

      {isAutopost ? <AutopostAgreement locale={isMarketLocale(productLocale) ? productLocale : 'en'} /> : (
        <p className="mt-4 max-w-[360px] text-center text-xs leading-relaxed text-muted-foreground/70">
          {t('auth.login.consent')}
        </p>
      )}
    </main>
  );
}

/* Sub-components */

function ModeTabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      role="tab"
      type="button"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'h-9 rounded-md text-xs font-medium transition-colors',
        active
          ? 'bg-brand-500/15 text-brand-200'
          : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {label}
    </button>
  );
}

function AutopostAgreement({ locale }: { locale: MarketLocale }) {
  const a = autopostAgreement[locale];
  const link = 'rounded underline underline-offset-2 hover:text-foreground focus-visible:outline-2';
  return (
    <p data-testid="autopost-login-terms" className="mt-4 max-w-[360px] text-center text-xs leading-relaxed text-muted-foreground">
      {a.before}<a href={productDocumentPath(locale, 'terms')} className={link}>{a.terms}</a>{a.between}<a href={productDocumentPath(locale, 'privacy')} className={link}>{a.privacy}</a>{a.after}
    </p>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-error">{children}</p>;
}

function ErrorIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      className="shrink-0"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="8" fill="currentColor" fillOpacity="0.12" />
      <path
        d="M8 4.5v4M8 10.5v.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function LoginScreen({ autopost = false, initialAgePassed = false }: { autopost?: boolean; initialAgePassed?: boolean }) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-background">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" />
        </main>
      }
    >
      <LoginContent autopost={autopost} initialAgePassed={initialAgePassed} />
    </Suspense>
  );
}
