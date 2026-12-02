/**
 * Quiet hours of a person: local wall-clock times 'HH:mm' in their time zone.
 * A window may cross midnight (22:00 to 08:00). Start is inside the window, end is not.
 */
import { localParts, safeTimeZone, slotToMinutes } from '../time';

export interface QuietHours {
  start: string;
  end: string;
}

export function validQuietHours(q: QuietHours | null | undefined): q is QuietHours {
  if (!q) return false;
  const start = slotToMinutes(q.start);
  const end = slotToMinutes(q.end);
  return start !== null && end !== null && start !== end;
}

export function inQuietHours(now: Date, quiet: QuietHours | null | undefined, timeZone: string): boolean {
  if (!validQuietHours(quiet)) return false;
  const start = slotToMinutes(quiet.start)!;
  const end = slotToMinutes(quiet.end)!;
  const minutes = localParts(now, safeTimeZone(timeZone)).minutes;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
