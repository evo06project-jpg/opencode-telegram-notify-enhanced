/**
 * Runtime settings changed from the chat menu.
 *
 * They live in the shared state directory so they survive plugin reloads and
 * are visible to every activation that uses the same bot token. Config file
 * values stay the defaults; the menu only overrides individual fields.
 */

import fs from "node:fs";
import path from "node:path";
import type {
  AppConfig,
  BudgetConfig,
  ContextConfig,
  DeliveryMode,
  DigestConfig,
  EventsConfig,
  Language,
  ProgressConfig,
  TtsConfig,
} from "./config.ts";
import { withFileLock, writeFileAtomic } from "./storage.ts";

const SETTINGS_FILE = "settings.json";
const EVENT_KEYS = ["permission", "question", "idle", "error", "usage"] as const;
const LANGUAGES: readonly Language[] = ["en", "ru", "it", "zh"];

/** Last task, used by "repeat the last task". */
export interface LastTask {
  alias: string;
  project: string;
  directory: string;
  text: string;
  agent?: string;
  model?: { id: string; providerID: string; name: string; variant?: string };
  at: number;
}

/** How a prompt to an already-running session is admitted. */
export type { DeliveryMode };

/** Saved reusable task template. */
export interface TaskTemplate extends LastTask {
  id: string;
  name: string;
}

/** Highest spend ever observed for one local calendar day. */
export interface DaySpend {
  cost: number;
  sessions: number;
}

export interface RuntimeSettings {
  events?: Partial<EventsConfig>;
  budget?: Partial<BudgetConfig>;
  digest?: Partial<DigestConfig>;
  progress?: Partial<ProgressConfig>;
  context?: Partial<ContextConfig>;
  tts?: Partial<Pick<TtsConfig, "enabled" | "auto" | "digest" | "voice">>;
  /** Daily window when lifecycle notifications stay quiet ("HH:MM"). */
  quiet?: { start: string; end: string };
  language?: Language;
  idleCooldownMs?: number;
  /** Delivery mode for prompts sent to a running session (default steer). */
  delivery?: DeliveryMode;
  /** Reusable tasks saved from the task confirmation message. */
  templates?: TaskTemplate[];
  /** Expiry timestamps (epoch ms) keyed by `s:<sessionID>` or `d:<dirKey>`. */
  mutes?: Record<string, number>;
  lastTask?: LastTask;
  /** Local-day spend high-water marks (`YYYY-MM-DD`), never lowered. */
  history?: Record<string, DaySpend>;
  /** Optional pinned "live status" card in the bound chat. */
  live?: {
    enabled?: boolean;
    /** Telegram message id of the pinned card, reused across reloads. */
    messageId?: number;
    /** Latest lifecycle outcome shown on the card. */
    last?: { title?: string; at: number; ok: boolean };
  };
}

function filePath(lockDir: string): string {
  return path.join(lockDir, SETTINGS_FILE);
}

function finiteNumber(value: unknown, min: number, max: number): number | undefined {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
}

function bool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function validTaskLike(value: unknown): LastTask | undefined {
  const task = value as Partial<LastTask> | null;
  if (!task || typeof task !== "object") return undefined;
  if (
    typeof task.alias !== "string" ||
    typeof task.project !== "string" ||
    typeof task.directory !== "string" ||
    typeof task.text !== "string" ||
    typeof task.at !== "number"
  ) {
    return undefined;
  }
  return {
    alias: task.alias,
    project: task.project,
    directory: task.directory,
    text: task.text,
    ...(typeof task.agent === "string" ? { agent: task.agent } : {}),
    ...(task.model &&
    typeof task.model.id === "string" &&
    typeof task.model.providerID === "string"
      ? {
          model: {
            id: task.model.id,
            providerID: task.model.providerID,
            name: typeof task.model.name === "string" ? task.model.name : task.model.id,
            ...(typeof task.model.variant === "string" && task.model.variant
              ? { variant: task.model.variant }
              : {}),
          },
        }
      : {}),
    at: task.at,
  };
}

function validLastTask(value: unknown): LastTask | undefined {
  return validTaskLike(value);
}

function validTemplates(value: unknown): TaskTemplate[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: TaskTemplate[] = [];
  for (const raw of value) {
    const base = validTaskLike(raw);
    const item = raw as Partial<TaskTemplate> | null;
    if (!base || !item || typeof item.id !== "string" || typeof item.name !== "string") continue;
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(item.id) || item.name.trim() === "") continue;
    out.push({ id: item.id, name: item.name.slice(0, 60), ...base });
    if (out.length >= 50) break;
  }
  return out;
}

export function loadRuntimeSettings(lockDir: string): RuntimeSettings {
  let raw: RuntimeSettings;
  try {
    raw = JSON.parse(fs.readFileSync(filePath(lockDir), "utf8")) as RuntimeSettings;
  } catch {
    return {};
  }
  if (!raw || typeof raw !== "object") return {};
  const out: RuntimeSettings = {};

  const events: Partial<EventsConfig> = {};
  for (const key of EVENT_KEYS) {
    const value = bool(raw.events?.[key]);
    if (value !== undefined) events[key] = value;
  }
  if (Object.keys(events).length > 0) out.events = events;

  if (raw.budget && typeof raw.budget === "object") {
    const budget: Partial<BudgetConfig> = {};
    const sessionUsd = finiteNumber(raw.budget.sessionUsd, 0, 1_000_000);
    const dailyUsd = finiteNumber(raw.budget.dailyUsd, 0, 1_000_000);
    if (sessionUsd !== undefined) budget.sessionUsd = sessionUsd;
    if (dailyUsd !== undefined) budget.dailyUsd = dailyUsd;
    if (Object.keys(budget).length > 0) out.budget = budget;
  }

  if (raw.digest && typeof raw.digest === "object") {
    const digest: Partial<DigestConfig> = {};
    if (bool(raw.digest.enabled) !== undefined) digest.enabled = bool(raw.digest.enabled);
    if (bool(raw.digest.weekly) !== undefined) digest.weekly = bool(raw.digest.weekly);
    if (typeof raw.digest.at === "string" && /^\d{2}:\d{2}$/.test(raw.digest.at)) {
      digest.at = raw.digest.at;
    }
    if (Object.keys(digest).length > 0) out.digest = digest;
  }

  if (raw.progress && typeof raw.progress === "object") {
    const progress: Partial<ProgressConfig> = {};
    if (bool(raw.progress.enabled) !== undefined) progress.enabled = bool(raw.progress.enabled);
    const afterMs = finiteNumber(raw.progress.afterMs, 5_000, 3_600_000);
    const everyMs = finiteNumber(raw.progress.everyMs, 10_000, 3_600_000);
    if (afterMs !== undefined) progress.afterMs = afterMs;
    if (everyMs !== undefined) progress.everyMs = everyMs;
    if (Object.keys(progress).length > 0) out.progress = progress;
  }

  if (raw.tts && typeof raw.tts === "object") {
    const tts: Partial<Pick<TtsConfig, "enabled" | "auto" | "digest" | "voice">> = {};
    if (bool(raw.tts.enabled) !== undefined) tts.enabled = bool(raw.tts.enabled);
    if (bool(raw.tts.auto) !== undefined) tts.auto = bool(raw.tts.auto);
    if (bool(raw.tts.digest) !== undefined) tts.digest = bool(raw.tts.digest);
    if (typeof raw.tts.voice === "string" && raw.tts.voice.trim() !== "") {
      tts.voice = raw.tts.voice.trim();
    }
    if (Object.keys(tts).length > 0) out.tts = tts;
  }

  if (raw.context && typeof raw.context === "object") {
    const context: Partial<ContextConfig> = {};
    const percent = finiteNumber(raw.context.autoCompactPercent, 0, 95);
    if (percent !== undefined) context.autoCompactPercent = Math.round(percent);
    if (Object.keys(context).length > 0) out.context = context;
  }

  if (raw.quiet && typeof raw.quiet === "object") {
    const start = raw.quiet.start;
    const end = raw.quiet.end;
    if (
      typeof start === "string" &&
      typeof end === "string" &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(start) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(end)
    ) {
      out.quiet = { start, end };
    }
  }

  if (typeof raw.language === "string" && LANGUAGES.includes(raw.language as Language)) {
    out.language = raw.language as Language;
  }
  const cooldown = finiteNumber(raw.idleCooldownMs, 0, 86_400_000);
  if (cooldown !== undefined) out.idleCooldownMs = cooldown;
  if (raw.delivery === "steer" || raw.delivery === "queue") out.delivery = raw.delivery;
  const templates = validTemplates(raw.templates);
  if (templates && templates.length > 0) out.templates = templates;

  if (raw.mutes && typeof raw.mutes === "object") {
    const now = Date.now();
    const mutes: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw.mutes)) {
      if (typeof value === "number" && value > now) mutes[key] = value;
    }
    if (Object.keys(mutes).length > 0) out.mutes = mutes;
  }

  const lastTask = validLastTask(raw.lastTask);
  if (lastTask) out.lastTask = lastTask;

  if (raw.history && typeof raw.history === "object") {
    const history: Record<string, DaySpend> = {};
    for (const [day, value] of Object.entries(raw.history)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const entry = value as Partial<DaySpend> | null;
      const cost = finiteNumber(entry?.cost, 0, 1_000_000_000);
      if (cost === undefined) continue;
      const sessions = finiteNumber(entry?.sessions, 0, 1_000_000);
      history[day] = { cost, sessions: Math.round(sessions ?? 0) };
    }
    if (Object.keys(history).length > 0) out.history = history;
  }

  if (raw.live && typeof raw.live === "object") {
    const live: NonNullable<RuntimeSettings["live"]> = {};
    if (bool(raw.live.enabled) !== undefined) live.enabled = bool(raw.live.enabled);
    const messageId = finiteNumber(raw.live.messageId, 1, Number.MAX_SAFE_INTEGER);
    if (messageId !== undefined) live.messageId = Math.round(messageId);
    const last = raw.live.last as
      | { title?: unknown; at?: unknown; ok?: unknown }
      | null
      | undefined;
    if (last && typeof last === "object" && typeof last.at === "number") {
      live.last = {
        ...(typeof last.title === "string" && last.title !== "" ? { title: last.title } : {}),
        at: last.at,
        ok: last.ok !== false,
      };
    }
    if (Object.keys(live).length > 0) out.live = live;
  }

  return out;
}

export function saveRuntimeSettings(lockDir: string, settings: RuntimeSettings): void {
  try {
    writeFileAtomic(filePath(lockDir), JSON.stringify(settings, null, 2));
  } catch {
    // best effort: a failed save only means the change is not persisted
  }
}

/** Merge one patch into the persisted settings and save the result. */
export function updateRuntimeSettings(
  lockDir: string,
  patch: Partial<RuntimeSettings>
): RuntimeSettings {
  return withFileLock(lockDir, "settings", () => {
    const current = loadRuntimeSettings(lockDir);
    const merged: RuntimeSettings = {
      ...current,
      ...patch,
      events: { ...current.events, ...patch.events },
      budget: { ...current.budget, ...patch.budget },
      digest: { ...current.digest, ...patch.digest },
      progress: { ...current.progress, ...patch.progress },
      context: { ...current.context, ...patch.context },
      tts: { ...current.tts, ...patch.tts },
      mutes: { ...current.mutes, ...patch.mutes },
      history: { ...current.history, ...patch.history },
    };
    if (patch.lastTask !== undefined) merged.lastTask = patch.lastTask;
    saveRuntimeSettings(lockDir, merged);
    return merged;
  });
}

/** Apply persisted event toggles on top of the parsed config. */
export function applyRuntimeSettings(
  lockDir: string,
  events: EventsConfig
): EventsConfig {
  const saved = loadRuntimeSettings(lockDir).events;
  return saved ? { ...events, ...saved } : events;
}

/** Apply every persisted override (events, budget, digest, language, …). */
export function applyRuntimeConfig(lockDir: string, config: AppConfig): void {
  const saved = loadRuntimeSettings(lockDir);
  if (saved.events) config.events = { ...config.events, ...saved.events };
  if (saved.budget) config.budget = { ...config.budget, ...saved.budget };
  if (saved.digest) config.digest = { ...config.digest, ...saved.digest };
  if (saved.progress) config.progress = { ...config.progress, ...saved.progress };
  if (saved.context) config.context = { ...config.context, ...saved.context };
  if (saved.tts) config.tts = { ...config.tts, ...saved.tts };
  if (saved.language) config.language = saved.language;
  if (saved.idleCooldownMs !== undefined) config.idleCooldownMs = saved.idleCooldownMs;
  if (saved.delivery) config.delivery = saved.delivery;
}

/* --------------------------------- mutes --------------------------------- */

export function sessionMuteKey(sessionID: string): string {
  return `s:${sessionID}`;
}

export function projectMuteKey(directory: string): string {
  return `d:${directory.replace(/\\/g, "/").toLowerCase()}`;
}

/** Whether any of the given mute keys is still active. */
export function mutedBy(lockDir: string, keys: string[]): number | undefined {
  const mutes = loadRuntimeSettings(lockDir).mutes;
  if (!mutes) return undefined;
  const now = Date.now();
  let until: number | undefined;
  for (const key of keys) {
    const value = mutes[key];
    if (typeof value === "number" && value > now) {
      until = until === undefined ? value : Math.max(until, value);
    }
  }
  return until;
}

/**
 * Whether the configured quiet window is active right now. Handles windows
 * that cross midnight (22:00–08:00) and treats start === end as disabled.
 */
export function quietActive(lockDir: string, now = Date.now()): boolean {
  const quiet = loadRuntimeSettings(lockDir).quiet;
  if (!quiet) return false;
  const parse = (value: string): number => {
    const [h, m] = value.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const start = parse(quiet.start);
  const end = parse(quiet.end);
  if (start === end) return false;
  const date = new Date(now);
  const minutes = date.getHours() * 60 + date.getMinutes();
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export function addMute(lockDir: string, key: string, until: number): void {
  updateRuntimeSettings(lockDir, { mutes: { [key]: until } });
}

export function clearMute(lockDir: string, key: string): void {
  withFileLock(lockDir, "settings", () => {
    const current = loadRuntimeSettings(lockDir);
    const mutes = { ...current.mutes };
    delete mutes[key];
    saveRuntimeSettings(lockDir, { ...current, mutes });
  });
}

/* ------------------------------- spend history ------------------------------ */

/** Local calendar day as `YYYY-MM-DD` (the key used by `history`). */
export function localDayKey(now = Date.now()): string {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

/**
 * Store the day's spend, never lowering a previously seen value. That makes
 * deleted or archived sessions keep contributing to the all-time total.
 */
export function recordDaily(
  lockDir: string,
  day: string,
  cost: number,
  sessions: number
): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  if (!Number.isFinite(cost) || cost < 0) return;
  withFileLock(lockDir, "settings", () => {
    const current = loadRuntimeSettings(lockDir);
    const previous = current.history?.[day];
    const nextCost = Math.max(previous?.cost ?? 0, cost);
    const nextSessions = Math.max(previous?.sessions ?? 0, Math.round(sessions));
    if (previous && previous.cost === nextCost && previous.sessions === nextSessions) return;

    const cutoff = localDayKey(Date.now() - 400 * 86_400_000);
    const history: Record<string, DaySpend> = {};
    for (const [key, value] of Object.entries(current.history ?? {})) {
      if (key >= cutoff && key !== day) history[key] = value;
    }
    history[day] = { cost: nextCost, sessions: nextSessions };
    saveRuntimeSettings(lockDir, { ...current, history });
  });
}

/** Sum of the stored per-day high-water marks. */
export function lifetimeTotals(lockDir: string): {
  cost: number;
  sessions: number;
  days: number;
} {
  const history = loadRuntimeSettings(lockDir).history ?? {};
  let cost = 0;
  let sessions = 0;
  let days = 0;
  for (const value of Object.values(history)) {
    cost += value.cost;
    sessions += value.sessions;
    if (value.cost > 0) days += 1;
  }
  return { cost, sessions, days };
}

/** "14.12 09:00" style label for a mute expiry. */
export function formatMuteUntil(until: number, language: Language): string {
  const locale: Record<string, string> = { en: "en-GB", it: "it-IT", ru: "ru-RU", zh: "zh-CN" };
  try {
    return new Date(until).toLocaleString(locale[language] ?? "en-GB", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(until).toISOString().slice(0, 16).replace("T", " ");
  }
}
