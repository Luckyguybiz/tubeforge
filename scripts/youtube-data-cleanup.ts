/**
 * Nightly YouTube data retention (YouTube API Services Developer Policies III.E.4: refresh or delete within 30 days).
 * Every YouTube channel row not updated for 27 days is refreshed through the person's Google grant, or its YouTube
 * data is removed when there is no working grant; the person's schedule and publication history stay. Rows that only
 * cached the TubeForge dashboard are deleted. Channel names in audit rows and notices go after 30 days.
 * Details: src/lib/autopost/youtube-refresh.ts.
 *
 * Scheduled command: npx tsx --env-file=.env scripts/youtube-data-cleanup.ts
 * Read-only preview: npx tsx --env-file=.env scripts/youtube-data-cleanup.ts --dry-run
 * Output has counts only: no tokens, emails or channel names. A row past 30 days that could not be refreshed makes
 * the run end with "failed" and exit code 1; it is tried again the next night.
 */
import { closeMainDatabase, openMainDatabase } from '../src/lib/ru-data/client';
import { RETENTION_DAYS, forgetOldYouTubeNames, refreshStaleYouTubeChannels } from '../src/lib/autopost/youtube-refresh';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.length === 1 && args[0] === '--dry-run';
  if (args.length && !dryRun) throw new Error('Usage: youtube-data-cleanup.ts [--dry-run]');
  const id = process.env.AUTH_GOOGLE_ID;
  const secret = process.env.AUTH_GOOGLE_SECRET;
  if (!id || !secret) throw new Error('AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are required');

  const prisma = openMainDatabase();
  try {
    const now = new Date();
    const s = await refreshStaleYouTubeChannels(prisma, { id, secret }, { dryRun, now, pauseMs: 250 });
    const names = await forgetOldYouTubeNames(prisma, { dryRun, now });
    const would = dryRun ? 'would be ' : '';
    console.log(`[youtube-cleanup] ${now.toISOString()} stale ${s.stale}: ${would}refreshed ${s.refreshed}, `
      + `${would}scrubbed ${s.scrubbed}, ${would}deleted ${s.deleted}, already clean ${s.alreadyClean}, `
      + `left for next night ${s.left}; channel names ${would}removed from ${names.auditRows} audit rows and `
      + `${names.notices} notices${dryRun ? ', dry run' : ''}`);
    if (s.overdue > 0) {
      console.error(`[youtube-cleanup] failed: ${s.overdue} channels past ${RETENTION_DAYS} days could not be refreshed, `
        + 'retrying next night');
      process.exitCode = 1;
    }
  } finally {
    await closeMainDatabase(prisma);
  }
}

main().catch(error => {
  console.error('[youtube-cleanup] failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
});
