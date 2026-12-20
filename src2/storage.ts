/**
 * Small cross-process storage helpers.
 *
 * State files are shared by every OpenCode activation that uses the same bot
 * token. Atomic writes go through a unique temp file (never a fixed `.tmp`
 * path that two processes could collide on), and short synchronous critical
 * sections are serialized with a best-effort lock file so read-modify-write
 * updates from different processes cannot silently overwrite each other.
 */

import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

/** Write `data` atomically: unique temp file in the target directory + rename. */
export function writeFileAtomic(target: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    for (let attempt = 0; ; attempt++) {
      try {
        fs.renameSync(tmp, target);
        break;
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (attempt < 4 && (code === "EPERM" || code === "EACCES" || code === "EBUSY")) {
          // Windows can briefly refuse to replace a file another process has open.
          sleepSync(10);
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // temp file may not exist or rename already moved it
    }
    throw error;
  }
}

/** Tiny synchronous sleep; these critical sections are only a few ms long. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Run a short synchronous critical section under a per-name lock file.
 * Stale locks (crashed process) are reclaimed after `staleMs`; if the lock
 * cannot be obtained within `timeoutMs` the work still runs (persistence is
 * best-effort and must never hang the bot).
 */
export function withFileLock<T>(
  lockDir: string,
  name: string,
  work: () => T,
  options: { timeoutMs?: number; staleMs?: number } = {}
): T {
  const lockFile = path.join(lockDir, `${name}.lock`);
  const timeoutMs = options.timeoutMs ?? 1_500;
  const staleMs = options.staleMs ?? 10_000;
  const started = Date.now();
  let acquired = false;
  try {
    fs.mkdirSync(lockDir, { recursive: true });
  } catch {
    // If the directory cannot be created the work below may still fail
    // gracefully; do not throw from the lock helper itself.
  }
  while (!acquired && Date.now() - started <= timeoutMs) {
    try {
      const fd = fs.openSync(lockFile, "wx");
      try {
        fs.writeFileSync(fd, String(process.pid));
      } catch {
        // the lock is still valid without a pid hint
      } finally {
        fs.closeSync(fd);
      }
      acquired = true;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "EEXIST") break;
      try {
        const stat = fs.statSync(lockFile);
        if (Date.now() - stat.mtimeMs > staleMs) {
          try {
            fs.unlinkSync(lockFile);
          } catch {
            // another process removed it first
          }
          continue;
        }
      } catch {
        // lock disappeared between open and stat; retry immediately
        continue;
      }
      sleepSync(5);
    }
  }
  try {
    return work();
  } finally {
    if (acquired) {
      try {
        fs.unlinkSync(lockFile);
      } catch {
        // best effort
      }
    }
  }
}
