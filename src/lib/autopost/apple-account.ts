import { db } from '@/server/db';
import { rememberAccountEligibility } from './eligibility-server';
import { appleIdentity, exchangeAppleCode } from './apple-identity';

export class AppleRegistrationRequired extends Error {}

/**
 * allowSignup: a new Apple identity may create an account. declared: the person sent an age receipt
 * (older apps, or AUTOPOST_AGE_GATE=true); only then is the declaration remembered for the account.
 */
export async function resolveAppleUser(client: string, nonce: string, identityToken: string, code: string, isNative: boolean,
  allowSignup: boolean, declared: boolean) {
  const identity = await appleIdentity(identityToken, client, nonce);
  const tokens = await exchangeAppleCode(client, code, !isNative);
  const exchanged = await appleIdentity(tokens.idToken, client);
  if (exchanged.sub !== identity.sub) throw new Error('Apple subject mismatch');
  const identityKey = { provider: 'apple', providerAccountId: identity.sub };
  const where = { provider_providerAccountId: identityKey };
  const result = await db.$transaction(async tx => {
    const linked = await tx.account.findUnique({ where, select: { userId: true } });
    let userId = linked?.userId;
    if (!userId) {
      if (!identity.email) return null;
      // Apple only hands over an email it has verified (appleIdentity drops unverified ones). When an account with that
      // email exists and its owner has proven the mailbox too (email code, Apple or Google), this is the same person:
      // link the Apple ID instead of sending them to the email form. An unverified account could have been registered
      // by someone else with this address, so it keeps the email code as the only way in.
      const existing = await tx.user.findUnique({ where: { email: identity.email }, select: { id: true, emailVerified: true } });
      if (existing && !existing.emailVerified) return null;
      if (existing) userId = existing.id;
      else {
        if (!allowSignup) throw new AppleRegistrationRequired();
        userId = (await tx.user.create({ data: { email: identity.email, emailVerified: new Date() } })).id;
      }
      await tx.account.create({ data: { userId, type: 'oidc', ...identityKey } });
    }
    const grant = { ...identityKey, provider: isNative ? 'autopost_apple_ios' : 'apple' };
    const fields = { id_token: tokens.idToken, refresh_token: tokens.refreshToken };
    await tx.account.upsert({ where: { provider_providerAccountId: grant },
      create: { userId, type: 'oidc', ...grant, ...fields }, update: fields });
    return tx.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, name: true } });
  }, { isolationLevel: 'Serializable' });
  if (result && declared) await rememberAccountEligibility(result.id);
  return result;
}
