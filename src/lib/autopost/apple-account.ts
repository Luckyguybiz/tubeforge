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
      if (!allowSignup) throw new AppleRegistrationRequired();
      if (!identity.email || await tx.user.findUnique({ where: { email: identity.email }, select: { id: true } })) return null;
      const user = await tx.user.create({ data: { email: identity.email, emailVerified: new Date() } });
      userId = user.id;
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
