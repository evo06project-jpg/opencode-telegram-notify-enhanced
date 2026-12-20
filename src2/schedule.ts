/**
 * Delayed tasks: a small JSON queue in the shared state directory.
 *
 * The poller owner checks the queue every 30 seconds, creates the session in
 * the chosen project and sends the prompt. Jobs are removed before they run,
 * so a crash cannot fire the same task twice (the worst case is a missed task).
 */

import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { AppContext } from "./context.ts";
import { escapeHtml, truncate } from "./format.ts";
import { t } from "./i18n/index.ts";
import type { V2SessionInfo } from "./types.ts";
import { confirmTaskCreated } from "./taskconfirm.ts";
import { withFileLock, writeFileAtomic } from "./storage.ts";

const FILE = "scheduled.json";

export interface ScheduledJob {
  id: string;
  /** Epoch ms when the task should start. */
  at: number;
  alias: string;
  project: string;
  directory: string;
  text: string;
  agent?: string;
  model?: { id: string; providerID: string; name: string; variant?: string };
  createdAt: number;
  /** Recurring jobs are re-queued at the next occurrence instead of removed. */
  repeat?: RepeatSpec;
}

export type RepeatSpec =
  | { kind: "every"; minutes: number }
  | { kind: "daily"; at: string };

function filePath(lockDir: string): string {
  return path.join(lockDir, FILE);
}

export function loadScheduled(lockDir: string): ScheduledJob[] {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath(lockDir), "utf8")) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((job): job is ScheduledJob => {
      if (!job || typeof job !== "object") return false;
      const item = job as Partial<ScheduledJob>;
      return (
        typeof item.id === "string" &&
        typeof item.at === "number" &&
        typeof item.directory === "string" &&
        typeof item.text === "string" &&
        typeof item.project === "string"
      );
    });
  } catch {
    return [];
  }
}

export function saveScheduled(lockDir: string, jobs: ScheduledJob[]): void {
  try {
    writeFileAtomic(filePath(lockDir), JSON.stringify(jobs, null, 2));
  } catch {
    // best effort
  }
}

export function addScheduled(lockDir: string, job: ScheduledJob): void {
  withFileLock(lockDir, "scheduled", () => {
    saveScheduled(lockDir, [...loadScheduled(lockDir), job]);
  });
}

export function replaceScheduled(lockDir: string, job: ScheduledJob): void {
  withFileLock(lockDir, "scheduled", () => {
    saveScheduled(
      lockDir,
      loadScheduled(lockDir).map((item) => (item.id === job.id ? job : item))
    );
  });
}

/** Next occurrence of a recurring job; `undefined` for one-shot jobs. */
export function nextRunAt(job: ScheduledJob, now = Date.now()): number | undefined {
  if (!job.repeat) return undefined;
  if (job.repeat.kind === "every") {
    const minutes = Math.max(15, Math.min(10_080, Math.round(job.repeat.minutes)));
    return now + minutes * 60_000;
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(job.repeat.at);
  if (!match) return undefined;
  const date = new Date(now);
  date.setHours(Number(match[1]), Number(match[2]), 0, 0);
  let next = date.getTime();
  if (next <= now) next += 86_400_000;
  return next;
}

export function removeScheduled(lockDir: string, id: string): void {
  withFileLock(lockDir, "scheduled", () => {
    saveScheduled(
      lockDir,
      loadScheduled(lockDir).filter((job) => job.id !== id)
    );
  });
}

export function newScheduledJob(input: Omit<ScheduledJob, "id" | "createdAt">): ScheduledJob {
  return {
    ...input,
    id: randomBytes(6).toString("hex"),
    createdAt: Date.now(),
  };
}

/** Localized "14.12, 09:00" label for the queue. */
export function formatWhen(ctx: AppContext, at: number): string {
  const locale: Record<string, string> = { en: "en-GB", it: "it-IT", ru: "ru-RU", zh: "zh-CN" };
  try {
    return new Date(at).toLocaleString(locale[ctx.config.language] ?? "en-GB", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(at).toISOString().slice(0, 16).replace("T", " ");
  }
}

async function runJob(ctx: AppContext, job: ScheduledJob): Promise<void> {
  const lang = ctx.config.language;
  const session = ctx.client.session;
  if (!session?.create || !session.prompt) {
    throw new Error("session.create/session.prompt is not available on this host");
  }
  await ctx.telegram.sendMessage(
    t(lang, "scheduledFired", { project: `<b>${escapeHtml(job.project)}</b>` })
  );
  const created = await session.create({
    title: truncate(job.text.replace(/\s+/g, " ").trim(), 60),
    location: { directory: job.directory },
    ...(job.agent ? { agent: job.agent } : {}),
  });
  const info = ((created as { data?: V2SessionInfo } | undefined)?.data ?? created) as
    | V2SessionInfo
    | undefined;
  const sessionID = info?.id;
  if (!sessionID) throw new Error("session.create returned no session id");
  if (job.model && session.switchModel) {
    await session.switchModel({
      sessionID,
      model: {
        id: job.model.id,
        providerID: job.model.providerID,
        ...(job.model.variant ? { variant: job.model.variant } : {}),
      },
    });
  }
  await session.prompt({ sessionID, text: job.text });
  await confirmTaskCreated(ctx, {
    sessionID,
    alias: job.alias || job.project,
    project: job.project,
    directory: job.directory,
    text: job.text,
    ...(job.agent !== undefined ? { agent: job.agent } : {}),
    ...(job.model !== undefined ? { model: job.model } : {}),
  });
}

/** Jobs a manual "run now" or the scheduler is currently executing. */
const activeJobs = new Set<string>();

/**
 * Run one queued job immediately. One-shot jobs are removed first; recurring
 * jobs are advanced to their next occurrence so the schedule stays intact.
 * Returns `"busy"` when the same job is already running; throws on host errors.
 */
export async function runScheduledNow(
  ctx: AppContext,
  id: string
): Promise<"ok" | "missing" | "busy"> {
  if (activeJobs.has(id)) return "busy";
  const job = withFileLock(ctx.lockDir, "scheduled", (): ScheduledJob | "missing" | "busy" => {
    if (activeJobs.has(id)) return "busy";
    const jobs = loadScheduled(ctx.lockDir);
    const found = jobs.find((item) => item.id === id);
    if (!found) return "missing";
    if (found.repeat) {
      const next = nextRunAt(found, Date.now());
      saveScheduled(
        ctx.lockDir,
        next !== undefined
          ? jobs.map((item) => (item.id === found.id ? { ...found, at: next } : item))
          : jobs.filter((item) => item.id !== found.id)
      );
    } else {
      saveScheduled(
        ctx.lockDir,
        jobs.filter((item) => item.id !== found.id)
      );
    }
    activeJobs.add(found.id);
    return found;
  });
  if (job === "busy" || job === "missing") return job;
  try {
    await runJob(ctx, job);
    return "ok";
  } finally {
    activeJobs.delete(job.id);
  }
}

/**
 * Start the queue timer. Only the activation that owns the Telegram poller
 * fires jobs; every other instance mirrors the same file but stays idle.
 */
export function startScheduler(ctx: AppContext, lockDir: string): () => void {
  let stopped = false;
  let running = false;

  const tick = async (): Promise<void> => {
    if (stopped || running || !ctx.interactive) return;
    const now = Date.now();
    const jobs = loadScheduled(lockDir);
    const due = jobs.filter((job) => job.at <= now);
    if (due.length === 0) return;
    running = true;
    try {
      // Re-check the queue before each job: while we awaited the previous run,
      // another due job may have been run manually, snoozed or deleted, and a
      // stale `due` snapshot must not fire it twice.
      for (const planned of due) {
        if (stopped || !ctx.interactive) break;
        const job = withFileLock(lockDir, "scheduled", (): ScheduledJob | undefined => {
          if (activeJobs.has(planned.id)) return undefined;
          const jobs = loadScheduled(lockDir);
          const current = jobs.find((item) => item.id === planned.id);
          if (!current || current.at !== planned.at || current.at > now) return undefined;
          if (current.repeat) {
            const next = nextRunAt(current, now);
            saveScheduled(
              lockDir,
              next !== undefined
                ? jobs.map((item) => (item.id === current.id ? { ...current, at: next } : item))
                : jobs.filter((item) => item.id !== current.id)
            );
          } else {
            saveScheduled(
              lockDir,
              jobs.filter((item) => item.id !== current.id)
            );
          }
          activeJobs.add(current.id);
          return current;
        });
        if (!job) continue;
        try {
          await runJob(ctx, job);
        } catch (error) {
          ctx.logError(`scheduled task ${job.id} failed: ${String(error)}`);
          await ctx.telegram
            .sendMessage(
              t(ctx.config.language, "commandFailed", {
                error: escapeHtml(truncate(String(error), 200)),
              })
            )
            .catch(() => {});
        } finally {
          activeJobs.delete(job.id);
        }
      }
      // Drop ancient leftovers that never fired (clock jumps, corrupt queue).
      withFileLock(lockDir, "scheduled", () => {
        const current = loadScheduled(lockDir);
        const rest = current.filter((job) => job.at > now - 7 * 86_400_000);
        if (rest.length !== current.length) saveScheduled(lockDir, rest);
      });
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void tick(), 30_000);
  (timer as unknown as { unref?: () => void }).unref?.();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
