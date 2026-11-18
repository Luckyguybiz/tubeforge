import type { Prisma } from '@prisma/client';
import { db } from '@/server/db';
import { consentTarget, requestAction, withdrawAction } from './android-test-consent.mjs';

type Reader = Pick<Prisma.TransactionClient, 'auditLog'>;

function latestConsent(reader: Reader, userId: string) {
  return reader.auditLog.findFirst({
    where: { userId, action: { in: [requestAction, withdrawAction] } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { action: true, target: true, createdAt: true },
  });
}

export async function readAndroidTestRequest(userId: string) {
  const [user, last] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { email: true } }),
    latestConsent(db, userId),
  ]);
  if (!user?.email) return null;
  const tag = consentTarget(userId, user.email);
  return { email: user.email, tag, requested: last?.action === requestAction && last.target === tag };
}

export async function saveAndroidTestRequest(userId: string, tag: string, requested: boolean, locale: string) {
  return db.$transaction(async (tx) => {
    // Serialize changes to this account's consent, including a simultaneous email change.
    const [user] = await tx.$queryRaw<{ email: string | null }[]>`SELECT "email" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    if (!user?.email || consentTarget(userId, user.email) !== tag) return null;
    const last = await latestConsent(tx, userId);
    const active = last?.action === requestAction && last.target === tag;
    const recordChange = requested ? !active : last?.action === requestAction;
    if (recordChange) {
      const createdAt = new Date(Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1));
      await tx.auditLog.create({ data: {
        userId, target: tag, action: requested ? requestAction : withdrawAction, createdAt,
        metadata: { locale, consentVersion: 1 },
      } });
    }
    return { requested };
  }, { isolationLevel: 'ReadCommitted' });
}
