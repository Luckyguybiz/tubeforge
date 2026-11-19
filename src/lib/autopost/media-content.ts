// Index entries contain no media. The signed per-upload paths are the only links
// that keep a finalized video alive, including when an older worker removes one.
import { link, lstat, mkdir, open, opendir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { db } from '@/server/db';

const INDEX = '.source-index';
const VIDEO_NAME = /^[A-Za-z0-9_-]{32}\.(mp4|mov|m4v|webm)$/;
const LINK_UNAVAILABLE = new Set(['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'EXDEV', 'EMLINK']);

function code(error: unknown) {
  return (error as NodeJS.ErrnoException | undefined)?.code;
}

async function addMarker(bucket: string, marker: string) {
  // Removal of the last sibling can remove this empty directory between
  // mkdir and writeFile. Never recreate a user directory after account deletion.
  for (;;) {
    await mkdir(bucket, { mode: 0o750 }).catch(error => {
      if (code(error) !== 'EEXIST') throw error;
    });
    try {
      await writeFile(marker, '', { mode: 0o640, flag: 'wx' });
      return;
    } catch (error) {
      if (code(error) !== 'ENOENT') throw error;
    }
  }
}

export async function prepareMediaIndex(directory: string) {
  await mkdir(join(directory, INDEX), { recursive: true, mode: 0o750 });
}

export async function commitVideoSource(userId: string, temp: string, final: string, digest: string, size: number) {
  const directory = dirname(final);
  const name = basename(final);
  const bucket = join(directory, INDEX, name.slice(0, 2));
  const prefix = digest + '.';
  const marker = join(bucket, prefix + name);
  let registered = false;
  let linked = false;
  try {
    // Only filesystem metadata operations run while this cross-process lock is held.
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'autopost:media:' + userId + ':' + digest}, 0))`;
      await addMarker(bucket, marker);
      registered = true;
      for await (const entry of await opendir(bucket)) {
        if (!entry.name.startsWith(prefix) || entry.name === prefix + name) continue;
        const peer = entry.name.slice(prefix.length);
        if (!VIDEO_NAME.test(peer)) continue;
        try {
          const source = join(directory, peer);
          const existing = await lstat(source);
          if (!existing.isFile() || existing.size !== size) continue;
          await link(source, final);
          linked = true;
          return;
        } catch (error) {
          if (code(error) === 'ENOENT') {
            await unlink(join(bucket, entry.name)).catch(() => undefined);
            continue;
          }
          if (!LINK_UNAVAILABLE.has(code(error) ?? '')) throw error;
        }
      }
      try {
        await link(temp, final);
      } catch (error) {
        if (!LINK_UNAVAILABLE.has(code(error) ?? '')) throw error;
        // Keep the original single-file behavior when hard links are unavailable.
        const reserved = await open(final, 'wx', 0o640);
        linked = true;
        await reserved.close();
        await rename(temp, final);
      }
      linked = true;
    });
  } catch (error) {
    if (linked) await unlink(final).catch(() => undefined);
    if (registered) {
      await unlink(marker).catch(() => undefined);
      await rmdir(bucket).catch(() => undefined);
    }
    throw error;
  }
}

export async function forgetVideoSource(file: string) {
  const name = basename(file);
  if (!VIDEO_NAME.test(name) || !/^[a-f0-9]{2}/.test(name)) return;
  const bucket = join(dirname(file), INDEX, name.slice(0, 2));
  try {
    let removed = false;
    for await (const entry of await opendir(bucket)) {
      if (entry.name.length === 65 + name.length && entry.name.endsWith('.' + name)) {
        await unlink(join(bucket, entry.name));
        removed = true;
      }
    }
    if (removed) await rmdir(bucket);
  } catch (error) {
    // A legacy upload has no marker. Sibling uploads keep the directory alive.
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(code(error) ?? '')) throw error;
  }
}
