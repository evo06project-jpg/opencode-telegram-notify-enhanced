/**
 * opencode-telegram-notify — Telegram message → session reply targets.
 *
 * Completion/failure notifications are sent by the plugin instance that owns
 * the session's directory, while only the poller-lock owner receives Telegram
 * updates. A plain-text reply to such a notification is therefore resolved
 * through a small append-only log in the shared lock directory, so the answer
 * reaches the exact session even when another activation sent the message (or
 * the process restarted since).
 */

import fs from "node:fs";
import path from "node:path";
import type { AppContext } from "./context.ts";
import { withFileLock, writeFileAtomic } from "./storage.ts";

const FILE = "reply-targets.ndjson";
/** Targets older than this are ignored; sessions rarely live longer. */
const MAX_AGE_MS = 14 * 86_400_000;
/** Compact the append-only log once it grows past this size. */
const COMPACT_BYTES = 256 * 1024;
const KEEP_ENTRIES = 400;

interface ReplyTarget {
  /** Telegram message id of the notification. */
  m: number;
  /** Session the message belongs to. */
  s: string;
  /** Written-at timestamp (ms). */
  t: number;
}

function targetFile(ctx: AppContext): string {
  return path.join(ctx.lockDir, FILE);
}

function validEntry(value: unknown): value is ReplyTarget {
  const entry = value as Partial<ReplyTarget> | null;
  return (
    entry !== null &&
    typeof entry === "object" &&
    Number.isInteger(entry.m) &&
    Number(entry.m) > 0 &&
    typeof entry.s === "string" &&
    entry.s !== "" &&
    typeof entry.t === "number"
  );
}

function readEntries(ctx: AppContext): ReplyTarget[] {
  try {
    return fs
      .readFileSync(targetFile(ctx), "utf8")
      .split("\n")
      .map((line) => {
        if (line.trim() === "") return undefined;
        try {
          return JSON.parse(line) as unknown;
        } catch {
          return undefined;
        }
      })
      .filter(validEntry);
  } catch {
    return [];
  }
}

/** Rewrite the log without expired/old entries; best effort. */
function compact(ctx: AppContext, now: number): void {
  const kept = readEntries(ctx)
    .filter((entry) => now - entry.t <= MAX_AGE_MS)
    .slice(-KEEP_ENTRIES);
  const body = kept.map((entry) => JSON.stringify(entry)).join("\n");
  try {
    writeFileAtomic(targetFile(ctx), kept.length > 0 ? `${body}\n` : "");
  } catch {
    // the append below still works; compaction is optional
  }
}

/** Record which session a just-sent notification belongs to. */
export function rememberReplyTarget(
  ctx: AppContext,
  messageId: number | undefined,
  sessionID: string
): void {
  if (messageId === undefined || !Number.isInteger(messageId) || messageId <= 0) return;
  if (sessionID === "") return;
  const now = Date.now();
  try {
    withFileLock(ctx.lockDir, "msgmap", () => {
      try {
        if (fs.statSync(targetFile(ctx)).size > COMPACT_BYTES) compact(ctx, now);
      } catch {
        // no file yet
      }
      const entry: ReplyTarget = { m: messageId, s: sessionID, t: now };
      fs.appendFileSync(targetFile(ctx), `${JSON.stringify(entry)}\n`);
    });
  } catch (error) {
    ctx.logError(`reply target save failed: ${String(error)}`);
  }
}

/** Session that a replied-to notification belongs to (newest write wins). */
export function replyTargetOf(ctx: AppContext, messageId: number | undefined): string | undefined {
  if (messageId === undefined) return undefined;
  const now = Date.now();
  const entries = readEntries(ctx);
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.m !== messageId) continue;
    if (now - entry.t > MAX_AGE_MS) return undefined;
    return entry.s;
  }
  return undefined;
}
