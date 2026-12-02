/**
 * GET /api/v1/mobile/notifications/settings  what this account wants on its phones.
 * PUT /api/v1/mobile/notifications/settings  change any of the fields.
 *
 * Shape: { settings: { published, failed, stockLow, quietHours: { start: "HH:mm", end: "HH:mm" } | null,
 * timezone }, stored }. stored = false until the first PUT: the app then sends the choice it kept on
 * the phone before this route existed.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail, ok, readBody, requireUser } from '@/lib/autopost/http';
import { readNotificationSettings, writeNotificationSettings } from '@/lib/autopost/push/service';
import { isValidTimeZone, normaliseSlot } from '@/lib/autopost/time';

export const dynamic = 'force-dynamic';

const Time = z.string().max(5).transform((v, ctx) => {
  const slot = normaliseSlot(v);
  if (!slot) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'time must be HH:mm' });
  return slot ?? '';
});

const Patch = z.object({
  published: z.boolean().optional(),
  failed: z.boolean().optional(),
  stockLow: z.boolean().optional(),
  quietHours: z
    .object({ start: Time, end: Time })
    .refine((q) => q.start !== q.end, 'quiet hours must not start and end at the same time')
    .nullable()
    .optional(),
  timezone: z.string().refine(isValidTimeZone, 'timezone must be an IANA time zone').optional(),
}).strict();

export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  return ok(await readNotificationSettings(auth.userId));
}

export async function PUT(req: Request) {
  const auth = await requireUser(req);
  if (auth instanceof NextResponse) return auth;
  const body = await readBody(req, Patch);
  if (!body.ok) return body.response;
  try {
    const settings = await writeNotificationSettings(auth.userId, body.data);
    return ok({ settings, stored: true });
  } catch {
    return fail(500, 'settings_failed', 'Could not save notification settings');
  }
}
