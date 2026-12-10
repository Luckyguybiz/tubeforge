import { afterEach, expect, it, vi } from 'vitest';
import { changeScheduled, forgetScheduled, readScheduled, type ScheduledVideo } from '@/app/autopost/studio/mastodon-scheduled';

const account = 'mastodon.social:42';
const key = 'autopost.mastodon.scheduled.' + account;
const now = Date.parse('2030-01-01T00:00:00Z');
const video = (scheduledId: string, scheduledAt: string, cancelTicket = 'receipt-' + scheduledId): ScheduledVideo => ({ scheduledId, scheduledAt, cancelTicket });
const soon = video('7', '2030-01-02T10:00:00Z');
const later = video('9', '2030-02-01T10:00:00Z');

afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });

it('reads nothing from an empty or damaged store', () => {
  expect(readScheduled(account, now)).toEqual([]);
  for (const damaged of ['', 'not json', '{"scheduledId":"7"}', 'null', '42']) {
    window.localStorage.setItem(key, damaged);
    expect(readScheduled(account, now), damaged).toEqual([]);
  }
});

it('keeps only readable receipts of videos that are still to go out, the soonest first', () => {
  window.localStorage.setItem(key, JSON.stringify([
    later, video('3', '2029-12-31T23:59:00Z'), soon, { scheduledId: 'abc', scheduledAt: soon.scheduledAt, cancelTicket: 'x' },
    { scheduledId: '11', scheduledAt: 'soon', cancelTicket: 'x' }, { scheduledId: '12', scheduledAt: soon.scheduledAt, cancelTicket: '' },
    { scheduledId: '13', scheduledAt: soon.scheduledAt, cancelTicket: 'x'.repeat(8193) }, null, 'text', { ...soon, extra: 'dropped' },
  ]));
  expect(readScheduled(account, now)).toEqual([soon, later]);
  // The moment a video goes out it leaves the list.
  expect(readScheduled(account, Date.parse(soon.scheduledAt))).toEqual([later]);
});

it('adds, replaces and removes a video and clears the key with the last one', () => {
  expect(changeScheduled(account, [], videos => [...videos, later], now)).toEqual([later]);
  expect(changeScheduled(account, [], videos => [...videos, soon], now)).toEqual([soon, later]);
  expect(JSON.parse(window.localStorage.getItem(key)!)).toEqual([soon, later]);
  const renewed = video('7', soon.scheduledAt, 'newer');
  expect(changeScheduled(account, [], videos => [...videos, renewed], now)).toEqual([renewed, later]);
  expect(changeScheduled(account, [], videos => videos.filter(item => item.scheduledId !== '9'), now)).toEqual([renewed]);
  expect(changeScheduled(account, [], videos => videos.filter(item => item.scheduledId !== '7'), now)).toEqual([]);
  expect(window.localStorage.getItem(key)).toBeNull();
});

it('trusts the browser over the page: a video cancelled in another tab does not come back', () => {
  window.localStorage.setItem(key, JSON.stringify([later]));
  expect(changeScheduled(account, [soon, later], videos => videos, now)).toEqual([later]);
});

it('keeps one list per account and forgets it on request', () => {
  changeScheduled(account, [], () => [soon], now);
  changeScheduled('mastodon.social:43', [], () => [later], now);
  expect(readScheduled(account, now)).toEqual([soon]);
  forgetScheduled(account);
  expect(readScheduled(account, now)).toEqual([]);
  expect(readScheduled('mastodon.social:43', now)).toEqual([later]);
});

it('works from memory when the browser gives no storage', () => {
  const blocked = () => { throw new DOMException('Blocked', 'SecurityError'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
  expect(readScheduled(account, now)).toEqual([]);
  const held = changeScheduled(account, [], videos => [...videos, soon], now);
  expect(held).toEqual([soon]);
  expect(changeScheduled(account, held, videos => [...videos, later], now)).toEqual([soon, later]);
  expect(changeScheduled(account, [soon, later], videos => videos.filter(item => item.scheduledId !== '7'), now)).toEqual([later]);
  expect(() => forgetScheduled(account)).not.toThrow();
});

it('holds at most 50 videos, the soonest ones', () => {
  const many = Array.from({ length: 60 }, (_, index) => video(String(100 + index), new Date(now + (60 - index) * 3_600_000).toISOString()));
  const kept = changeScheduled(account, [], () => many, now);
  expect(kept).toHaveLength(50);
  expect(kept[0].scheduledId).toBe('159');
  expect(kept.at(-1)?.scheduledId).toBe('110');
});
