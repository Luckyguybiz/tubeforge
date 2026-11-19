import { z } from 'zod';
import { isValidTimeZone, normaliseSlot } from './time';

export const rulesSchema = z.object({
  slotTimes: z.array(z.string().max(5)).max(12).transform((values, ctx) => {
    const slots: string[] = [];
    for (const value of values) {
      const slot = normaliseSlot(value);
      if (!slot) {
        ctx.addIssue({ code: 'custom', message: 'Invalid publishing time' });
        return z.NEVER;
      }
      slots.push(slot);
    }
    return slots;
  }),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  postsPerDay: z.number().int().min(1).max(10),
  minGapMinutes: z.number().int().min(0).max(1440),
  timezone: z.string().max(64).refine(isValidTimeZone, 'Unknown time zone'),
});
