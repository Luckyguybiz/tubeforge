/**
 * App Store and Google Play purchases arrive through the RevenueCat webhook.
 * The app identifies the buyer with the TubeForge user id (appUserID), so a
 * purchase always lands on the signed-in account.
 */
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/server/db';
import { createLogger } from '@/lib/logger';
import { planFromProductId } from './plans';

const log = createLogger('autopost-billing');

export const revenueCatEvent = z.object({
  event: z.object({
    id: z.string().min(1).max(200),
    type: z.string().max(64),
    app_user_id: z.string().max(200).optional(),
    original_app_user_id: z.string().max(200).optional(),
    aliases: z.array(z.string().max(200)).optional(),
    product_id: z.string().max(200).optional(),
    new_product_id: z.string().max(200).optional().nullable(),
    original_transaction_id: z.string().max(200).optional().nullable(),
    transaction_id: z.string().max(200).optional().nullable(),
    store: z.string().max(40).optional(),
    period_type: z.string().max(40).optional(),
    expiration_at_ms: z.number().optional().nullable(),
    environment: z.string().max(20).optional(),
    transferred_to: z.array(z.string()).optional(),
    transferred_from: z.array(z.string()).optional(),
  }).passthrough(),
}).passthrough();

export type RevenueCatEvent = z.infer<typeof revenueCatEvent>['event'];

/** RevenueCat sends the Authorization header configured in its dashboard. */
export function revenueCatAuthorized(header: string | null) {
  const secret = process.env.AUTOPOST_REVENUECAT_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header.replace(/^Bearer\s+/i, ''));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const STORES: Record<string, 'APP_STORE' | 'PLAY_STORE'> = { APP_STORE: 'APP_STORE', MAC_APP_STORE: 'APP_STORE', PLAY_STORE: 'PLAY_STORE' };

async function ownerOf(e: RevenueCatEvent) {
  const ids = [e.app_user_id, e.original_app_user_id, ...(e.aliases ?? [])].filter((id): id is string => !!id && !id.startsWith('$RCAnonymousID'));
  for (const id of ids) {
    const user = await db.user.findUnique({ where: { id }, select: { id: true } });
    if (user) return user.id;
  }
  return null;
}

/** Applies one event once. Returns 'duplicate', 'ignored' or 'applied'. */
export async function handleRevenueCatEvent(e: RevenueCatEvent, now = new Date()) {
  const eventKey = 'revenuecat:' + e.id;
  if (await db.autopostBillingEvent.findUnique({ where: { id: eventKey } })) return 'duplicate';
  const record = (userId: string | null) => db.autopostBillingEvent.create({ data: { id: eventKey, source: 'REVENUECAT', type: e.type, userId } }).catch(() => undefined);

  if (e.type === 'TEST') { await record(null); return 'ignored'; }
  // Sandbox purchases from TestFlight must not give real access in production.
  if (e.environment === 'SANDBOX' && process.env.AUTOPOST_REVENUECAT_ALLOW_SANDBOX !== 'true') { await record(null); return 'ignored'; }

  if (e.type === 'TRANSFER') {
    // The purchase moved to another account: the old one loses it.
    for (const from of e.transferred_from ?? []) {
      await db.autopostSubscription.updateMany({ where: { userId: from, source: { in: ['APP_STORE', 'PLAY_STORE'] } }, data: { status: 'expired', willRenew: false } });
    }
    await record(null);
    return 'applied';
  }

  const store = STORES[e.store ?? ''];
  const productId = (e.type === 'PRODUCT_CHANGE' && e.new_product_id) || e.product_id || '';
  const parsed = planFromProductId(productId);
  const externalId = e.original_transaction_id || e.transaction_id;
  const userId = await ownerOf(e);
  if (!store || !parsed || !externalId || !userId) {
    log.warn('RevenueCat event skipped', { type: e.type, store: e.store, product: productId.slice(0, 60), known: !!userId });
    await record(userId);
    return 'ignored';
  }
  const expires = e.expiration_at_ms ? new Date(e.expiration_at_ms) : null;
  const trial = e.period_type === 'TRIAL';
  let status: string = trial ? 'trialing' : 'active';
  let willRenew = true;
  switch (e.type) {
    case 'CANCELLATION': willRenew = false; break; // still active until it expires
    case 'EXPIRATION': status = 'expired'; willRenew = false; break;
    case 'BILLING_ISSUE': status = 'grace'; break;
    case 'SUBSCRIPTION_PAUSED': willRenew = false; break;
  }
  if (status !== 'expired' && expires && expires.getTime() <= now.getTime()) status = 'expired';
  const data = {
    userId, plan: parsed.plan, interval: parsed.interval, productId, status, willRenew,
    periodEnd: expires, trialEnd: trial ? expires : undefined,
  };
  await db.autopostSubscription.upsert({
    where: { source_externalId: { source: store, externalId } },
    create: { source: store, externalId, ...data, trialEnd: trial ? expires : null },
    update: data,
  });
  await record(userId);
  await db.auditLog.create({ data: { userId, action: 'autopost.billing.store', target: externalId, metadata: { event: e.type, store, product: productId, status } } })
    .catch(() => undefined);
  return 'applied';
}
