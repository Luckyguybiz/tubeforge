/**
 * Is an address Russian? Local lookup in the RIPE NCC registry of Russian address blocks, no request leaves the server.
 * The list ships with the site (ru-ip-ranges.json, scripts/ru-data/build-ru-ranges.mjs). RU_IP_RANGES_FILE may point at a
 * fresher copy built by the same script; it is reread at most once an hour.
 */
import { readFileSync, statSync } from 'node:fs';
import bundled from './ru-ip-ranges.json';

type RangeFile = { registryDate?: string; v4: number[]; v6: string[] };
type Ranges = { registryDate: string; v4: number[]; v6: bigint[] };

const RELOAD_MS = 60 * 60 * 1000;
let cache: { ranges: Ranges; file: string | null; mtimeMs: number; checkedAt: number } | null = null;

function compile(data: RangeFile): Ranges {
  if (!Array.isArray(data.v4) || !Array.isArray(data.v6) || data.v4.length % 2 || data.v6.length % 2) {
    throw new Error('Russian IP range list is malformed');
  }
  return { registryDate: data.registryDate ?? '', v4: data.v4, v6: data.v6.map((h) => BigInt('0x' + h)) };
}

function ranges(now = Date.now()): Ranges {
  const file = process.env.RU_IP_RANGES_FILE || null;
  if (cache && cache.file === file && now - cache.checkedAt < RELOAD_MS) return cache.ranges;
  if (file) {
    try {
      const mtimeMs = statSync(file).mtimeMs;
      if (cache && cache.file === file && cache.mtimeMs === mtimeMs) {
        cache.checkedAt = now;
        return cache.ranges;
      }
      const loaded = compile(JSON.parse(readFileSync(file, 'utf8')) as RangeFile);
      cache = { ranges: loaded, file, mtimeMs, checkedAt: now };
      return loaded;
    } catch {
      // A missing or broken file falls back to the list built into the site.
    }
  }
  const builtIn = cache && cache.file === null ? cache.ranges : compile(bundled as RangeFile);
  cache = { ranges: builtIn, file, mtimeMs: 0, checkedAt: now };
  return builtIn;
}

export type ParsedIp = { version: 4; value: number } | { version: 6; high64: bigint };

export function parseIp(raw: string | null | undefined): ParsedIp | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (ip.startsWith('[')) ip = ip.slice(1, ip.indexOf(']') > 0 ? ip.indexOf(']') : undefined);
  const zone = ip.indexOf('%');
  if (zone > 0) ip = ip.slice(0, zone);
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) ip = mapped[1];
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.some((n) => n > 255)) return null;
    return { version: 4, value: parts[0] * 16777216 + parts[1] * 65536 + parts[2] * 256 + parts[3] };
  }
  if (!/^[0-9a-f:]+$/i.test(ip) || !ip.includes(':')) return null;
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = halves.length === 2 ? [...head, ...Array<string>(missing).fill('0'), ...tail] : head;
  if (groups.some((g) => g.length === 0 || g.length > 4)) return null;
  return { version: 6, high64: BigInt('0x' + groups.slice(0, 4).map((g) => g.padStart(4, '0')).join('')) };
}

function inRanges<T extends number | bigint>(flat: readonly T[], value: T): boolean {
  let lo = 0;
  let hi = flat.length / 2 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (value < flat[mid * 2]) hi = mid - 1;
    else if (value > flat[mid * 2 + 1]) lo = mid + 1;
    else return true;
  }
  return false;
}

export function isRussianIp(raw: string | null | undefined): boolean {
  const ip = parseIp(raw);
  if (!ip) return false;
  const list = ranges();
  return ip.version === 4 ? inRanges(list.v4, ip.value) : inRanges(list.v6, ip.high64);
}

/** Registry date of the list in use, for the health check and RUNBOOK. */
export function russianRangesDate(): string {
  return ranges().registryDate;
}
