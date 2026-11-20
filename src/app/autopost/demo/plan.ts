import { sampleClips, type SampleClip } from '../sample-clips';

export type DemoSlot = { clip: SampleClip; day: number; time: string };
export type PlanEntry = DemoSlot & { id: number };
export type DemoPlan = { day: string; entries: PlanEntry[] };
export const storageKey = 'autopost-demo-week-v1';

function validSlot(value: Partial<DemoSlot>) {
  return sampleClips.some(c => c.image === value.clip) && Number.isInteger(value.day)
    && value.day! >= 0 && value.day! < 7 && typeof value.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.time);
}

export function freshPlan(day: string): DemoPlan {
  const days = [0, 1, 0, 3, 4, 5, 6];
  return { day, entries: sampleClips.map((clip, index) => ({ id: index + 1, day: days[index], clip: clip.image, time: clip.time })) };
}

export function readPlan(raw: string | null, today: string): DemoPlan {
  try {
    const saved = raw ? JSON.parse(raw) : null;
    const anchor = typeof saved?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.day) ? Date.parse(saved.day + 'T00:00:00Z') : NaN;
    const elapsedDays = (Date.parse(today + 'T00:00:00Z') - anchor) / 86400000;
    if (elapsedDays >= 0 && elapsedDays <= 7 && new Date(anchor).toISOString().slice(0,10) === saved.day && Array.isArray(saved.entries)
      && saved.entries.every((row: PlanEntry) => row && Number.isSafeInteger(row.id) && row.id > 0 && validSlot(row))
      && new Set(saved.entries.map((row: PlanEntry) => row.id)).size === saved.entries.length) {
      return { day: saved.day, entries: saved.entries.map(({ id, clip, day, time }: PlanEntry) => ({ id, clip, day, time })) };
    }
  } catch { /* Start with sample data if this tab's saved plan is unreadable. */ }
  return freshPlan(today);
}

export function saveSlot(plan: DemoPlan, id: number | null, slot: DemoSlot):
  { ok: true; plan: DemoPlan; id: number } | { ok: false; error: 'invalid' | 'conflict' } {
  if (!validSlot(slot) || (id !== null && !plan.entries.some(row => row.id === id))) return { ok: false, error: 'invalid' };
  const channel = sampleClips.find(c => c.image === slot.clip)!.channel;
  const collision = plan.entries.some(row => row.id !== id && row.day === slot.day && row.time === slot.time
    && sampleClips.find(c => c.image === row.clip)?.channel === channel);
  if (collision) return { ok: false, error: 'conflict' };
  const nextId = id ?? plan.entries.reduce((n, item) => Math.max(n, item.id + 1), 1);
  const entry = { id: nextId, clip: slot.clip, day: slot.day, time: slot.time };
  return { ok: true, id: nextId, plan: { ...plan,
    entries: id === null ? [...plan.entries, entry] : plan.entries.map(row => row.id === id ? entry : row) } };
}
