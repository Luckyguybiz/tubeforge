import { writeFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { consentTarget, requestAction, withdrawAction } from '../src/lib/autopost/android-test-consent.mjs';

const [mode = '--count', destination, ...rest] = process.argv.slice(2);
if (rest.length || !(mode === '--count' && !destination || mode === '--csv' && destination)) {
  throw new Error('Usage: node scripts/autopost-android-testers.mjs --count | --csv <new-private-file>');
}
const db = new PrismaClient();
try {
  // Only an account's latest decision and its current address can qualify.
  const rows = await db.$queryRaw`
    SELECT DISTINCT ON (l."userId") l."userId", l.action, l.target, u.email
    FROM "AuditLog" l JOIN "User" u ON l."userId" = u.id
    WHERE l.action IN (${requestAction}, ${withdrawAction}) AND u.email IS NOT NULL
    ORDER BY l."userId", l."createdAt" DESC, l.id DESC`;
  const emails = [...new Set(rows.filter(row => row.action === requestAction && row.target === consentTarget(row.userId, row.email))
    .map(row => row.email.trim().toLowerCase()))].sort();
  if (mode === '--csv') {
    const contents = emails.map(email => '"' + email.replaceAll('"', '""') + '"\n').join('');
    await writeFile(destination, contents, { mode: 0o600, flag: 'wx' });
  }
  console.log(JSON.stringify({ invitationRequests: emails.length }));
} finally {
  await db.$disconnect();
}
