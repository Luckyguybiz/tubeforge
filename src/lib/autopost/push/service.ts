/**
 * Phone notifications of Auto Post Scheduler through the Expo Push Service.
 *
 * The delivery worker records an event when a post of the app is published or fails for good
 * (recordPushEvent). Every worker tick (runPushTick) sends what waited the coalescing window as
 * one notification per kind, holds it during the person's quiet hours, reads Expo receipts and
 * switches off phones that Expo reports as DeviceNotRegistered. A stock check runs from the same
 * tick and warns once a local day per channel.
 *
 * Tables: prisma/sql/2026-12-04-autopost-push.sql.
 */
import { randomUUID } from 'node:crypto';
import type { AutopostNotificationSettings, AutopostPushEvent, UploadJob } from '@prisma/client';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';
import { AUTOPOST_REF, DAILY_CAP, activePauseUntil, mobileV1Platforms, rulesOf } from '../service';
import { scanAccessEnding } from '../access-ending';
import { scanOpenedNetworks } from '../platform-interest';
import { effectivePerDay } from '../slots';
import { DAY, MINUTE, localParts, safeTimeZone } from '../time';
import { pushLocale, pushReason } from './copy';
import {
  DEFAULT_SETTINGS,
  STOCK_LOW_DAYS,
  composeNotifications,
  readyToSend,
  runwayDays,
  wants,
  type NotificationSettings,
  type PushKind,
} from './compose';
import { REQUEST_FAILED, getExpoReceipts, sendExpoMessages, type ExpoMessage, type ExpoReceipt, type ExpoTicket } from './expo';
import { inQuietHours, validQuietHours, type QuietHours } from './quiet';

const log = createLogger('autopost-push');

/** Logging must never break a delivery: a missing or failing logger is ignored. */
function warn(message: string, meta: Record<string, unknown>) {
  try {
    log.warn?.(message, meta);
  } catch {
    // Nothing to do: the notification path stays silent.
  }
}

/** Android channel created by the app (mobile/src/features/more/notifications.ts). */
export const ANDROID_CHANNEL = 'default';
/** Pending events older than this are dropped: a day-old notice helps nobody. */
export const EVENT_TTL_MS = DAY;
/** Expo receipts are ready after about 15 minutes and are kept for 24 hours. */
export const RECEIPT_DELAY_MS = 15 * MINUTE;
export const RECEIPT_TTL_MS = DAY;
/** Sent events are kept this long for support questions, then removed. */
export const EVENT_KEEP_MS = 30 * DAY;
/** A batch whose request failed as a whole is tried again this many times. */
export const MAX_SEND_ATTEMPTS = 3;
/** Stock warnings are not sent before this local hour. */
export const STOCK_LOCAL_HOUR = 10;
export const MAX_DEVICES_PER_USER = 10;
const USERS_PER_TICK = 200;

export interface PushDeps {
  send: (messages: ExpoMessage[]) => Promise<ExpoTicket[]>;
  receipts: (ids: string[]) => Promise<Record<string, ExpoReceipt>>;
}

export const defaultPushDeps: PushDeps = {
  send: (messages) => sendExpoMessages(messages),
  receipts: (ids) => getExpoReceipts(ids),
};

// ───────── settings ─────────

export function settingsOf(row: AutopostNotificationSettings | null | undefined): NotificationSettings {
  if (!row) return { ...DEFAULT_SETTINGS };
  const quiet = { start: row.quietStart ?? '', end: row.quietEnd ?? '' };
  return {
    published: row.published,
    failed: row.failed,
    stockLow: row.stockLow,
    quietHours: validQuietHours(quiet) ? quiet : null,
    timezone: safeTimeZone(row.timezone),
  };
}

export async function readNotificationSettings(userId: string): Promise<{ settings: NotificationSettings; stored: boolean }> {
  const row = await db.autopostNotificationSettings.findUnique({ where: { userId } });
  return { settings: settingsOf(row), stored: !!row };
}

export interface SettingsPatch {
  published?: boolean;
  failed?: boolean;
  stockLow?: boolean;
  quietHours?: QuietHours | null;
  timezone?: string;
}

export async function writeNotificationSettings(userId: string, patch: SettingsPatch): Promise<NotificationSettings> {
  const data = {
    ...(patch.published !== undefined ? { published: patch.published } : {}),
    ...(patch.failed !== undefined ? { failed: patch.failed } : {}),
    ...(patch.stockLow !== undefined ? { stockLow: patch.stockLow } : {}),
    ...(patch.quietHours !== undefined
      ? { quietStart: patch.quietHours?.start ?? null, quietEnd: patch.quietHours?.end ?? null }
      : {}),
    ...(patch.timezone !== undefined ? { timezone: safeTimeZone(patch.timezone) } : {}),
  };
  const row = await db.autopostNotificationSettings.upsert({
    where: { userId },
    create: {
      userId,
      published: DEFAULT_SETTINGS.published,
      failed: DEFAULT_SETTINGS.failed,
      stockLow: DEFAULT_SETTINGS.stockLow,
      ...data,
    },
    update: data,
  });
  return settingsOf(row);
}

// ───────── devices ─────────

export interface TokenInput {
  token: string;
  platform: 'ios' | 'android';
  locale?: string;
  timezone?: string;
}

/**
 * Registers or refreshes the Expo token of a phone. A token that moved to another account (sign-out,
 * then sign-in as someone else) follows the new account, and a token switched off earlier comes back.
 */
export async function registerPushToken(userId: string, apiKeyId: string | null, input: TokenInput, now = new Date()) {
  const data = {
    userId,
    apiKeyId,
    platform: input.platform,
    locale: pushLocale(input.locale),
    timezone: safeTimeZone(input.timezone),
    lastSeenAt: now,
    disabledAt: null,
    disabledReason: null,
  };
  const row = await db.autopostPushToken.upsert({
    where: { token: input.token },
    create: { token: input.token, ...data },
    update: data,
  });
  // Old phones of the account that never signed out: keep the most recently seen ones.
  const active = await db.autopostPushToken.findMany({
    where: { userId, disabledAt: null },
    orderBy: { lastSeenAt: 'desc' },
    select: { id: true },
  });
  const extra = active.slice(MAX_DEVICES_PER_USER).map((t) => t.id);
  if (extra.length) {
    await db.autopostPushToken.updateMany({
      where: { id: { in: extra }, disabledAt: null },
      data: { disabledAt: now, disabledReason: 'replaced' },
    });
  }
  return row;
}

/** Sign-out of one phone: the token stays for history but gets nothing. Only the owner can switch it off. */
export async function disablePushToken(userId: string, token: string, reason = 'signed_out', now = new Date()): Promise<boolean> {
  const changed = await db.autopostPushToken.updateMany({
    where: { userId, token, disabledAt: null },
    data: { disabledAt: now, disabledReason: reason },
  });
  return changed.count > 0;
}

/** The device key was revoked: its phones stop getting notifications even if the app could not say so itself. */
export async function disableDeviceKeyTokens(apiKeyId: string, now = new Date()): Promise<number> {
  const changed = await db.autopostPushToken.updateMany({
    where: { apiKeyId, disabledAt: null },
    data: { disabledAt: now, disabledReason: 'signed_out' },
  });
  return changed.count;
}

// ───────── events ─────────

type JobForEvent = Pick<UploadJob, 'id' | 'userId' | 'channelId' | 'title' | 'consumerRef' | 'retryCount' | 'startedAt'>;

/**
 * Called by the delivery worker after a post of the app reached a final state. Never throws:
 * a notification must not break a delivery. Only the reason code is stored, never the provider text.
 */
export async function recordPushEvent(job: JobForEvent, kind: 'published' | 'failed', errorMessage?: string | null): Promise<void> {
  try {
    if (job.consumerRef !== AUTOPOST_REF) return;
    const [devices, settingsRow] = await Promise.all([
      db.autopostPushToken.count({ where: { userId: job.userId, disabledAt: null } }),
      db.autopostNotificationSettings.findUnique({ where: { userId: job.userId } }),
    ]);
    if (!devices || !wants(settingsOf(settingsRow), kind)) return;
    const attempt = `${job.startedAt?.getTime() ?? 0}:${job.retryCount}`;
    await db.autopostPushEvent.createMany({
      data: [{
        userId: job.userId,
        kind,
        dedupeKey: kind === 'published' ? `published:${job.id}` : `failed:${job.id}:${attempt}`,
        postId: job.id,
        channelId: job.channelId,
        title: job.title.slice(0, 120),
        reason: kind === 'failed' ? pushReason(errorMessage) : null,
      }],
      skipDuplicates: true,
    });
  } catch (error) {
    warn('Push event not recorded', { jobId: job.id, kind, error: error instanceof Error ? error.name : 'unknown' });
  }
}

// ───────── sending ─────────

async function markEvents(ids: string[], outcome: string, now: Date) {
  if (!ids.length) return;
  await db.autopostPushEvent.updateMany({ where: { id: { in: ids }, sentAt: null }, data: { sentAt: now, outcome } });
}

/** Tickets with an id wait for their receipt; DeviceNotRegistered switches the phone off at once. */
async function keepTickets(tickets: ExpoTicket[], owners: string[], now: Date) {
  const rows: { id: string; tokenId: string; createdAt: Date }[] = [];
  const dead = new Set<string>();
  tickets.forEach((ticket, i) => {
    if (ticket.status === 'ok') rows.push({ id: ticket.id, tokenId: owners[i], createdAt: now });
    else if (ticket.details?.error === 'DeviceNotRegistered') dead.add(owners[i]);
    else if (ticket.details?.error !== REQUEST_FAILED) warn('Expo refused a notification', { error: ticket.details?.error ?? 'unknown' });
  });
  if (rows.length) await db.autopostPushTicket.createMany({ data: rows, skipDuplicates: true });
  if (dead.size) {
    await db.autopostPushToken.updateMany({
      where: { id: { in: [...dead] }, disabledAt: null },
      data: { disabledAt: now, disabledReason: 'DeviceNotRegistered' },
    });
  }
}

export type FlushOutcome = 'sent' | 'quiet' | 'muted' | 'no_device' | 'failed' | 'retry' | 'raced';

/** Sends what a person has pending. Exported for tests; the tick calls it for people whose events are ready. */
export async function flushUser(userId: string, now: Date, deps: PushDeps): Promise<FlushOutcome> {
  const [settingsRow, tokens, events] = await Promise.all([
    db.autopostNotificationSettings.findUnique({ where: { userId } }),
    db.autopostPushToken.findMany({ where: { userId, disabledAt: null }, select: { id: true, token: true, locale: true } }),
    db.autopostPushEvent.findMany({ where: { userId, sentAt: null }, orderBy: { createdAt: 'asc' }, take: 200 }),
  ]);
  const settings = settingsOf(settingsRow);
  const muted = events.filter((e) => !wants(settings, e.kind));
  await markEvents(muted.map((e) => e.id), 'muted', now);
  const wanted = events.filter((e) => wants(settings, e.kind));
  if (!wanted.length) return 'muted';
  if (!tokens.length) {
    await markEvents(wanted.map((e) => e.id), 'no_device', now);
    return 'no_device';
  }
  // Quiet hours: everything waits and goes out as one summary when they end (or expires after a day).
  if (inQuietHours(now, settings.quietHours, settings.timezone)) return 'quiet';

  const batchId = randomUUID();
  await db.autopostPushEvent.updateMany({
    where: { id: { in: wanted.map((e) => e.id) }, sentAt: null },
    data: { sentAt: now, batchId, outcome: 'sending' },
  });
  const claimed: AutopostPushEvent[] = await db.autopostPushEvent.findMany({ where: { batchId }, orderBy: { createdAt: 'asc' } });
  if (!claimed.length) return 'raced';

  const channelIds = [...new Set(claimed.map((e) => e.channelId).filter((id): id is string => !!id))];
  const channels = channelIds.length
    ? await db.channel.findMany({ where: { id: { in: channelIds }, userId }, select: { id: true, title: true } })
    : [];
  const titles = new Map(channels.map((c) => [c.id, c.title]));

  const messages: ExpoMessage[] = [];
  const owners: string[] = [];
  for (const token of tokens) {
    for (const n of composeNotifications(claimed, titles, pushLocale(token.locale))) {
      messages.push({
        to: token.token,
        title: n.title,
        body: n.body,
        data: { url: n.url, kind: n.kind },
        sound: 'default',
        channelId: ANDROID_CHANNEL,
        priority: 'high',
        ttl: Math.floor(EVENT_TTL_MS / 1000),
      });
      owners.push(token.id);
    }
  }
  const tickets = await deps.send(messages);
  await keepTickets(tickets, owners, now);

  const requestFailed = tickets.length > 0 && tickets.every((t) => t.status === 'error' && t.details?.error === REQUEST_FAILED);
  const attempts = Math.max(...claimed.map((e) => e.attempts));
  if (requestFailed && attempts + 1 < MAX_SEND_ATTEMPTS) {
    await db.autopostPushEvent.updateMany({
      where: { batchId },
      data: { sentAt: null, batchId: null, outcome: null, attempts: { increment: 1 } },
    });
    return 'retry';
  }
  const anyOk = tickets.some((t) => t.status === 'ok');
  await db.autopostPushEvent.updateMany({ where: { batchId }, data: { outcome: anyOk ? 'sent' : 'failed' } });
  return anyOk ? 'sent' : 'failed';
}

export async function flushPushEvents(now = new Date(), deps: PushDeps = defaultPushDeps) {
  await db.autopostPushEvent.updateMany({
    where: { sentAt: null, createdAt: { lt: new Date(now.getTime() - EVENT_TTL_MS) } },
    data: { sentAt: now, outcome: 'expired' },
  });
  const pending = await db.autopostPushEvent.findMany({
    where: { sentAt: null },
    orderBy: { createdAt: 'asc' },
    take: 2000,
    select: { userId: true, createdAt: true },
  });
  const byUser = new Map<string, { createdAt: Date }[]>();
  for (const e of pending) byUser.set(e.userId, [...(byUser.get(e.userId) ?? []), e]);
  const ready = [...byUser.entries()].filter(([, events]) => readyToSend(events, now)).map(([userId]) => userId);
  const outcomes: Partial<Record<FlushOutcome, number>> = {};
  for (const userId of ready.slice(0, USERS_PER_TICK)) {
    const outcome = await flushUser(userId, now, deps).catch((error: unknown) => {
      warn('Push flush failed', { error: error instanceof Error ? error.name : 'unknown' });
      return 'failed' as const;
    });
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  }
  return outcomes;
}

// ───────── receipts ─────────

export async function checkPushReceipts(now = new Date(), deps: PushDeps = defaultPushDeps) {
  await db.autopostPushTicket.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - RECEIPT_TTL_MS) } } });
  const due = await db.autopostPushTicket.findMany({
    where: { createdAt: { lte: new Date(now.getTime() - RECEIPT_DELAY_MS) } },
    orderBy: { createdAt: 'asc' },
    take: 3000,
    select: { id: true, tokenId: true, createdAt: true },
  });
  if (!due.length) return { checked: 0, disabled: 0 };
  const receipts = await deps.receipts(due.map((t) => t.id));
  const done: string[] = [];
  const dead = new Map<string, Date>();
  for (const ticket of due) {
    const receipt = receipts[ticket.id];
    if (!receipt) continue;
    done.push(ticket.id);
    if (receipt.status !== 'error') continue;
    if (receipt.details?.error === 'DeviceNotRegistered') {
      const seen = dead.get(ticket.tokenId);
      if (!seen || ticket.createdAt > seen) dead.set(ticket.tokenId, ticket.createdAt);
    } else {
      warn('Expo receipt error', { error: receipt.details?.error ?? 'unknown' });
    }
  }
  // Bound concurrent DB updates so large receipt batches (up to 3,000 tickets)
  // never exhaust Prisma's connection pool.
  const RECEIPT_DISABLE_CONCURRENCY = 10;
  const deadEntries = Array.from(dead);
  let disabled = 0;
  for (let i = 0; i < deadEntries.length; i += RECEIPT_DISABLE_CONCURRENCY) {
    const batch = deadEntries.slice(i, i + RECEIPT_DISABLE_CONCURRENCY);
    const counts = await Promise.all(
      batch.map(async ([tokenId, sentAt]) => {
        // A phone that registered again after this notification was sent is alive: keep it.
        const changed = await db.autopostPushToken.updateMany({
          where: { id: tokenId, disabledAt: null, lastSeenAt: { lte: sentAt } },
          data: { disabledAt: now, disabledReason: 'DeviceNotRegistered' },
        });
        return changed.count;
      }),
    );
    for (const c of counts) disabled += c;
  }
  if (done.length) await db.autopostPushTicket.deleteMany({ where: { id: { in: done } } });
  return { checked: done.length, disabled };
}

// ───────── stock ─────────

/** Daily stock check: one warning per channel and local day, not before STOCK_LOCAL_HOUR. */
export async function scanStockLow(now = new Date()) {
  const owners = await db.autopostPushToken.findMany({ where: { disabledAt: null }, distinct: ['userId'], select: { userId: true } });
  if (!owners.length) return { events: 0 };
  const userIds = owners.map((o) => o.userId);
  const settingsRows = await db.autopostNotificationSettings.findMany({ where: { userId: { in: userIds } } });
  const settings = new Map(settingsRows.map((row) => [row.userId, settingsOf(row)]));
  const wanted = userIds.filter((id) => (settings.get(id) ?? DEFAULT_SETTINGS).stockLow);
  if (!wanted.length) return { events: 0 };
  const channels = await db.channel.findMany({
    where: { userId: { in: wanted }, platform: { in: mobileV1Platforms } },
    select: { id: true, userId: true, title: true, autopost: true },
  });
  if (!channels.length) return { events: 0 };
  const ids = channels.map((c) => c.id);
  const [queued, recent] = await Promise.all([
    db.uploadJob.groupBy({ by: ['channelId'], where: { channelId: { in: ids }, consumerRef: AUTOPOST_REF, status: 'QUEUED' }, _count: { _all: true } }),
    // A channel that never got videos from the app is not «running out»: it has not started.
    db.uploadJob.groupBy({
      by: ['channelId'],
      where: { channelId: { in: ids }, consumerRef: AUTOPOST_REF, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } },
      _count: { _all: true },
    }),
  ]);
  const queuedOf = new Map(queued.map((r) => [r.channelId, r._count._all]));
  const active = new Set(recent.map((r) => r.channelId));
  const events: { userId: string; kind: PushKind; dedupeKey: string; channelId: string; title: string }[] = [];
  for (const c of channels) {
    const s = c.autopost;
    if (!s || !s.autopostEnabled || s.connectionLostAt || activePauseUntil(s.pausedUntil, now) || !active.has(c.id)) continue;
    const rules = rulesOf(s);
    const days = runwayDays(queuedOf.get(c.id) ?? 0, effectivePerDay(rules, DAILY_CAP), rules.weekdays.length);
    if (days >= STOCK_LOW_DAYS) continue;
    const tz = settings.get(c.userId)?.timezone ?? rules.timezone;
    const local = localParts(now, tz);
    if (local.minutes < STOCK_LOCAL_HOUR * 60) continue;
    const day = `${local.year}-${String(local.month + 1).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
    events.push({ userId: c.userId, kind: days <= 0 ? 'stock_empty' : 'stock_low', dedupeKey: `stock:${c.id}:${day}`, channelId: c.id, title: c.title.slice(0, 120) });
  }
  if (!events.length) return { events: 0 };
  const created = await db.autopostPushEvent.createMany({ data: events, skipDuplicates: true });
  return { events: created.count };
}

// ───────── tick ─────────

const MAINTENANCE_EVERY_MS = 10 * MINUTE;
let lastMaintenance = 0;

/** Resets the in-process throttle of receipts and the stock check (tests). */
export function resetPushMaintenance() {
  lastMaintenance = 0;
}

/** Runs from the delivery worker every minute. Each part fails on its own without stopping the others. */
export async function runPushTick(now = new Date(), deps: PushDeps = defaultPushDeps) {
  const result: Record<string, unknown> = {};
  result.flushed = await flushPushEvents(now, deps).catch(() => 'failed');
  if (now.getTime() - lastMaintenance >= MAINTENANCE_EVERY_MS) {
    lastMaintenance = now.getTime();
    result.stock = await scanStockLow(now).catch(() => 'failed');
    result.networks = await scanOpenedNetworks().catch(() => 'failed');
    result.access = await scanAccessEnding(now).catch(() => 'failed');
    result.receipts = await checkPushReceipts(now, deps).catch(() => 'failed');
    await db.autopostPushEvent
      .deleteMany({ where: { sentAt: { lt: new Date(now.getTime() - EVENT_KEEP_MS) } } })
      .catch(() => undefined);
  }
  return result;
}
