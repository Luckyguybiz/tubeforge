#!/usr/bin/env node
// Builds the list of Russian IP ranges used to mark accounts of people from Russia (152-FZ, docs/RU-DATA.md in autopost-app).
// Source: RIPE NCC delegated statistics, the registry of every address block handed out in Russia. Public, no licence key.
// Usage: node scripts/ru-data/build-ru-ranges.mjs [output.json]
// Default output: src/lib/ru-data/ru-ip-ranges.json (bundled with the site). The server can also point RU_IP_RANGES_FILE
// at a fresher copy made by the same script; the site rereads it within an hour.
import { writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SOURCE = 'https://ftp.ripe.net/pub/stats/ripencc/delegated-ripencc-extended-latest';
const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? path.join(here, '../../src/lib/ru-data/ru-ip-ranges.json');

function v4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) throw new Error(`bad IPv4 ${ip}`);
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function v6High64(ip) {
  const [head, tail = ''] = ip.split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...a, ...Array(8 - a.length - b.length).fill('0'), ...b] : a;
  if (groups.length !== 8) throw new Error(`bad IPv6 ${ip}`);
  return BigInt('0x' + groups.slice(0, 4).map((g) => g.padStart(4, '0')).join(''));
}

function merge(ranges) {
  ranges.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const merged = [];
  for (const [s, e] of ranges) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1] + (typeof s === 'bigint' ? 1n : 1)) {
      if (e > last[1]) last[1] = e;
    } else merged.push([s, e]);
  }
  return merged;
}

const response = await fetch(SOURCE, { headers: { 'User-Agent': 'ru-ranges-builder' } });
if (!response.ok) throw new Error(`RIPE answered ${response.status}`);
const text = await response.text();
const v4 = [];
const v6 = [];
for (const line of text.split('\n')) {
  const f = line.split('|');
  if (f.length < 7 || f[1] !== 'RU') continue;
  if (f[6] !== 'allocated' && f[6] !== 'assigned') continue;
  if (f[2] === 'ipv4') {
    const start = v4ToInt(f[3]);
    v4.push([start, start + Number(f[4]) - 1]);
  } else if (f[2] === 'ipv6') {
    const prefix = Math.min(Number(f[4]), 64);
    const start = v6High64(f[3]);
    v6.push([start, start + (1n << BigInt(64 - prefix)) - 1n]);
  }
}
const m4 = merge(v4);
const m6 = merge(v6);
if (m4.length < 1000 || m6.length < 500) throw new Error(`too few Russian ranges: v4 ${m4.length}, v6 ${m6.length}`);
const date = text.split('\n')[0].split('|')[5] ?? '';
const data = {
  source: 'RIPE NCC delegated-ripencc-extended-latest, country RU, allocated and assigned',
  registryDate: date,
  builtAt: new Date().toISOString().slice(0, 10),
  v4: m4.flat(),
  v6: m6.flat().map((n) => n.toString(16).padStart(16, '0')),
};
const tmp = `${out}.part`;
writeFileSync(tmp, JSON.stringify(data) + '\n');
renameSync(tmp, out);
console.log(`ok ${out}: ${m4.length} IPv4 and ${m6.length} IPv6 ranges, registry ${date}`);
