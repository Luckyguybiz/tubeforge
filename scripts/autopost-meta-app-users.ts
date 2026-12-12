// Fills the app-scoped Meta user id for Instagram and Facebook channels connected before connect recorded it, so Meta's
// deauthorize and data deletion requests find them (src/lib/autopost/social/meta-app-users.ts). Reads each id with the
// stored token; prints counts only.
// Run from the site folder: npx tsx --env-file=.env scripts/autopost-meta-app-users.ts [--dry-run]
import { db } from '@/server/db';
import { backfillMetaAppUsers } from '@/lib/autopost/social/meta-app-users';

async function main() {
  try {
    console.log(JSON.stringify(await backfillMetaAppUsers({ dryRun: process.argv.includes('--dry-run') })));
  } finally {
    await db.$disconnect();
  }
}

main().catch(error => {
  console.error('Backfill failed:', error instanceof Error ? error.name : 'unknown');
  process.exitCode = 1;
});
