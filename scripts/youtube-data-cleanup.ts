/**
 * Expire cached YouTube channel records older than 30 days.
 * The shared Channel table also holds Instagram and TikTok publishing schedules.
 *
 * Scheduled command: npx tsx scripts/youtube-data-cleanup.ts
 * Read-only preview: npx tsx scripts/youtube-data-cleanup.ts --dry-run
 */
import { PrismaClient } from '@prisma/client';

const RETENTION_DAYS = 30;

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.length === 1 && args[0] === '--dry-run';
  if (args.length && !dryRun) throw new Error('Usage: youtube-data-cleanup.ts [--dry-run]');

  const prisma = new PrismaClient();
  try {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const where = { platform: 'YOUTUBE' as const, updatedAt: { lt: cutoff } };
    console.log(`[youtube-cleanup] cutoff = ${cutoff.toISOString()}`);

    if (dryRun) {
      const count = await prisma.channel.count({ where });
      console.log(`[youtube-cleanup] would delete ${count} stale YouTube Channel rows`);
      return;
    }
    const deleted = await prisma.channel.deleteMany({ where });
    console.log(`[youtube-cleanup] deleted ${deleted.count} stale Channel rows`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error('[youtube-cleanup] failed:', error);
  process.exitCode = 1;
});
