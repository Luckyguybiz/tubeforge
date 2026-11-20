import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import release from './android-build.json';

type Digest = Pick<typeof release, 'bytes' | 'sha256'>;
const releasePath = join(process.cwd(), 'release-files', 'autopost', release.fileName);
let lastCheck: { identity: string; digest: Promise<string> } | undefined;

export async function openAndroidFile(path = releasePath, expected: Digest = release) {
  const file = await open(path, 'r').catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return null;
    throw e;
  });
  if (!file) return null;
  try {
    const info = await file.stat({ bigint: true });
    if (!info.isFile() || info.size !== BigInt(expected.bytes)) throw Error('Android release size mismatch');
    const identity = [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/');
    if (lastCheck?.identity !== identity) {
      const digest = (async () => {
        const hash = createHash('sha256');
        for await (const chunk of file.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
        return hash.digest('hex');
      })();
      lastCheck = { identity, digest };
    }
    if (await lastCheck.digest !== expected.sha256) throw Error('Android release checksum mismatch');
    return { file, modified: info.mtime.toUTCString() };
  } catch (e) {
    await file.close();
    throw e;
  }
}

export async function hasAndroidDownload() {
  const verified = await openAndroidFile();
  if (!verified) return false;
  await verified.file.close();
  return true;
}
