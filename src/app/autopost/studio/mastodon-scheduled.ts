/**
 * Videos scheduled on mastodon.social from this browser. Mastodon keeps the schedule itself and the access the studio
 * asks for cannot list it, so the browser keeps the cancellation receipt of each video until the video goes out or is
 * cancelled. A receipt opens only in the profile and the account it was issued for.
 */
export type ScheduledVideo = { scheduledId: string; scheduledAt: string; cancelTicket: string };

const LIMIT = 50;
const key = (accountId: string) => 'autopost.mastodon.scheduled.' + accountId;

function isScheduledVideo(value: unknown): value is ScheduledVideo {
  const video = value as Partial<ScheduledVideo> | null;
  return !!video && typeof video === 'object'
    && typeof video.scheduledId === 'string' && /^\d{1,90}$/.test(video.scheduledId)
    && typeof video.scheduledAt === 'string' && Number.isFinite(Date.parse(video.scheduledAt))
    && typeof video.cancelTicket === 'string' && video.cancelTicket.length > 0 && video.cancelTicket.length <= 8192;
}

/** Videos that are still to go out: one entry per scheduled post, the soonest first. */
function waiting(videos: readonly unknown[], now: number): ScheduledVideo[] {
  const byId = new Map<string, ScheduledVideo>();
  for (const video of videos) {
    if (!isScheduledVideo(video) || Date.parse(video.scheduledAt) <= now) continue;
    byId.set(video.scheduledId, { scheduledId: video.scheduledId, scheduledAt: video.scheduledAt, cancelTicket: video.cancelTicket });
  }
  return [...byId.values()].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)).slice(0, LIMIT);
}

/** What the browser holds for the account; null when it gives no storage (private window, blocked site data). */
function stored(accountId: string): unknown[] | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key(accountId));
  } catch {
    return null;
  }
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function readScheduled(accountId: string, now = Date.now()): ScheduledVideo[] {
  return waiting(stored(accountId) ?? [], now);
}

/**
 * Applies a change to the stored list and returns the result. Without storage the change is applied to the list the
 * page holds in memory, which then lives until the page closes.
 */
export function changeScheduled(
  accountId: string, memory: readonly ScheduledVideo[], change: (videos: ScheduledVideo[]) => ScheduledVideo[], now = Date.now(),
): ScheduledVideo[] {
  const next = waiting(change(waiting(stored(accountId) ?? memory, now)), now);
  try {
    if (next.length) window.localStorage.setItem(key(accountId), JSON.stringify(next));
    else window.localStorage.removeItem(key(accountId));
  } catch {
    // No storage: the caller keeps the returned list in memory.
  }
  return next;
}

/** After the account is disconnected its receipts can no longer cancel anything. */
export function forgetScheduled(accountId: string) {
  try {
    window.localStorage.removeItem(key(accountId));
  } catch {
    // Nothing was stored.
  }
}
