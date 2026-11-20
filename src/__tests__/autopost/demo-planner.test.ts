import { describe, expect, it } from 'vitest';
import { calendarFormatter } from '@/app/autopost/calendar-format';
import { freshPlan, readPlan, saveSlot } from '@/app/autopost/demo/plan';

const today = '2026-11-20';

describe('visitor video planner', () => {
  it('adds and moves a sample without changing the original schedule', () => {
    const plan = freshPlan(today);
    const added = saveSlot(plan, null, { clip: 'travel-4', day: 4, time: '16:45' });
    if (!added.ok) throw Error('Expected a new slot');
    expect(added.plan.entries.length).toBe(plan.entries.length + 1);
    const moved = saveSlot(added.plan, added.id, { clip: 'travel-4', day: 5, time: '08:20' });
    if (!moved.ok) throw Error('Expected a moved slot');
    expect(moved.plan.entries.filter(row => row.id === added.id)).toEqual([{ id: added.id, clip: 'travel-4', day: 5, time: '08:20' }]);
    expect(added.plan.entries.find(row => row.id === added.id)?.time).toBe('16:45');
  });
  it('reserves a time per channel and permits a different channel at the same time', () => {
    const plan = freshPlan(today);
    const row = plan.entries.find(entry => entry.clip === 'kitchen-2')!;
    expect(saveSlot(plan, null, { ...row, clip: 'kitchen-1' })).toEqual({ ok: false, error: 'conflict' });
    expect(saveSlot(plan, row.id, row).ok).toBe(true);
    expect(saveSlot(plan, null, { ...row, clip: 'travel-4' }).ok).toBe(true);
  });
  it('restores an empty plan and starts a fresh week for expired or unreadable storage', () => {
    expect(readPlan(JSON.stringify({ day: today, entries: [] }), today).entries).toEqual([]);
    expect(readPlan(JSON.stringify({ day: today, entries: [] }), '2026-11-21')).toEqual({ day: today, entries: [] });
    for (const raw of ['bad', JSON.stringify(freshPlan('2025-11-20')), JSON.stringify({ day: today, entries: [{ clip: 'unknown' }] })]) {
      expect(readPlan(raw, today)).toEqual(freshPlan(today));
    }
  });
  it('rejects an invalid time, out-of-week day or missing edit target', () => {
    const plan = freshPlan(today);
    const slot = plan.entries[0];
    for (const candidate of [{ ...slot, time: '24:00' }, { ...slot, day: 7 }]) {
      expect(saveSlot(plan, null, candidate)).toEqual({ ok: false, error: 'invalid' });
    }
    expect(saveSlot(plan, 999, slot)).toEqual({ ok: false, error: 'invalid' });
  });
});

describe('calendar date presentation', () => {
  it('uses Kazakh month and weekday forms throughout the year', () => {
    const date = new Date(2026, 10, 21, 12);
    expect(calendarFormatter('kk', 'weekday')(date)).toBe('сб');
    expect(calendarFormatter('kk', 'dayName')(date)).toBe('сенбі');
    expect(calendarFormatter('kk', 'fullDate')(date)).toBe('21 қараша, сенбі');
    expect(calendarFormatter('kk', 'shortDate')(date)).toBe('21 қар.');
    for (let month = 0; month < 12; month++) {
      const day = new Date(2026, month, 1, 12);
      const reference = new Intl.DateTimeFormat('kk-KZ', { month: 'short', day: 'numeric' });
      expect(calendarFormatter('kk', 'shortDate')(day)).toBe(reference.format(day));
    }
    expect(calendarFormatter('kk', 'dayName', 'UTC')(new Date('2026-11-16T00:00:00Z'))).toBe('дүйсенбі');
  });
  it('preserves the native calendar for the other languages', () => {
    const day = new Date('2026-11-16T00:01:00Z');
    for (const lang of ['ru', 'en', 'es', 'pt-br', 'de', 'fr'] as const) {
      expect(calendarFormatter(lang, 'dayName', 'UTC')(day)).toBe(new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: 'UTC' }).format(day));
    }
  });
});
