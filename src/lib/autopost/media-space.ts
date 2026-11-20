import { lstat, mkdir, opendir, rename, statfs, unlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { db } from '@/server/db';

// Leave room for filesystem metadata, thumbnails and other users of the volume.
export const MEDIA_HEADROOM = 512 * 1024 * 1024;
const WINDOW = 16 * 1024 * 1024;
const RECHECK_MS = 60_000;
const IDLE_MS = 60 * 60_000;
const MARKER = /^([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{32})\.(\d{1,10})$/;

function errorCode(error: unknown) {
  return (error as NodeJS.ErrnoException | null)?.code;
}

export function isStorageFull(error: unknown) {
  const code = errorCode(error);
  return code === 'storage_full' || code === 'ENOSPC' || code === 'EDQUOT';
}

async function unlinkIfPresent(file: string) {
  try { await unlink(file); } catch (error) { if (errorCode(error) !== 'ENOENT') throw error; }
}

function chargedBytes(file: { size: number; blocks: number }) {
  // Do not count bytes in a sparse or delayed-allocation file as already paid for.
  return Number.isFinite(file.blocks) ? Math.max(0, Math.min(file.size, file.blocks * 512)) : 0;
}

/** The shared registry contains empty files. Their names carry only the owner,
 * temporary upload ID and promised byte count. No transfer holds a DB connection. */
export class UploadSpace {
  private readonly registry: string;
  private readonly prefix: string;
  private readonly part: string;
  private marker: string | null = null;
  private reserved = -1;
  private checkedSize = 0;
  private checkedAt = 0;

  constructor(private readonly root: string, owner: string, nonce: string, private readonly length?: number) {
    this.registry = join(root, '.incoming');
    this.prefix = owner + '.' + nonce + '.';
    this.part = join(root, owner, nonce + '.part');
  }

  private async otherReservations(now: number) {
    let outstanding = 0;
    for await (const entry of await opendir(this.registry)) {
      if (!entry.isFile() || entry.name.startsWith(this.prefix)) continue;
      const match = MARKER.exec(entry.name);
      if (!match) continue;
      const marker = join(this.registry, entry.name);
      const part = join(this.root, match[1], match[2] + '.part');
      try {
        const file = await lstat(part);
        if (!file.isFile()) continue;
        if (file.mtimeMs < now - IDLE_MS && (await lstat(marker)).mtimeMs < now - IDLE_MS) {
          // Only a registered, hour-idle temporary file can expire. Finalized videos have a different name.
          await unlinkIfPresent(part);
          await unlinkIfPresent(marker);
          continue;
        }
        outstanding += Math.max(0, Number(match[3]) - chargedBytes(file));
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') throw error;
        await unlinkIfPresent(marker);
      }
    }
    return outstanding;
  }

  async ensure(received: number) {
    const required = Math.max(this.length ?? 0, received);
    if (required <= this.reserved && received - this.checkedSize < WINDOW && Date.now() - this.checkedAt < RECHECK_MS) return;
    if (this.marker === null) await mkdir(this.registry, { recursive: true, mode: 0o750 });
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'autopost:upload-space:' + this.root}, 0))`;
      const now = Date.now();
      const others = await this.otherReservations(now);
      const own = chargedBytes(await lstat(this.part));
      // Read free space last: writes made while scanning may conservatively reduce availability.
      const disk = await statfs(this.root);
      const available = Math.floor(disk.bavail * disk.bsize - MEDIA_HEADROOM - others + own);
      if (!Number.isFinite(available)) throw new Error('Could not read media volume capacity');
      if (required > available || available <= 0) {
        throw Object.assign(new Error('Insufficient space for this upload'), { code: 'storage_full' });
      }
      const preferred = this.length && required <= this.length ? this.length : Math.ceil(required / WINDOW) * WINDOW;
      const bytes = preferred <= available ? preferred : required;
      const next = join(this.registry, this.prefix + bytes);
      if (this.marker === null) await writeFile(next, '', { flag: 'wx', mode: 0o640 });
      else if (this.marker !== next) await rename(this.marker, next);
      this.marker = next;
      await utimes(next, now / 1000, now / 1000);
      this.reserved = bytes;
      this.checkedSize = received;
      this.checkedAt = now;
    });
  }

  async release() {
    // A subsequent admission also removes a marker whose part no longer exists.
    if (this.marker) await unlink(this.marker).catch(() => undefined);
    this.marker = null;
    this.reserved = -1;
  }
}
