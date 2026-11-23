// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { openAndroidFile } from '@/app/autopost/android-download-server';

import { landingMessages, landingSchema } from '@/app/autopost/landing-content';
import { marketLocales } from '@/app/autopost/market-locales';
import release from '@/app/autopost/android-build.json';
import { obtainiumImportUrl } from '@/app/autopost/android-updates';

it('tracks build numbers on the publisher site and requires the release signing certificate', () => {
  const prefix = 'obtainium://app/';
  expect(obtainiumImportUrl.startsWith(prefix)).toBe(true);
  const config = JSON.parse(decodeURIComponent(obtainiumImportUrl.slice(prefix.length)));
  expect(config.id).toBe('co.tubeforge.autopost');
  expect(config.url).toBe('https://tubeforge.co/autopost');
  const settings = JSON.parse(config.additionalSettings);
  expect(settings.allowedSigningCertHashes.replaceAll(':', '').toLowerCase()).toBe(release.signerSha256);
  expect(settings.useVersionCodeAsOSVersion).toBe(true);
  expect(settings.matchGroupToUse).toBe('$1');
  const filter = new RegExp(settings.customLinkFilterRegex);
  const code = new RegExp(settings.versionExtractionRegEx);
  const live = 'https://tubeforge.co/downloads/autopost/' + release.fileName;
  expect(filter.test(live)).toBe(true);
  expect(code.exec(live)?.[1]).toBe(String(release.versionCode));
  const next = live.replace(/-\d+\.apk$/, '-' + (release.versionCode + 1) + '.apk');
  expect(filter.test(next)).toBe(true);
  expect(code.exec(next)?.[1]).toBe(String(release.versionCode + 1));
  expect(filter.test(live.replace('tubeforge.co', 'other.example'))).toBe(false);
  expect(filter.test(live.replace('/downloads/autopost/', '/uploads/'))).toBe(false);
  expect(filter.test(live + '.txt')).toBe(false);
});

it('omits the download when the binary is absent and rejects a different binary of the same size', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'aps-android-download-'));
  const file = join(directory, 'fixture.apk');
  const bytes = Buffer.from('release');
  const expected = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  try {
    expect(await openAndroidFile(file, expected)).toBeNull();
    await writeFile(file, 'x');
    await expect(openAndroidFile(file, expected)).rejects.toThrow();
    await writeFile(file, 'invalid');
    await expect(openAndroidFile(file, expected)).rejects.toThrow();
    await writeFile(file, bytes);
    const verified = await openAndroidFile(file, expected);
    expect(verified).not.toBeNull();
    await verified?.file.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


it.each(marketLocales)('only advertises a direct APK when staged on the %s landing page', async locale => {
  const previous = await landingMessages(locale);
  const active = await landingMessages(locale, true);
  expect(active.releaseAnswer).toContain('APK');
  expect(active.availability).toEqual(previous.availability);
  expect(previous.releaseAnswer).not.toContain('APK');
  expect(await landingMessages(locale)).toEqual(previous);
  expect(landingSchema(locale).mentions).not.toHaveProperty('downloadUrl');
  expect(landingSchema(locale, true)).toMatchObject({
    mainEntity: { operatingSystem: 'iOS' },
    mentions: { softwareVersion: release.version, downloadUrl: 'https://tubeforge.co/downloads/autopost/' + release.fileName },
  });
});
