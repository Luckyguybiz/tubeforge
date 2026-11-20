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


it.each(marketLocales)('advertises an Android release only when staged on the %s landing page', async locale => {
  const previous = await landingMessages(locale);
  const active = await landingMessages(locale, true);
  expect(active.releaseAnswer).toContain('APK');
  expect(active.availability).not.toEqual(previous.availability);
  expect(await landingMessages(locale)).toEqual(previous);
  expect(landingSchema(locale)).not.toHaveProperty('mentions');
  expect(landingSchema(locale, true)).toMatchObject({
    mainEntity: { operatingSystem: 'iOS' },
    mentions: { softwareVersion: release.version, downloadUrl: 'https://tubeforge.co/downloads/autopost/' + release.fileName },
  });
});
