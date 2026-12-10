/**
 * Pure part of the phone notifications: which events a person wants, how a burst of events
 * becomes one notification per kind, and where a tap leads (autopost://… deep links of the app).
 */
import { NETWORK_TITLES, nameList, pushCopy, type PushLocale, type PushReason } from './copy';

export type PushKind = 'published' | 'failed' | 'stock_low' | 'stock_empty' | 'network_open' | 'access_ending';

export interface PushEventLike {
  id: string;
  kind: string;
  postId: string | null;
  channelId: string | null;
  title: string | null;
  reason: string | null;
  createdAt: Date;
}

export interface NotificationSettings {
  published: boolean;
  failed: boolean;
  stockLow: boolean;
  quietHours: { start: string; end: string } | null;
  timezone: string;
}

/** Defaults of the app before this change (mobile/src/state/settings.ts): failures and stock on, every publication off. */
export const DEFAULT_SETTINGS: NotificationSettings = {
  published: false,
  failed: true,
  stockLow: true,
  quietHours: null,
  timezone: 'UTC',
};

export function wants(settings: NotificationSettings, kind: string): boolean {
  if (kind === 'published') return settings.published;
  // A warning before the access of a channel ends belongs to the failures it prevents.
  if (kind === 'failed' || kind === 'access_ending') return settings.failed;
  if (kind === 'stock_low' || kind === 'stock_empty') return settings.stockLow;
  // Asked for by hand, one network at a time («tell me when it opens»), so no switch turns it off.
  if (kind === 'network_open') return true;
  return false;
}

/** Events of one person wait this long for others, so a burst becomes one notification. */
export const COALESCE_MS = 60_000;

/** A person's pending events are sent once the oldest of them has waited the coalescing window. */
export function readyToSend(pending: { createdAt: Date }[], now: Date): boolean {
  if (!pending.length) return false;
  const oldest = Math.min(...pending.map((e) => e.createdAt.getTime()));
  return now.getTime() - oldest >= COALESCE_MS;
}

export const APP_SCHEME = 'autopost://';

export function postLink(postId: string): string {
  return `${APP_SCHEME}post/${encodeURIComponent(postId)}`;
}

export function channelLink(channelId: string): string {
  return `${APP_SCHEME}channels/${encodeURIComponent(channelId)}`;
}

export interface ComposedNotification {
  kind: 'published' | 'failed' | 'stock' | 'network_open' | 'access_ending';
  title: string;
  body: string;
  url: string;
}

const SEP = ' · ';

/** At most one notification per kind for a batch of events, in the language of the phone. */
export function composeNotifications(
  events: PushEventLike[],
  channelTitles: Map<string, string>,
  locale: PushLocale,
): ComposedNotification[] {
  const c = pushCopy(locale);
  const channelName = (id: string | null) => (id ? channelTitles.get(id) ?? '' : '');
  const out: ComposedNotification[] = [];

  const failed = events.filter((e) => e.kind === 'failed');
  if (failed.length === 1) {
    const e = failed[0];
    const reason = c.reasons[(e.reason as PushReason) in c.reasons ? (e.reason as PushReason) : 'unknown'];
    const head = [e.title ? c.q(e.title) : '', channelName(e.channelId)].filter(Boolean).join(SEP);
    out.push({ kind: 'failed', title: c.failedOne, body: head ? `${head}\n${reason}` : reason, url: e.postId ? postLink(e.postId) : `${APP_SCHEME}issues` });
  } else if (failed.length > 1) {
    out.push({ kind: 'failed', title: c.failedMany(failed.length), body: c.failedManyBody, url: `${APP_SCHEME}issues` });
  }

  const published = events.filter((e) => e.kind === 'published');
  if (published.length === 1) {
    const e = published[0];
    const body = [e.title ? c.q(e.title) : '', channelName(e.channelId)].filter(Boolean).join(SEP);
    out.push({ kind: 'published', title: c.publishedOne, body, url: e.postId ? postLink(e.postId) : `${APP_SCHEME}library` });
  } else if (published.length > 1) {
    const titles = published.map((e) => e.title).filter((t): t is string => !!t);
    out.push({ kind: 'published', title: c.publishedMany(published.length), body: nameList(locale, titles), url: `${APP_SCHEME}library` });
  }

  // One warning per channel: the latest event says whether the channel is low or already empty.
  const stockByChannel = new Map<string, PushEventLike>();
  for (const e of events) {
    if ((e.kind === 'stock_low' || e.kind === 'stock_empty') && e.channelId) stockByChannel.set(e.channelId, e);
  }
  const stock = [...stockByChannel.values()];
  const name = (e: PushEventLike) => channelName(e.channelId) || e.title || '';
  if (stock.length === 1) {
    const e = stock[0];
    out.push(
      e.kind === 'stock_empty'
        ? { kind: 'stock', title: c.stockEmptyTitle(name(e)), body: c.stockEmptyBody, url: channelLink(e.channelId!) }
        : { kind: 'stock', title: c.stockTitle, body: c.stockLowOne(name(e)), url: channelLink(e.channelId!) },
    );
  } else if (stock.length > 1) {
    out.push({
      kind: 'stock',
      title: c.stockTitle,
      body: c.stockMany(stock.length, nameList(locale, stock.map(name), false)),
      url: `${APP_SCHEME}channels`,
    });
  }

  // Access that ends and that we cannot renew: one warning per channel, the nearest deadline wins.
  const endingByChannel = new Map<string, PushEventLike>();
  for (const e of events) {
    if (e.kind !== 'access_ending' || !e.channelId) continue;
    if (!endingByChannel.has(e.channelId) || e.reason === 'day') endingByChannel.set(e.channelId, e);
  }
  const ending = [...endingByChannel.values()];
  if (ending.length === 1) {
    const e = ending[0];
    const network = NETWORK_TITLES[e.title ?? ''];
    const text = e.reason === 'day' ? c.accessEndingDay : c.accessEndingWeek;
    const who = channelName(e.channelId);
    out.push({
      kind: 'access_ending',
      title: network ? c.accessEndingTitle(network) : c.accessEndingManyTitle,
      body: who ? `${who}\n${text}` : text,
      url: channelLink(e.channelId!),
    });
  } else if (ending.length > 1) {
    const names = nameList(locale, ending.map((e) => channelName(e.channelId)).filter(Boolean), false);
    out.push({
      kind: 'access_ending',
      title: c.accessEndingManyTitle,
      body: names ? `${names}\n${c.accessEndingManyBody}` : c.accessEndingManyBody,
      url: `${APP_SCHEME}channels`,
    });
  }

  // Networks the person asked to hear about: the event title carries the network id.
  const opened = [...new Set(events.filter((e) => e.kind === 'network_open' && e.title).map((e) => e.title as string))]
    .map((id) => NETWORK_TITLES[id] ?? id);
  if (opened.length === 1) {
    out.push({ kind: 'network_open', title: c.networkOpenOne(opened[0]), body: c.networkOpenBody, url: `${APP_SCHEME}channels` });
  } else if (opened.length > 1) {
    out.push({ kind: 'network_open', title: c.networkOpenMany, body: c.networkOpenManyBody(opened.join(', ')), url: `${APP_SCHEME}channels` });
  }
  return out;
}

/** Days of videos left at the current rules, the same formula as the app (mobile/src/core/schedule/slots.ts). */
export function runwayDays(queued: number, perDay: number, weekdays: number): number {
  const rate = perDay * (weekdays / 7);
  if (rate <= 0) return queued > 0 ? 99 : 0;
  return Math.floor((queued / rate) * 10) / 10;
}

/** The app shows «stock is running low» under two days of videos (mobile/src/core/issues.ts). */
export const STOCK_LOW_DAYS = 2;
