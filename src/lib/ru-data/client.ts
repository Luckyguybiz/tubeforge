/**
 * The main database for commands that run outside the site (cron scripts). The site's own client lives in
 * src/server/db/index.ts. Both put the Russia-first extension in front of every write when RU_DATA_URL is set:
 * a nightly refresh of a channel name is a write of personal data too, and a name removed from the main database
 * has to leave ru_data as well.
 */
import { PrismaClient } from '@prisma/client';
import { withRuData } from './extension';
import { closeRuData, ruDataEnabled } from './store';

export function openMainDatabase(): PrismaClient {
  const base = new PrismaClient();
  return ruDataEnabled() ? withRuData(base) : base;
}

export async function closeMainDatabase(db: PrismaClient): Promise<void> {
  await db.$disconnect();
  await closeRuData();
}
