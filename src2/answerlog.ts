/**
 * opencode-telegram-notify — which question forms were answered from Telegram.
 *
 * Tapping a question button answers the form through the poller, which then
 * writes the final text into the Telegram message ("answered via Telegram" /
 * "skipped"). The `form.replied` / `form.cancelled` event that follows is
 * handled by the plugin instance that owns the session's directory, possibly a
 * different activation, and must not overwrite that text with the "answered in
 * OpenCode" wording. A small shared log in the lock directory tells the event
 * handler that the answer came from the chat.
 */

import fs from "node:fs";
import path from "node:path";
import type { AppContext } from "./context.ts";

const FILE = "telegram-answers.ndjson";
/** Forms are short-lived; a day is more than enough to cover a late event. */
const MAX_AGE_MS = 86_400_000;
const COMPACT_BYTES = 64 * 1024;
const KEEP_ENTRIES = 300;

interface AnswerMark {
  /** Form id answered from the chat. */
  f: string;
  /** Written-at timestamp (ms). */
  t: number;
}

function markFile(ctx: AppContext): string {
  return path.join(ctx.lockDir, FILE);
}

function validMark(value: unknown): value is AnswerMark {
  const mark = value as Partial<AnswerMark> | null;
  return (
    mark !== null &&
    typeof mark === "object" &&
    typeof mark.f === "string" &&
    mark.f !== "" &&
    typeof mark.t === "number"
  );
}

function readMarks(ctx: AppContext): AnswerMark[] {
  try {
    return fs
      .readFileSync(markFile(ctx), "utf8")
      .split("\n")
      .map((line) => {
        if (line.trim() === "") return undefined;
        try {
          return JSON.parse(line) as unknown;
        } catch {
          return undefined;
        }
      })
      .filter(validMark);
  } catch {
    return [];
  }
}

/** Rewrite the log without expired/old marks; best effort. */
function compact(ctx: AppContext, now: number): void {
  const kept = readMarks(ctx)
    .filter((mark) => now - mark.t <= MAX_AGE_MS)
    .slice(-KEEP_ENTRIES);
  const body = kept.map((mark) => JSON.stringify(mark)).join("\n");
  try {
    fs.writeFileSync(markFile(ctx), kept.length > 0 ? `${body}\n` : "");
  } catch {
    // the append below still works; compaction is optional
  }
}

/** Record that a form was answered by tapping a Telegram button. */
export function rememberTelegramAnswer(ctx: AppContext, formID: string): void {
  if (formID === "") return;
  const now = Date.now();
  try {
    fs.mkdirSync(ctx.lockDir, { recursive: true });
    try {
      if (fs.statSync(markFile(ctx)).size > COMPACT_BYTES) compact(ctx, now);
    } catch {
      // no file yet
    }
    fs.appendFileSync(markFile(ctx), `${JSON.stringify({ f: formID, t: now })}\n`);
  } catch (error) {
    ctx.logError(`telegram answer save failed: ${String(error)}`);
  }
}

/** Whether this form was settled from the chat (newest mark wins). */
export function answeredViaTelegram(ctx: AppContext, formID: string): boolean {
  const now = Date.now();
  const marks = readMarks(ctx);
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = marks[i];
    if (mark.f !== formID) continue;
    return now - mark.t <= MAX_AGE_MS;
  }
  return false;
}
