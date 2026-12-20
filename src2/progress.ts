/**
 * Live progress message, "typing…" hint and heartbeat.
 *
 * The poller owner keeps one editable "working" message per running task in
 * the root project. It appears only after `progress.afterMs`, refreshes every
 * `progress.everyMs`, and is deleted when the task ends — the regular
 * completion notification stays the final word. The same timer writes
 * `heartbeat.json`, which the external watchdog script reads.
 *
 * Running state includes subagents: while the model waits for a `task` tool
 * the parent has no busy timestamp of its own, so a naive check would hide the
 * progress message and the chat would look inactive.
 */

import fs from "node:fs";
import path from "node:path";
import type { AppContext } from "./context.ts";
import { formatProgress } from "./format.ts";
import { t } from "./i18n/index.ts";
import { rememberReplyTarget } from "./msgmap.ts";
import { writeFileAtomic } from "./storage.ts";
import { activeSessionIDs, listAllSessions, runningSessionView } from "./sessions.ts";

interface ProgressEntry {
  messageId: number;
  startedAt: number;
  lastEdit: number;
  cost: number;
}

const HEARTBEAT_FILE = "heartbeat.json";
const TICK_MS = 15_000;
const TYPING_MS = 4_000;
/** How long a heartbeat stays trustworthy without a refresh. */
const HEARTBEAT_FRESH_MS = 30_000;
/** How long the last scan may back the typing hint (one tick + slack). */
const TYPING_FRESH_MS = 25_000;

function writeHeartbeat(lockDir: string, interactive: boolean): void {
  try {
    fs.mkdirSync(lockDir, { recursive: true });
    const target = path.join(lockDir, HEARTBEAT_FILE);
    if (!interactive) {
      // Several plugin activations share one process and each starts a progress
      // timer. A standby must not overwrite the live poller's fresh `true` with
      // `false`, or the watchdog would think the bot went deaf. Only replace a
      // stale heartbeat; the owner's next tick refreshes it anyway.
      try {
        const current = JSON.parse(fs.readFileSync(target, "utf8")) as {
          at?: unknown;
          interactive?: unknown;
        };
        if (
          current.interactive === true &&
          typeof current.at === "number" &&
          Date.now() - current.at < HEARTBEAT_FRESH_MS
        ) {
          return;
        }
      } catch {
        // missing/corrupt file: write our own state
      }
    }
    writeFileAtomic(
      target,
      JSON.stringify({ at: Date.now(), pid: process.pid, interactive })
    );
  } catch {
    // best effort
  }
}

export function startProgress(ctx: AppContext): () => void {
  const lang = ctx.config.language;
  const entries = new Map<string, ProgressEntry>();
  let stopped = false;
  let busy = false;
  let inFlight: Promise<void> | undefined;
  /** Result of the latest scan, reused by the more frequent typing timer. */
  let runningCount = 0;
  let runningAt = 0;

  const cleanup = async (): Promise<void> => {
    const ids = [...entries.values()].map((entry) => entry.messageId);
    entries.clear();
    await Promise.allSettled(ids.map((id) => ctx.telegram.deleteMessage(id)));
  };

  const tick = async (): Promise<void> => {
    if (stopped || busy) return;
    busy = true;
    try {
      writeHeartbeat(ctx.lockDir, ctx.interactive);
      if (!ctx.interactive) {
        // Another instance took over the poller: remove any progress messages
        // we posted while we still owned it, then stay quiet.
        runningCount = 0;
        await cleanup();
        return;
      }
      const sessions = await listAllSessions(ctx);
      if (stopped) return;
      const active = await activeSessionIDs(ctx);
      if (stopped) return;
      const view = runningSessionView(sessions, active);
      runningCount = view.running.size;
      runningAt = Date.now();
      const cfg = ctx.config.progress;
      if (!cfg.enabled || ctx.silenced) {
        if (entries.size > 0) await cleanup();
        return;
      }
      const running = sessions.filter(
        (session) =>
          typeof session.id === "string" &&
          !session.parentID &&
          view.running.has(session.id)
      );
      const live = new Set(running.map((session) => session.id));
      const now = Date.now();

      for (const session of running) {
        if (stopped || !ctx.interactive) return;
        const title = session.title ?? session.id;
        const children = view.children.get(session.id) ?? [];
        const subagents = {
          count: children.length,
          cost: children.reduce((sum, child) => sum + Math.max(0, child.cost ?? 0), 0),
        };
        const cost =
          Math.max(0, session.cost ?? 0) + subagents.cost;
        let entry = entries.get(session.id);
        const startedAt = entry?.startedAt ?? (session.time?.busy || now);
        if (now - startedAt < cfg.afterMs) continue;
        if (!entry) {
          const messageId = await ctx.telegram.sendMessage(
            formatProgress(lang, title, ctx.project, startedAt, cost, subagents),
            {
              silent: true,
              buttons: [
                [
                  {
                    text: t(lang, "abortYes"),
                    callback_data: `abort:${session.id}`,
                  },
                ],
              ],
            }
          );
          if (messageId === undefined) continue;
          if (stopped || !ctx.interactive) {
            // Stopped or lost ownership while the message was in flight; do
            // not leave an orphaned "working" card behind.
            await ctx.telegram.deleteMessage(messageId);
            return;
          }
          // Replying to the live progress message also continues this session.
          rememberReplyTarget(ctx, messageId, session.id);
          entry = { messageId, startedAt, lastEdit: now, cost };
          entries.set(session.id, entry);
        } else if (now - entry.lastEdit >= cfg.everyMs) {
          if (stopped || !ctx.interactive) return;
          entry.lastEdit = now;
          entry.cost = cost;
          try {
            await ctx.telegram.editMessageText(
              entry.messageId,
              formatProgress(lang, title, ctx.project, startedAt, cost, subagents),
              {
                buttons: [
                  [
                    {
                      text: t(lang, "abortYes"),
                      callback_data: `abort:${session.id}`,
                    },
                  ],
                ],
              }
            );
          } catch (error) {
            ctx.logError(`progress edit failed: ${String(error)}`);
          }
        }
      }

      // The task is over (or gone): remove its progress message.
      for (const [sessionID, entry] of entries) {
        if (stopped) return;
        if (live.has(sessionID)) continue;
        entries.delete(sessionID);
        await ctx.telegram.deleteMessage(entry.messageId);
      }
    } catch (error) {
      ctx.logError(`progress tick failed: ${String(error)}`);
    } finally {
      busy = false;
    }
  };

  const runTick = (): Promise<void> => {
    if (stopped || busy) return Promise.resolve();
    let run: Promise<void>;
    run = tick().finally(() => {
      if (inFlight === run) inFlight = undefined;
    });
    inFlight = run;
    return run;
  };

  // Telegram clears "typing…" after ~5 s, so it must be refreshed faster than
  // the scan. Reuse the scan result instead of hitting the host every 4 s.
  const typing = setInterval(() => {
    if (stopped || !ctx.interactive || ctx.silenced) return;
    if (runningCount === 0 || Date.now() - runningAt > TYPING_FRESH_MS) return;
    void ctx.telegram.sendChatAction("typing").catch(() => undefined);
  }, TYPING_MS);

  const timer = setInterval(() => void runTick(), TICK_MS);
  (timer as unknown as { unref?: () => void }).unref?.();
  (typing as unknown as { unref?: () => void }).unref?.();
  void runTick();

  return () => {
    stopped = true;
    clearInterval(timer);
    clearInterval(typing);
    // Let an in-flight tick finish (it re-checks `stopped` after every await)
    // before deleting the progress messages it may have just created.
    const pending = inFlight;
    void (async () => {
      if (pending) {
        try {
          await pending;
        } catch {
          // tick already logs its own failures
        }
      }
      await cleanup();
    })();
  };
}
