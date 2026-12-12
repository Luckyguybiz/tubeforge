import { db } from '@/server/db';

/** Audit actions written by the Instagram, Threads and Facebook data deletion callbacks (read only here). */
const DELETION_ACTIONS = {
  'autopost.instagram.data_deletion': 'instagram',
  'autopost.threads.data_deletion': 'threads',
  'autopost.facebook.data_deletion': 'facebook',
} as const;
type DeletionAction = keyof typeof DELETION_ACTIONS;

export type DeletionNetwork = (typeof DELETION_ACTIONS)[DeletionAction];
export type MetaDeletionStatus =
  /** removed: grants deleted; channels: channels whose name and picture were deleted (0 for requests recorded before that). */
  | { state: 'found'; network: DeletionNetwork; receivedAt: Date; removed: number; channels: number }
  | { state: 'not_found' }
  | { state: 'unavailable' };

/** The callbacks hand Meta randomBytes(8) as hex. */
export const CONFIRMATION_CODE = /^[0-9a-f]{16}$/;

const isDeletionAction = (action: string): action is DeletionAction => Object.hasOwn(DELETION_ACTIONS, action);

/**
 * Finds the data deletion request that a confirmation code belongs to. The callbacks finish the deletion
 * in the same transaction that records the code, so a found code is a completed request. Each owner and channel
 * of the request gets one row with the same code and the same counts of removed grants and cleaned channels.
 */
export async function metaDeletionStatus(code: string): Promise<MetaDeletionStatus> {
  if (!CONFIRMATION_CODE.test(code)) return { state: 'not_found' };
  try {
    const row = await db.auditLog.findFirst({
      where: { action: { in: Object.keys(DELETION_ACTIONS) }, metadata: { path: ['confirmation'], equals: code } },
      select: { action: true, createdAt: true, metadata: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!row || !isDeletionAction(row.action)) return { state: 'not_found' };
    const metadata = row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata) ? row.metadata : {};
    const count = (value: unknown) => typeof value === 'number' ? value : 0;
    return { state: 'found', network: DELETION_ACTIONS[row.action], receivedAt: row.createdAt, removed: count(metadata.removed), channels: count(metadata.channels) };
  } catch {
    return { state: 'unavailable' };
  }
}
