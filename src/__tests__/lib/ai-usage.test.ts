import { describe, expect, it } from 'vitest';
import { aiUsageThisMonth } from '@/lib/ai-usage';

describe('AI generations shown against the monthly limit', () => {
  const now = new Date('2026-12-12T10:00:00Z');
  it('keeps the count of the current month', () => {
    expect(aiUsageThisMonth(2, new Date('2026-12-01T00:00:00Z'), now)).toBe(2);
  });
  it('shows zero while the stored count still belongs to an earlier month', () => {
    expect(aiUsageThisMonth(40, new Date('2026-11-30T23:59:59Z'), now)).toBe(0);
    expect(aiUsageThisMonth(40, '2025-12-20T00:00:00Z', now)).toBe(0);
    expect(aiUsageThisMonth(40, null, now)).toBe(0);
  });
});
