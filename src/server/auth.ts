/**
 * AUTH_URL must be set to the production domain so Auth.js builds correct
 * redirect URIs for OAuth providers. trustHost alone doesn't work behind
 * reverse proxies that don't forward x-forwarded-host properly.
 */
import { createLogger } from '@/lib/logger';
import { sendEmail } from '@/lib/email';

/** Shown by the login page in the person's language (auth.login.ruDataUnavailable). */
class RuDataSignIn extends CredentialsSignin {
  code = RU_DATA_ERROR;
}

const authLog = createLogger('auth');
authLog.info('Auth URL:', { AUTH_URL: process.env.AUTH_URL ?? 'not set' });

import NextAuth, { CredentialsSignin } from 'next-auth';
import { RU_DATA_ERROR, russiaPreflight, russiaSignIn } from '@/lib/ru-data/gate';
import { isRuDataUnavailable } from '@/lib/ru-data/store';
import Google from 'next-auth/providers/google';
import Apple from 'next-auth/providers/apple';
import { APPLE_ENROLLMENT_COOKIE, ageGateEnabled, browserReceipt, isEligibleReceipt, rememberAccountEligibility } from '@/lib/autopost/eligibility-server';
import { webAppleCredentials } from '@/lib/autopost/apple-identity';
import Credentials from 'next-auth/providers/credentials';
import { PrismaAdapter } from '@auth/prisma-adapter';
import type { Plan, Role } from '@prisma/client';
import { db } from '@/server/db';
import { env } from '@/lib/env';
import { consumeCode, normalizeEmail } from '@/lib/email-code';
import { checkReviewCode, isReviewEmail } from '@/lib/autopost/review';
import { rateLimit } from '@/lib/rate-limit';
import { verifyPassword } from '@/lib/password';

// Capture last auth error for diagnostics
let _lastAuthError: unknown = null;
export function getLastAuthError() { return _lastAuthError; }

export const { handlers, signIn, signOut, auth } = NextAuth(req => {
  const apple = webAppleCredentials();
  const appleWebRequest = req && new URL(req.url).pathname.endsWith('/apple') && new URL(req.url).protocol === 'https:';
  return {
  ...(appleWebRequest ? { cookies: { callbackUrl: {
    name: '__Secure-authjs.callback-url', options: { httpOnly: true, sameSite: 'none', path: '/', secure: true },
  } } } : {}),
  debug: false,
  trustHost: true,
  secret: env.AUTH_SECRET,
  adapter: PrismaAdapter(db),
  session: { strategy: 'jwt' },
  providers: [
    ...(apple ? [Apple(apple)] : []),
    Google({
      clientId: env.AUTH_GOOGLE_ID,
      clientSecret: env.AUTH_GOOGLE_SECRET,
      authorization: {
        params: {
          scope: [
            'openid',
            'email',
            'profile',
            'https://www.googleapis.com/auth/youtube.readonly',
            'https://www.googleapis.com/auth/yt-analytics.readonly',
            'https://www.googleapis.com/auth/youtube.upload',
          ].join(' '),
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    }),
    // Email + 6-digit code (OTP). Codes are issued by /api/auth/email/send
    // and stored hashed in the VerificationToken table. consumeCode() runs a
    // constant-time comparison and atomically deletes the token on success.
    Credentials({
      id: 'email-code',
      name: 'Email Code',
      credentials: {
        email: { label: 'Email', type: 'email' },
        code: { label: 'Code', type: 'text' },
      },
      async authorize(credentials) {
        const rawEmail = credentials?.email;
        const rawCode = credentials?.code;
        if (typeof rawEmail !== 'string' || typeof rawCode !== 'string') {
          return null;
        }
        const email = normalizeEmail(rawEmail);
        // A sign-in from a Russian address needs ru_data before the one-time code is spent.
        if (!(await russiaPreflight())) throw new RuDataSignIn();
        let result: { ok: true } | { ok: false; reason: string };
        if (isReviewEmail(email)) {
          const limit = await rateLimit({ identifier: `auth:email:verify:email:${email}`, limit: 5, window: 15 * 60 });
          result = limit.success && checkReviewCode(email, rawCode) ? { ok: true } : { ok: false, reason: limit.success ? 'invalid' : 'rate_limited' };
        } else {
          result = await consumeCode(email, rawCode);
        }
        if (!result.ok) {
          authLog.warn('email-code authorize rejected', { email, reason: result.reason });
          return null;
        }
        // Find or create the user. New users have emailVerified set immediately
        // since the OTP delivery proves they control the inbox.
        try {
          return await db.user.upsert({
            where: { email },
            update: { emailVerified: new Date() },
            create: { email, emailVerified: new Date() },
            select: { id: true, email: true, name: true, image: true },
          });
        } catch (error) {
          if (isRuDataUnavailable(error)) throw new RuDataSignIn();
          throw error;
        }
      },
    }),
    // Email + password. Optional alternative to OTP for return users
    // who set a password via /api/auth/set-password. Constant-time
    // verify in lib/password.ts; returns null on any failure (no leaked
    // distinction between "no account" and "wrong password").
    Credentials({
      id: 'email-password',
      name: 'Email Password',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const rawEmail = credentials?.email;
        const rawPassword = credentials?.password;
        if (typeof rawEmail !== 'string' || typeof rawPassword !== 'string') {
          return null;
        }
        const email = normalizeEmail(rawEmail);
        const user = await db.user.findUnique({
          where: { email },
          select: { id: true, email: true, name: true, image: true, passwordHash: true },
        });
        // Always run verifyPassword even if the user is missing or has
        // no password set — keeps timing uniform between cases.
        const valid = await verifyPassword(rawPassword, user?.passwordHash ?? null);
        if (!user || !valid) {
          authLog.warn('email-password authorize rejected', { email });
          return null;
        }
        return { id: user.id, email: user.email, name: user.name, image: user.image };
      },
    }),
    // DEV-ONLY: email-based login without OAuth (disabled in production)
    ...(process.env.NODE_ENV !== 'production' ? [
      Credentials({
        id: 'dev-login',
        name: 'Dev Login',
        credentials: {
          email: { label: 'Email', type: 'email' },
        },
        async authorize(credentials) {
          const email = credentials?.email as string;
          if (!email) return null;
          const user = await db.user.findUnique({ where: { email } });
          if (!user) return null;
          return { id: user.id, email: user.email, name: user.name, image: user.image };
        },
      }),
    ] : []),
  ],
  logger: {
    error(error: Error) {
      // AuthError stores cause as { err: Error, ...rest }
      const cause = (error as any)?.cause;
      const innerErr = cause?.err;
      _lastAuthError = {
        name: error?.name,
        message: error?.message,
        causeMessage: innerErr?.message ?? cause?.message,
        causeName: innerErr?.name ?? innerErr?.constructor?.name,
        causeStack: innerErr?.stack?.split('\n').slice(0, 4),
        causeDetails: cause ? JSON.stringify(cause, Object.getOwnPropertyNames(cause)).substring(0, 500) : undefined,
        stack: error?.stack?.split('\n').slice(0, 6),
        time: new Date().toISOString(),
      };
      authLog.error('Auth error', { name: error?.name, message: error?.message });
      if (innerErr) authLog.error('Auth error cause', { message: innerErr?.message, name: innerErr?.name });
    },
    warn(code: string) {
      authLog.warn('Auth warning', { code });
    },
    debug(message: string) {
      // Auth.js hands over tokens, PKCE verifiers, codes and the profile as metadata.
      // Only the name of the step goes to the log.
      authLog.debug(message);
    },
  },
  callbacks: {
    async signIn({ user, account }) {
      // An existing account signing in from a Russian address gets the mark (docs/RU-DATA.md in autopost-app).
      const callbackCookie = req?.cookies.get('__Secure-authjs.callback-url')?.value ?? req?.cookies.get('authjs.callback-url')?.value;
      const russia = await russiaSignIn(user?.id, req, callbackCookie);
      if (russia !== true) return russia;
      if (account?.provider !== 'apple') return true;
      // Without the age gate a new Apple identity gets an account right away.
      if (!ageGateEnabled()) return true;
      const existing = await db.account.findUnique({
        where: { provider_providerAccountId: { provider:'apple', providerAccountId:account.providerAccountId } },
        select: { id:true },
      });
      if (existing || isEligibleReceipt(req?.cookies.get(APPLE_ENROLLMENT_COOKIE)?.value)) return true;
      const destination = req?.cookies.get('__Secure-authjs.callback-url')?.value;
      const fallback = '/autopost/login?register=1&provider=apple';
      if (!destination) return fallback;
      try {
        const page = new URL(destination, 'https://tubeforge.co');
        if (page.origin === 'https://tubeforge.co' && ['/autopost/studio','/autopost/android-test'].includes(page.pathname)) {
          return fallback+'&callbackUrl='+encodeURIComponent(page.pathname+page.search);
        }
      } catch { /* A missing destination falls back to the studio. */ }
      return fallback;
    },
    async jwt({ token, user, account }) {
      const PLAN_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

      // If account is present — OAuth sign-in just happened, update tokens in DB
      if (account && (account.provider === 'google' || account.provider === 'apple') && account.access_token) {
        try {
          await db.account.update({
            where: {
              provider_providerAccountId: {
                provider: account.provider,
                providerAccountId: account.providerAccountId,
              },
            },
            data: {
              access_token: account.access_token,
              ...(account.refresh_token && { refresh_token: account.refresh_token }),
              ...(account.expires_at && { expires_at: account.expires_at }),
              ...(account.scope && { scope: account.scope }),
            },
            select: { id: true },
          });
        } catch (err) {
          authLog.warn('Failed to update account tokens in jwt callback');
        }
      }

      if (user) {
        // Initial sign-in: populate plan/role from DB into the JWT token
        token.id = user.id;
        const dbUser = user.id
          ? await db.user.findUnique({
              where: { id: user.id },
              select: { plan: true, role: true },
            })
          : null;
        token.plan = dbUser?.plan ?? 'FREE';
        token.role = dbUser?.role ?? 'USER';
        token.planUpdatedAt = Date.now();
      } else {
        // Subsequent requests: refresh plan/role from DB if cache is stale
        const lastUpdated = (token.planUpdatedAt as number) ?? 0;
        if (Date.now() - lastUpdated > PLAN_CACHE_TTL_MS) {
          const userId = (token.id as string) ?? token.sub;
          if (userId) {
            const dbUser = await db.user.findUnique({
              where: { id: userId },
              select: { plan: true, role: true },
            });
            token.plan = dbUser?.plan ?? 'FREE';
            token.role = dbUser?.role ?? 'USER';
          } else {
            token.plan = 'FREE';
            token.role = 'USER';
          }
          token.planUpdatedAt = Date.now();
        }
      }

      return token;
    },
    async session({ session, token }) {
      // Read plan/role directly from the cached JWT — no DB query needed
      if (session.user) {
        const userId = (token.id as string) ?? token.sub;
        if (!userId) {
          session.user.plan = 'FREE';
          session.user.role = 'USER';
          return session;
        }
        session.user.id = userId;
        session.user.plan = (token.plan as Plan) ?? 'FREE';
        session.user.role = (token.role as Role) ?? 'USER';
      }
      return session;
    },
  },
  events: {
    async signIn({ user, account }) {
      if (user.id && req) {
        const declared = account?.provider === 'apple'
          ? isEligibleReceipt(req.cookies.get(APPLE_ENROLLMENT_COOKIE)?.value)
          : browserReceipt(req);
        if (declared) await rememberAccountEligibility(user.id);
      }
      if (user.id) {
        // Auto-generate referral code on first login if not yet set
        let isFirstSignIn = false;
        try {
          const result = await db.user.updateMany({
            where: { id: user.id, referralCode: null },
            data: {
              referralCode: Array.from(crypto.getRandomValues(new Uint8Array(4)))
                .map(b => b.toString(16).padStart(2, '0'))
                .join('')
                .toUpperCase(),
            },
          });
          isFirstSignIn = result.count > 0;
        } catch (err: unknown) {
          // Only ignore unique constraint violations (P2002)
          const isPrismaConstraint = err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'P2002';
          if (!isPrismaConstraint) {
            authLog.error('Failed to set referral code', { error: err instanceof Error ? err.message : String(err) });
          }
        }

        // Send welcome email on first sign-in (non-blocking)
        if (isFirstSignIn && user.email) {
          try {
            sendEmail({
              to: user.email,
              template: 'welcome',
              data: { name: user.name ?? '', locale: 'en' },
            }).catch((err) => {
              authLog.error('Welcome email failed', { error: err instanceof Error ? err.message : String(err) });
            });
          } catch {
            // Never block auth flow due to email
          }
        }
      }
    },
  },
  pages: {
    signIn: '/login',
  },
  };
});
