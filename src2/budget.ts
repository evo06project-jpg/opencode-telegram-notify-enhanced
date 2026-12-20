/**
 * Cost warnings with a tiny persisted dedupe store.
 *
 * A session alert fires once per session (until the process starts a new day
 * for the daily one); the daily alert fires once per local calendar day.
 */

import fs from "node:fs";
import path from "node:path";
import type { AppContext } from "./context.ts";
import { escapeHtml, formatCost } from "./format.ts";
import { t } from "./i18n/index.ts";
import { withFileLock, writeFileAtomic } from "./storage.ts";

const FILE = "budget-alerts.json";

/** Percent-of-budget warnings already sent today. 101 means "forecast". */
const LEVELS = [50, 80] as const;
const FORECAST = 101;

interface BudgetState {
  sessions: Record<string, number>;
  day?: string;
  levels?: { day: string; sent: number[] };
}

function read(lockDir: string): BudgetState {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(lockDir, FILE), "utf8")) as BudgetState;
    const levels =
      raw?.levels && typeof raw.levels === "object" && Array.isArray(raw.levels.sent)
        ? {
            day: typeof raw.levels.day === "string" ? raw.levels.day : "",
            sent: raw.levels.sent.filter((n) => typeof n === "number"),
          }
        : undefined;
    return {
      sessions: raw?.sessions && typeof raw.sessions === "object" ? raw.sessions : {},
      day: typeof raw?.day === "string" ? raw.day : undefined,
      ...(levels ? { levels } : {}),
    };
  } catch {
    return { sessions: {} };
  }
}

function write(lockDir: string, state: BudgetState): void {
  try {
    writeFileAtomic(path.join(lockDir, FILE), JSON.stringify(state));
  } catch {
    // best effort
  }
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

/** Alert when one session's cumulative cost crosses the configured limit. */
export async function checkSessionBudget(
  ctx: AppContext,
  sessionID: string,
  cost: number,
  title: string
): Promise<void> {
  const limit = ctx.config.budget.sessionUsd;
  if (limit <= 0 || !Number.isFinite(cost) || cost < limit) return;
  const firstAlert = withFileLock(ctx.lockDir, "budget", () => {
    const state = read(ctx.lockDir);
    if (state.sessions[sessionID] !== undefined) return false;
    state.sessions[sessionID] = Date.now();
    // Keep the dedupe map bounded: drop entries older than 30 days.
    for (const [id, at] of Object.entries(state.sessions)) {
      if (Date.now() - at > 30 * 86_400_000) delete state.sessions[id];
    }
    write(ctx.lockDir, state);
    return true;
  });
  if (!firstAlert) return;
  await ctx.telegram.sendMessage(
    t(ctx.config.language, "budgetSessionAlert", {
      cost: formatCost(cost),
      limit: formatCost(limit),
      session: `<b>${escapeHtml(title)}</b>`,
    })
  );
}

/** Alert once per day when the daily total crosses the configured limit. */
export async function checkDailyBudget(ctx: AppContext, total: number): Promise<void> {
  const limit = ctx.config.budget.dailyUsd;
  if (limit <= 0 || !Number.isFinite(total) || total < limit) return;
  const day = today();
  const firstAlert = withFileLock(ctx.lockDir, "budget", () => {
    const state = read(ctx.lockDir);
    if (state.day === day) return false;
    state.day = day;
    write(ctx.lockDir, state);
    return true;
  });
  if (!firstAlert) return;
  await ctx.telegram.sendMessage(
    t(ctx.config.language, "budgetDailyAlert", {
      cost: formatCost(total),
      limit: formatCost(limit),
    })
  );
}

/**
 * Early warnings: 50% and 80% of the daily budget, plus a single forecast
 * alert when the current pace is heading over the limit. At most one message
 * per call, so a burst of completions cannot spam the chat.
 */
export async function checkDailyThresholds(
  ctx: AppContext,
  spent: number,
  projected?: number
): Promise<void> {
  const limit = ctx.config.budget.dailyUsd;
  if (limit <= 0 || !Number.isFinite(spent) || spent < 0) return;
  const day = today();
  const planned = withFileLock(ctx.lockDir, "budget", (): number | undefined => {
    const state = read(ctx.lockDir);
    const sent = state.levels?.day === day ? [...state.levels.sent] : [];
    const percent = Math.floor((spent / limit) * 100);

    let level: number | undefined;
    for (const candidate of LEVELS) {
      if (percent >= candidate && percent < 100 && !sent.includes(candidate)) level = candidate;
    }
    const forecast =
      level === undefined &&
      projected !== undefined &&
      Number.isFinite(projected) &&
      projected >= limit &&
      spent < limit &&
      !sent.includes(FORECAST);
    if (level === undefined && !forecast) return undefined;

    sent.push(level ?? FORECAST);
    state.levels = { day, sent };
    write(ctx.lockDir, state);
    return level ?? FORECAST;
  });
  if (planned === undefined) return;

  if (planned !== FORECAST) {
    await ctx.telegram.sendMessage(
      t(ctx.config.language, "budgetThresholdAlert", {
        percent: String(planned),
        cost: formatCost(spent),
        limit: formatCost(limit),
      })
    );
    return;
  }
  await ctx.telegram.sendMessage(
    t(ctx.config.language, "budgetForecastAlert", {
      cost: formatCost(projected ?? 0),
      limit: formatCost(limit),
    })
  );
}
