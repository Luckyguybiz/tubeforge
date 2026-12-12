/**
 * Daily check that Google access is still granted for every stored Google grant.
 * When a person removed access on Google's security page, the YouTube data of that grant
 * is deleted (src/lib/autopost/youtube-revocation.ts). YouTube API Services Developer
 * Policies give 7 days for this; the check runs every day.
 *
 * Scheduled command: npx tsx --env-file=.env scripts/youtube-revocation-check.ts
 * Read-only preview: npx tsx --env-file=.env scripts/youtube-revocation-check.ts --dry-run
 * Output has counts only: no tokens, emails or channel names.
 */
import { closeMainDatabase, openMainDatabase } from '../src/lib/ru-data/client';
import { checkGoogleGrants } from '../src/lib/autopost/youtube-revocation';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.length === 1 && args[0] === '--dry-run';
  if (args.length && !dryRun) throw new Error('Usage: youtube-revocation-check.ts [--dry-run]');
  const id = process.env.AUTH_GOOGLE_ID;
  const secret = process.env.AUTH_GOOGLE_SECRET;
  if (!id || !secret) throw new Error('AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are required');

  const prisma = openMainDatabase();
  try {
    const s = await checkGoogleGrants(prisma, { id, secret }, { dryRun, pauseMs: 250 });
    const verb = dryRun ? 'would clean' : 'cleaned';
    console.log(`[youtube-revocation] ${new Date().toISOString()} checked ${s.checked}, active ${s.active}, `
      + `revoked ${s.revoked} (${verb} ${s.channelsCleaned} channels), unknown ${s.unknown}${dryRun ? ', dry run' : ''}`);
    if (s.waiting > 0) {
      console.error(`[youtube-revocation] failed: ${s.waiting} revoked grants not cleaned, ru_data did not answer, retrying next night`);
      process.exitCode = 1;
    }
  } finally {
    await closeMainDatabase(prisma);
  }
}

main().catch(error => {
  console.error('[youtube-revocation] failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
});
