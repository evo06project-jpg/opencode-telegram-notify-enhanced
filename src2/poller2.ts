/**
 * opencode-telegram-notify — Telegram poller.
 *
 * Exactly one activation per bot token on the host (guaranteed by the poller
 * lock, which lives in a directory namespaced by a hash of the token) long-polls
 * getUpdates and routes:
 *   - inline button presses → permission decisions (tap-only, never auto);
 *   - chat commands (/start /help /status /setup /stop).
 *
 * Only the bound chat is served; unknown chats are ignored. Plain text is
 * ignored unless it is a Telegram reply to a notification, in which case it is
 * delivered into that notification's session.
 *
 * State persistence: the last processed update_id and the /stop silence flag
 * are stored in poller.offset.json next to the poller lock. Both survive
 * process restarts and, because the directory is shared per token, propagate
 * to the other activations of the same bot (standby instances mirror the
 * silence flag). A process-level dedupe set (Symbol.for) additionally guards
 * against redelivery within the same process lifetime.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AppContext, FormChoice, PendingForm } from "./context.ts";
import {
  isInvalidAnswerError,
  isSettledError,
  logReplyError,
  replyPermission,
  replyQuestion,
  sessionInfo,
} from "./context.ts";
import { rememberTelegramAnswer } from "./answerlog.ts";
import {
  compactTokens,
  escapeHtml,
  formatCost,
  formatElapsed,
  truncate,
  truncateHtml,
} from "./format.ts";
import { decisionLabel, t, type MessageKey } from "./i18n/index.ts";
import { openPollerLock } from "./lock.ts";
import { rememberReplyTarget, replyTargetOf } from "./msgmap.ts";
import {
  activeSession,
  activeSessionIDs,
  collectHours,
  collectStats,
  collectTimeline,
  compactSession,
  deleteSession,
  dirKey,
  estimateContext,
  forkSession,
  formatDigest,
  formatStats,
  lastAssistantText,
  lastUserText,
  listAllSessions,
  listProjects,
  localMidnight,
  modelContextLimit,
  projectLabel,
  renderTranscript,
  resolveProject,
  runningSessionView,
  searchSessions,
  searchTranscripts,
  sessionDiff,
  sparkline,
  statsCsv,
  truncateTitle,
  undoLastTurn,
  updateSession,
  type ProjectRef,
  type StatsBucket,
  type StatsSnapshot,
} from "./sessions.ts";
import { htmlToPlain, markdownToBlocks, paginateBlocks } from "./markdown.ts";
import { questionButtons, replyButton } from "./buttons.ts";
import {
  addScheduled,
  formatWhen,
  loadScheduled,
  newScheduledJob,
  nextRunAt,
  removeScheduled,
  replaceScheduled,
  runScheduledNow,
  startScheduler,
} from "./schedule.ts";
import { startProgress } from "./progress.ts";
import { confirmTaskCreated } from "./taskconfirm.ts";
import { canTranscribe, transcribeAudio } from "./transcribe.ts";
import {
  gitCommit,
  gitPush,
  gitStatus,
  gitWorktreeAdd,
  gitWorktreePrune,
  gitWorktreeRemove,
  gitWorktrees,
  WORKTREE_BAD_BRANCH,
  WORKTREE_PATH_EXISTS,
  type GitWorktree,
} from "./git.ts";
import { fetchGithubSnapshot, githubRepoFor } from "./github.ts";
import { disableLive, enableLive, liveEnabled } from "./live.ts";
import { MAX_SENT, sendArtifacts, sendLinkedArtifacts } from "./artifacts.ts";
import {
  canSpeak,
  sendSpokenAnswer,
  sendSpokenText,
  ttsVoice,
  ttsVoiceChoices,
} from "./tts.ts";
import {
  addMute,
  clearMute,
  formatMuteUntil,
  lifetimeTotals,
  loadRuntimeSettings,
  localDayKey,
  mutedBy,
  projectMuteKey,
  quietActive,
  recordDaily,
  sessionMuteKey,
  updateRuntimeSettings,
  type TaskTemplate,
} from "./settings.ts";
import { renderBarChart } from "./chart.ts";
import type { InlineButton, TelegramUpdate } from "./telegram.ts";
import { TelegramError } from "./telegram.ts";
import type {
  PermissionDecision,
  PromptFileAttachment,
  V2AgentInfo,
  V2CommandInfo,
  V2ModelInfo,
  V2ProviderInfo,
  V2SessionInfo,
  V2SkillInfo,
} from "./types.ts";

export interface PollerOptions {
  /**
   * Directory for the cross-process lock and state file. Default:
   * `<OS cache dir>/opencode-telegram-notify/<token namespace>`. An explicit
   * value is used as-is, so it must be absolute and shared on purpose
   * (`loadConfig` enforces the absolute path for plugin users).
   */
  lockDir?: string;
  /** How many seconds to wait on getUpdates long polling. */
  longPollSeconds?: number;
  /** Back-off while another instance owns the lock (ms). */
  acquireDelayMs?: number;
  /** Back-off after a 409 / other failure (ms). */
  standstillMs?: number;
  failureDelayMs?: number;
  /** Pause between empty long-poll cycles (ms). */
  pollIntervalMs?: number;
  /** Called when this activation gains/loses poller ownership. */
  onInteractiveChange?: (interactive: boolean) => void;
}

const POLL_ACQUIRE_DELAY_MS = 15_000;
const STANDSTILL_MS = 45_000;
const FAILURE_DELAY_MS = 5_000;
/** Offset + silence state; one file, written atomically, per bot token. */
const STATE_FILE = "poller.offset.json";
const SEEN_MAX = 2000;

/** Stable per-token directory suffix: two bots on one host never share state. */
export function tokenNamespace(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, 16);
}

/**
 * Process-level seen-update registry, keyed by `<token namespace>:<update_id>`.
 * `update_id` is per bot, so the namespace keeps two tokens in one process
 * from skipping each other's updates. Survives plugin reloads.
 */
const SEEN_SYMBOL = Symbol.for("opencode-telegram-notify/seen-updates");
function seenSet(): Set<string> {
  const store = globalThis as unknown as Record<symbol, Set<string>>;
  let set = store[SEEN_SYMBOL];
  if (!set) {
    set = new Set<string>();
    store[SEEN_SYMBOL] = set;
  }
  return set;
}
const seenUpdates = seenSet();

/** @internal clear the process-level dedupe set (test hook). */
export function resetProcessUpdateDedupe(): void {
  seenUpdates.clear();
}

function offsetFilePath(lockDir: string): string {
  return path.join(lockDir, STATE_FILE);
}

interface PollerState {
  offset: number;
  /** Persisted /stop silence, shared by every activation of this bot token. */
  silenced: boolean;
}

function readState(lockDir: string): PollerState {
  try {
    const raw = fs.readFileSync(offsetFilePath(lockDir), "utf8");
    const parsed = JSON.parse(raw);
    return {
      offset:
        typeof parsed.offset === "number" && Number.isInteger(parsed.offset) && parsed.offset >= 0
          ? parsed.offset
          : 0,
      silenced: parsed.silenced === true,
    };
  } catch {
    // missing or malformed → start fresh
  }
  return { offset: 0, silenced: false };
}

function writeState(lockDir: string, state: PollerState): void {
  try {
    fs.mkdirSync(lockDir, { recursive: true });
    const tmp = `${offsetFilePath(lockDir)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, offsetFilePath(lockDir));
  } catch {
    // best effort; next successful write will catch up
  }
}

export function defaultLockDir(): string {
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "opencode-telegram-notify");
}

/**
 * One-time advisory: on a group chat without `allowedUserIds` any member can
 * tap permission buttons or run bot commands. Logged, never enforced, so an
 * explicit empty list keeps working (private chats are the common case).
 */
function warnOpenGroupChat(ctx: AppContext): void {
  if (ctx.config.telegram.allowedUserIds.length > 0) return;
  const chat = ctx.config.telegram.chatId.trim();
  if (/^-\d+$/.test(chat)) {
    ctx.log(
      `group chat ${chat} has no allowedUserIds: any member can tap buttons or run bot commands — set options.telegram.allowedUserIds to restrict`
    );
  }
}

function sameChat(ctx: AppContext, chatId: number | undefined): boolean {
  return chatId !== undefined && String(chatId) === String(ctx.config.telegram.chatId);
}

function userAllowed(ctx: AppContext, fromId: number | undefined): boolean {
  if (!fromId) return false;
  const allowed = ctx.config.telegram.allowedUserIds;
  if (allowed.length === 0) return true;
  return allowed.includes(String(fromId));
}

/**
 * Closed-bot gate: when `privateOnly` is on (the default), group/supergroup
 * chats are ignored even if their id matches the configured chat. Older
 * update shapes without `chat.type` fall back to the id sign.
 */
function chatTypeAllowed(
  ctx: AppContext,
  type: string | undefined,
  chatId: number | undefined
): boolean {
  if (!ctx.config.privateOnly) return true;
  if (typeof type === "string") return type === "private";
  return (chatId ?? 0) > 0;
}

const DECISIONS: Record<string, PermissionDecision> = {
  allow: "once",
  always: "always",
  reject: "reject",
};

function setupSnippet(ctx: AppContext): string {
  const lines = [
    "{",
    '  "plugins": [',
    "    {",
    '      "package": "./local-plugins/opencode-telegram-notify",',
    '      "options": {',
    '        "telegram": {',
    '          "botToken": "${TELEGRAM_BOT_TOKEN}",',
    '          "chatId": "${TELEGRAM_CHAT_ID}"',
    "        },",
    `        "language": "${ctx.config.language}"`,
    "      }",
    "    }",
    "  ]",
    "}",
  ];
  return lines.join("\n");
}

/**
 * Compact project list for help/error messages: configured aliases win (the
 * auto-discovered project list can be long and noisy), otherwise the first
 * few discovered directories are shown.
 */
function projectsHint(
  ctx: AppContext,
  projects: { label: string; alias?: string }[]
): string {
  const aliases = Object.keys(ctx.config.projects);
  const list =
    aliases.length > 0
      ? aliases
      : projects.slice(0, 10).map((p) => p.alias ?? p.label);
  const suffix = aliases.length === 0 && projects.length > list.length ? ", …" : "";
  return list.map((name) => `<code>${escapeHtml(name)}</code>`).join(", ") + suffix;
}

/** How long a menu selection stays armed for the next plain-text message. */
const DRAFT_TTL_MS = 10 * 60_000;

type MenuAction =
  | "menu"
  | "sessions"
  | "reply"
  | "task"
  | "new"
  | "last"
  | "running"
  | "abort"
  | "stats"
  | "project"
  | "search"
  | "find"
  | "again"
  | "templates"
  | "diag"
  | "cost"
  | "digest"
  | "scheduled"
  | "attach"
  | "commands"
  | "github"
  | "worktrees"
  | "settings"
  | "status"
  | "help";

/** Epoch ms of the last Telegram update, for `/diag`. */
let lastUpdateAt: number | undefined;

/** Persistent reply keyboard: three rows, the rest lives in the ☰ Меню hub. */
function controlKeyboard(ctx: AppContext): string[][] {
  const lang = ctx.config.language;
  return [
    [t(lang, "menuButton"), t(lang, "menuTask"), t(lang, "menuSessions")],
    [t(lang, "menuReply"), t(lang, "runningTitle"), t(lang, "menuStats")],
    [t(lang, "menuSettings"), t(lang, "menuStatus"), t(lang, "menuHelp")],
    [t(lang, "menuNewSession"), t(lang, "menuAttach")],
  ];
}

/** One "☰ Меню" button for screens that are not the hub. */
function menuButton(lang: AppContext["config"]["language"]): InlineButton {
  return { text: t(lang, "menuButton"), callback_data: "m:menu" };
}

/** Row with the hub and session list, for read-only screens that dead-end. */
function navRow(ctx: AppContext): InlineButton[] {
  const lang = ctx.config.language;
  return [menuButton(lang), { text: t(lang, "menuSessions"), callback_data: "m:sessions" }];
}

/** Map a keyboard label back to its action (labels are localized). */
function menuAction(ctx: AppContext, text: string): MenuAction | undefined {
  const lang = ctx.config.language;
  const actions: [string, MenuAction][] = [
    [t(lang, "menuButton"), "menu"],
    [t(lang, "menuSessions"), "sessions"],
    [t(lang, "menuReply"), "reply"],
    [t(lang, "menuTask"), "task"],
    [t(lang, "menuNewSession"), "new"],
    [t(lang, "menuLast"), "last"],
    [t(lang, "menuAbort"), "abort"],
    [t(lang, "runningTitle"), "running"],
    [t(lang, "menuStats"), "stats"],
    [t(lang, "menuProject"), "project"],
    [t(lang, "menuSearch"), "search"],
    [t(lang, "menuDigest"), "digest"],
    [t(lang, "menuScheduled"), "scheduled"],
    [t(lang, "menuAttach"), "attach"],
    [t(lang, "commandsButton"), "commands"],
    [t(lang, "githubButton"), "github"],
    [t(lang, "worktreesButton"), "worktrees"],
    [t(lang, "menuStatus"), "status"],
    [t(lang, "menuSettings"), "settings"],
    [t(lang, "settingsButton"), "settings"],
    [t(lang, "menuHelp"), "help"],
  ];
  return actions.find(([label]) => label === text)?.[1];
}

/** Drop every pending text draft (menu actions and explicit commands). */
/** Claim a one-shot action key; false if it is already in flight or done. */
function claimAction(ctx: AppContext, key: string): boolean {
  const claims = ctx.actionClaims ?? new Set<string>();
  ctx.actionClaims = claims;
  if (claims.has(key)) return false;
  claims.add(key);
  if (claims.size > 200) {
    const oldest = claims.values().next().value;
    if (oldest !== undefined) claims.delete(oldest);
  }
  return true;
}

/** Release a temporary claim after a repeatable action completes. */
function releaseAction(ctx: AppContext, key: string): void {
  ctx.actionClaims?.delete(key);
}

function clearDrafts(ctx: AppContext): void {
  ctx.selectedSession = undefined;
  ctx.taskDraft = undefined;
  ctx.searchDraft = undefined;
  ctx.scheduleDraft = undefined;
  ctx.renameDraft = undefined;
  ctx.gitDraft = undefined;
  ctx.commandDraft = undefined;
  ctx.worktreeDraft = undefined;
  ctx.templateDraft = undefined;
  ctx.templateRename = undefined;
  ctx.templateEdit = undefined;
  ctx.scheduleEdit = undefined;
  ctx.fileBrowser = undefined;
  ctx.modelSearchDraft = undefined;
  ctx.taskModelQuery = undefined;
  ctx.sessionModelQueries?.clear();
}

/**
 * Project for a menu action: an explicit `/command <project>` token wins,
 * otherwise the project filter picked with "📁 Проект". Undefined means all
 * projects (only valid for /sessions, /stats, /last and the abort picker).
 */
async function projectFor(ctx: AppContext, token: string): Promise<ProjectRef | undefined> {
  const trimmed = token.trim();
  if (trimmed !== "") return resolveProject(ctx, trimmed);
  return ctx.activeProject
    ? {
        directory: ctx.activeProject.directory,
        label: ctx.activeProject.label,
        alias: ctx.activeProject.alias,
      }
    : undefined;
}

/** Handle one control-panel tap; any pending text draft is dropped. */
async function runMenuAction(ctx: AppContext, action: MenuAction): Promise<void> {
  clearDrafts(ctx);
  switch (action) {
    case "menu":
      return sendControlPanel(ctx);
    case "sessions":
      return sendSessions(ctx, "");
    case "reply":
      return startReply(ctx);
    case "task":
      return sendTaskPicker(ctx);
    case "new":
      return sendTaskPicker(ctx, "new");
    case "last":
      return sendLast(ctx, "");
    case "running":
      return sendRunning(ctx);
    case "abort":
      return sendAbortConfirm(ctx);
    case "stats":
      return sendStatsPicker(ctx);
    case "project":
      return sendProjectPicker(ctx);
    case "search":
      return startSearch(ctx);
    case "find":
      return startFind(ctx);
    case "again":
      return sendAgain(ctx);
    case "templates":
      return sendTemplates(ctx);
    case "diag":
      return sendDiag(ctx);
    case "cost":
      return sendCost(ctx);
    case "digest":
      return sendDigest(ctx, "day");
    case "scheduled":
      return sendScheduledList(ctx);
    case "attach":
      return sendAttachHelp(ctx);
    case "commands":
      return sendCommandCatalog(ctx, "");
    case "github":
      return sendGithubPanel(ctx);
    case "worktrees":
      return sendMenuWorktrees(ctx);
    case "settings":
      return sendSettings(ctx);
    case "status":
      return sendStatus(ctx);
    case "help":
      return sendHelp(ctx);
  }
}

/** Inline project picker for the menu-driven task / new-session flow. */
async function sendTaskPicker(ctx: AppContext, mode: "task" | "new" = "task"): Promise<void> {
  const lang = ctx.config.language;
  const aliases = Object.keys(ctx.config.projects);
  if (aliases.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "taskNoProjects"));
    return;
  }
  const rows: InlineButton[][] = [];
  for (let i = 0; i < aliases.length; i += 2) {
    rows.push(
      aliases.slice(i, i + 2).map((alias) => ({ text: alias, callback_data: `tproj:${alias}` }))
    );
  }
  rows.push([{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)]);
  await ctx.telegram.sendMessage(
    t(lang, mode === "new" ? "newSessionPickProject" : "taskPickProject"),
    { buttons: rows }
  );
}

/** Inline period picker for /stats. */
async function sendStatsPicker(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "statsPickPeriod"), {
    buttons: [
      [
        { text: t(lang, "periodToday"), callback_data: "st:today" },
        { text: t(lang, "periodDay"), callback_data: "st:24h" },
      ],
      [
        { text: t(lang, "periodWeek"), callback_data: "st:week" },
        { text: t(lang, "periodMonth"), callback_data: "st:month" },
      ],
      [
        { text: t(lang, "periodAll"), callback_data: "st:all" },
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" },
      ],
      [menuButton(lang)],
    ],
  });
}

/** Project filter picker (persistent menu context). */
async function sendProjectPicker(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const projects = await listProjects(ctx);
  if (projects.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "taskNoProjects"));
    return;
  }
  const active = ctx.activeProject ? dirKey(ctx.activeProject.directory) : undefined;
  const rows: InlineButton[][] = [];
  let row: InlineButton[] = [];
  for (const project of projects.slice(0, 10)) {
    const token = project.alias ?? project.label;
    const isActive = active !== undefined && dirKey(project.directory) === active;
    row.push({
      text: `${isActive ? "✅ " : ""}${project.alias ?? project.label}`.slice(0, 30),
      callback_data: `proj:${token}`.slice(0, 64),
    });
    if (row.length === 2) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([{ text: t(lang, "projectAll"), callback_data: "proj:all" }]);
  rows.push([menuButton(lang)]);
  await ctx.telegram.sendMessage(t(lang, "projectPick"), { buttons: rows });
}

/** Search flow: the next plain message is the query. */
async function startSearch(ctx: AppContext): Promise<void> {
  ctx.searchDraft = { at: Date.now(), mode: "title" };
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "searchAsk"), {
    buttons: [
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
    ],
  });
}

/** Full-text search flow: the next plain message becomes the query. */
async function startFind(ctx: AppContext): Promise<void> {
  ctx.searchDraft = { at: Date.now(), mode: "transcript" };
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "findAsk"), {
    buttons: [
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
    ],
  });
}

/** Delivery mode for prompts sent into an already-running session. */
function deliveryMode(ctx: AppContext): "steer" | "queue" {
  return ctx.config.delivery === "queue" ? "queue" : "steer";
}

/** Notification toggles and shortcuts to the other chat settings. */
async function sendSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const on = (value: boolean): string => (value ? "✅" : "⬜");
  const rows: InlineButton[][] = [
    [
      {
        text: `${on(ctx.config.events.permission)} ${t(lang, "eventPermission")}`,
        callback_data: "evt:permission",
      },
      {
        text: `${on(ctx.config.events.question)} ${t(lang, "eventQuestion")}`,
        callback_data: "evt:question",
      },
    ],
    [
      {
        text: `${on(ctx.config.events.idle)} ${t(lang, "eventIdle")}`,
        callback_data: "evt:idle",
      },
      {
        text: `${on(ctx.config.events.error)} ${t(lang, "eventError")}`,
        callback_data: "evt:error",
      },
    ],
    [
      {
        text: `${on(ctx.config.events.usage)} ${t(lang, "eventUsage")}`,
        callback_data: "evt:usage",
      },
      { text: t(lang, "menuScheduled"), callback_data: "schlist" },
    ],
    [
      { text: `${t(lang, "settingsBudget")}: ${formatCost(ctx.config.budget.dailyUsd)}`, callback_data: "set:budget" },
      { text: t(lang, "settingsDigest"), callback_data: "set:digest" },
    ],
    [
      { text: t(lang, "settingsProgress"), callback_data: "set:progress" },
      { text: t(lang, "settingsLanguage"), callback_data: "set:lang" },
    ],
    [
      { text: t(lang, "settingsIdle"), callback_data: "set:idle" },
      { text: t(lang, "settingsTts"), callback_data: "set:tts" },
    ],
    [
      { text: t(lang, "settingsQuiet"), callback_data: "set:quiet" },
      { text: t(lang, "settingsContext"), callback_data: "set:context" },
    ],
    [
      {
        text: `${t(lang, "settingsDelivery")}: ${t(
          lang,
          deliveryMode(ctx) === "queue" ? "deliveryQueueShort" : "deliverySteerShort"
        )}`,
        callback_data: "set:delivery",
      },
    ],
    [
      { text: t(lang, "settingsNotify"), callback_data: "set:notify" },
      menuButton(lang),
    ],
  ];
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, t(lang, "settingsTitle"), { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(t(lang, "settingsTitle"), { buttons: rows });
  }
}

/** Delivery mode picker: steer (interrupt) or queue (after the current turn). */
async function sendDeliverySettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const mode = deliveryMode(ctx);
  const buttons: InlineButton[][] = [
    [
      {
        text: `${mode === "steer" ? "✅ " : ""}${t(lang, "deliverySteer")}`,
        callback_data: "dlv:steer",
      },
    ],
    [
      {
        text: `${mode === "queue" ? "✅ " : ""}${t(lang, "deliveryQueue")}`,
        callback_data: "dlv:queue",
      },
    ],
    [{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)],
  ];
  const text = [
    `<b>${t(lang, "deliveryTitle")}</b>`,
    mode === "queue" ? t(lang, "deliveryQueue") : t(lang, "deliverySteer"),
    t(lang, "deliveryHint"),
  ].join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons });
  } else {
    await ctx.telegram.sendMessage(text, { buttons });
  }
}

/** Budget limits picker (per session and per day). */
async function sendBudgetSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const text = [
    `<b>${t(lang, "settingsBudgetTitle")}</b>`,
    t(lang, "budgetCurrent", {
      session: formatCost(ctx.config.budget.sessionUsd),
      daily: formatCost(ctx.config.budget.dailyUsd),
    }),
  ].join("\n");
  const amounts = [0, 1, 3, 5, 10];
  const row = (prefix: "bg:s" | "bg:d", current: number): InlineButton[] =>
    amounts.map((amount) => ({
      text: `${amount === current ? "✅ " : ""}${amount === 0 ? t(lang, "budgetOff") : `$${amount}`}`,
      callback_data: `${prefix}:${amount}`,
    }));
  const buttons: InlineButton[][] = [
    row("bg:s", ctx.config.budget.sessionUsd),
    row("bg:d", ctx.config.budget.dailyUsd),
    [{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)],
  ];
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons });
  } else {
    await ctx.telegram.sendMessage(text, { buttons });
  }
}

/** Digest time picker. */
async function sendDigestSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const times = ["08:00", "09:00", "12:00", "18:00", "21:00"];
  const rows: InlineButton[][] = [];
  let row: InlineButton[] = [];
  for (const time of times) {
    const active = ctx.config.digest.enabled && ctx.config.digest.at === time;
    row.push({
      text: `${active ? "✅ " : ""}${time}`,
      callback_data: `dg:${time}`,
    });
    if (row.length === 2) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([
    {
      text: `${!ctx.config.digest.enabled ? "✅ " : ""}${t(lang, "budgetOff")}`,
      callback_data: "dg:off",
    },
    { text: t(lang, "backButton"), callback_data: "settings" },
  ]);
  rows.push([menuButton(lang)]);
  const text = [
    `<b>${t(lang, "settingsDigestTitle")}</b>`,
    ctx.config.digest.enabled
      ? t(lang, "digestApplied", { time: ctx.config.digest.at })
      : t(lang, "budgetOff"),
  ].join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Progress messages toggle. */
async function sendProgressSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const on = ctx.config.progress.enabled;
  const buttons: InlineButton[][] = [
    [
      { text: `${on ? "✅ " : ""}${t(lang, "toggleOn", { label: t(lang, "settingsProgress") })}`, callback_data: "pg:on" },
      { text: `${!on ? "✅ " : ""}${t(lang, "toggleOff", { label: t(lang, "settingsProgress") })}`, callback_data: "pg:off" },
    ],
    [{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)],
  ];
  const text = `<b>${t(lang, "settingsProgress")}</b>\n${on ? t(lang, "progressEnabledToast") : t(lang, "progressDisabledToast")}`;
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons });
  } else {
    await ctx.telegram.sendMessage(text, { buttons });
  }
}

/** Quiet hours: lifecycle notices are silent inside the window. */
async function sendQuietSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const saved = loadRuntimeSettings(ctx.lockDir).quiet;
  const active = (start: string, end: string): boolean =>
    saved?.start === start && saved?.end === end;
  const presets: [string, string, string][] = [
    ["quiet:night", "22:00", "08:00"],
    ["quiet:late", "23:00", "07:00"],
    ["quiet:midnight", "00:00", "07:00"],
  ];
  const labels: Record<string, string> = {
    "quiet:night": t(lang, "quietPresetNight"),
    "quiet:late": t(lang, "quietPresetLate"),
    "quiet:midnight": t(lang, "quietPresetMidnight"),
  };
  const rows: InlineButton[][] = presets.map(([code, start, end]) => [
    {
      text: `${active(start, end) ? "✅ " : ""}${labels[code]}`,
      callback_data: code,
    },
  ]);
  rows.push([
    {
      text: `${!saved ? "✅ " : ""}${t(lang, "quietOff")}`,
      callback_data: "quiet:off",
    },
    { text: t(lang, "backButton"), callback_data: "settings" },
  ]);
  rows.push([menuButton(lang)]);
  const text = [
    `<b>${t(lang, "quietTitle")}</b>`,
    saved ? t(lang, "quietApplied", { range: `${saved.start}–${saved.end}` }) : t(lang, "quietOff"),
    t(lang, "quietHint"),
  ].join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Context auto-compaction threshold picker. */
async function sendContextSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const current = ctx.config.context.autoCompactPercent;
  const choices = [0, 60, 75, 85, 95];
  const rows: InlineButton[][] = [];
  let row: InlineButton[] = [];
  for (const percent of choices) {
    row.push({
      text: `${current === percent ? "✅ " : ""}${
        percent === 0 ? t(lang, "contextOff") : `${percent}%`
      }`,
      callback_data: `ctx:${percent}`,
    });
    if (row.length === 3) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([
    { text: t(lang, "backButton"), callback_data: "settings" },
    menuButton(lang),
  ]);
  const text = [
    `<b>${t(lang, "contextTitle")}</b>`,
    current > 0 ? t(lang, "contextApplied", { percent: String(current) }) : t(lang, "contextOff"),
    t(lang, "contextHint"),
  ].join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Text-to-speech settings: enable, auto-speech and voice. */
async function sendTtsSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const cfg = ctx.config.tts;
  const on = (value: boolean): string => (value ? "✅" : "⬜");
  const current = ttsVoice(ctx);
  const choices = ttsVoiceChoices(lang);
  if (
    !choices.some((voice) => voice.id === current) &&
    Buffer.byteLength(`ttv:${current}`) <= 64
  ) {
    choices.unshift({ id: current, label: current });
  }
  const rows: InlineButton[][] = [
    [
      { text: `${on(cfg.enabled)} ${t(lang, "ttsEnabledToast")}`, callback_data: "tts:on" },
      { text: `${on(!cfg.enabled)} ${t(lang, "ttsDisabledToast")}`, callback_data: "tts:off" },
    ],
    [
      { text: `${on(cfg.auto)} ${t(lang, "ttsAutoOn")}`, callback_data: "tts:auto:on" },
      { text: `${on(!cfg.auto)} ${t(lang, "ttsAutoOff")}`, callback_data: "tts:auto:off" },
    ],
    [
      {
        text: `${on(cfg.digest)} ${t(lang, "ttsDigestToggle")}`,
        callback_data: cfg.digest ? "tts:digest:off" : "tts:digest:on",
      },
    ],
  ];
  let row: InlineButton[] = [];
  for (const voice of choices) {
    if (Buffer.byteLength(`ttv:${voice.id}`) > 64) continue;
    row.push({
      text: `${cfg.voice === voice.id || (cfg.voice === "" && current === voice.id) ? "✅ " : ""}${voice.label}`,
      callback_data: `ttv:${voice.id}`,
    });
    if (row.length === 2) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([
    { text: t(lang, "backButton"), callback_data: "settings" },
    menuButton(lang),
  ]);
  const text = [
    `<b>${t(lang, "settingsTtsTitle")}</b>`,
    t(lang, "ttsHint"),
    t(lang, "ttsVoiceApplied", { voice: escapeHtml(current) }),
    canSpeak(ctx) ? "" : t(lang, "ttsDisabled"),
  ]
    .filter((line) => line !== "")
    .join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Interface language picker. */
async function sendLanguageSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const languages: [string, string][] = [
    ["ru", "🇷🇺 Русский"],
    ["en", "🇬🇧 English"],
    ["it", "🇮🇹 Italiano"],
    ["zh", "🇨🇳 中文"],
  ];
  const rows: InlineButton[][] = [];
  let row: InlineButton[] = [];
  for (const [code, label] of languages) {
    row.push({
      text: `${ctx.config.language === code ? "✅ " : ""}${label}`,
      callback_data: `lg:${code}`,
    });
    if (row.length === 2) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)]);
  const text = `<b>${t(lang, "languageTitle")}</b>`;
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Completion-notice pause picker. */
async function sendIdleSettings(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const options: [string, string, number][] = [
    ["0", t(lang, "idleOff"), 0],
    ["120000", t(lang, "idle2m"), 120_000],
    ["300000", t(lang, "idle5m"), 300_000],
    ["900000", t(lang, "idle15m"), 900_000],
  ];
  const rows: InlineButton[][] = options.map(([value, label, ms]) => [
    {
      text: `${ctx.config.idleCooldownMs === ms ? "✅ " : ""}${label}`,
      callback_data: `idl:${value}`,
    },
  ]);
  rows.push([{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)]);
  const text = `<b>${t(lang, "idleTitle")}</b>`;
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Queue view with one cancel button per task. */
/** Maximum jobs shown on one page of /scheduled. */
const SCHEDULED_PAGE_SIZE = 8;

/** List scheduled jobs by time with pagination and refresh. */
async function sendScheduledList(
  ctx: AppContext,
  messageId?: number,
  page = 0
): Promise<void> {
  const lang = ctx.config.language;
  const jobs = loadScheduled(ctx.lockDir).sort((a, b) => a.at - b.at);
  if (jobs.length === 0) {
    if (messageId !== undefined) {
      await ctx.telegram.editMessageText(messageId, t(lang, "scheduledEmpty"), {
        buttons: [navRow(ctx)],
      });
    } else {
      await ctx.telegram.sendMessage(t(lang, "scheduledEmpty"), { buttons: [navRow(ctx)] });
    }
    return;
  }
  const pages = Math.max(1, Math.ceil(jobs.length / SCHEDULED_PAGE_SIZE));
  const current = Math.min(Math.max(0, Math.floor(page) || 0), pages - 1);
  const lines = [`<b>${t(lang, "scheduledTitle")}</b>`];
  const rows: InlineButton[][] = [];
  for (const job of jobs.slice(
    current * SCHEDULED_PAGE_SIZE,
    (current + 1) * SCHEDULED_PAGE_SIZE
  )) {
    const when = formatWhen(ctx, job.at);
    const repeat = job.repeat
      ? ` ${t(lang, "scheduleRepeatLine", {
          value:
            job.repeat.kind === "every"
              ? t(lang, "scheduleRepeatsHourly")
              : t(lang, "scheduleRepeatsDaily"),
        })}`
      : "";
    lines.push(
      t(lang, "scheduledLine", {
        when: escapeHtml(when),
        project: escapeHtml(job.project),
        text: escapeHtml(truncate(job.text.replace(/\s+/g, " "), 60)),
      }) + repeat
    );
    rows.push([{ text: `⚙️ ${when} · ${truncate(job.text, 20)}`, callback_data: `schj:${job.id}` }]);
  }
  if (pages > 1) {
    lines.push(
      t(lang, "scheduledPage", {
        page: String(current + 1),
        pages: String(pages),
      })
    );
  }
  const nav: InlineButton[] = [];
  if (current > 0) nav.push({ text: "◀", callback_data: `schlist:${current - 1}` });
  nav.push({
    text: t(lang, "refreshButton"),
    callback_data: current > 0 ? `schlist:${current}` : "schlist",
  });
  if (current < pages - 1) nav.push({ text: "▶", callback_data: `schlist:${current + 1}` });
  rows.push([...nav, menuButton(lang)]);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(
      messageId,
      truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
      { buttons: rows }
    );
  } else {
    await ctx.telegram.sendMessage(
      truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
      { buttons: rows }
    );
  }
}

/** Detail card for one queued job: repeat controls and cancel. */
async function sendScheduledJob(
  ctx: AppContext,
  jobID: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const job = loadScheduled(ctx.lockDir).find((item) => item.id === jobID);
  if (!job) {
    await ctx.telegram.sendMessage(t(lang, "scheduledEmpty"), { buttons: [navRow(ctx)] });
    return;
  }
  const repeatLabel = job.repeat
    ? job.repeat.kind === "every"
      ? t(lang, "scheduleRepeatsHourly")
      : t(lang, "scheduleRepeatsDaily")
    : t(lang, "scheduleRepeatOffLabel");
  const text = [
    `<b>${t(lang, "scheduleRepeatTitle", {
      text: escapeHtml(truncate(job.text.replace(/\s+/g, " "), 200)),
    })}</b>`,
    `${escapeHtml(formatWhen(ctx, job.at))} · ${escapeHtml(job.project)}`,
    ...(job.agent ? [`🤖 <code>${escapeHtml(job.agent)}</code>`] : []),
    ...(job.model ? [`🧠 ${escapeHtml(storedModelLabel(lang, job.model))}`] : []),
    `${t(lang, "scheduleRepeatButton")}: ${escapeHtml(repeatLabel)}`,
    t(lang, "scheduleRepeatHint"),
  ].join("\n");
  const active = (kind: string, minutes?: number, at?: string): boolean => {
    const repeat = job.repeat;
    if (!repeat) return kind === "off";
    if (kind === "every" && repeat.kind === "every") return repeat.minutes === minutes;
    if (kind === "daily" && repeat.kind === "daily") return repeat.at === at;
    return false;
  };
  const rows: InlineButton[][] = [
    [
      { text: t(lang, "scheduleRunNow"), callback_data: `schrun:${job.id}` },
      { text: t(lang, "scheduleSnooze1h"), callback_data: `schs:${job.id}` },
    ],
    [
      { text: t(lang, "scheduleSnooze3h"), callback_data: `schs:${job.id}:3h` },
      { text: t(lang, "scheduleSnoozeTomorrow"), callback_data: `schs:${job.id}:tom` },
    ],
    [
      {
        text: `${active("off") ? "✅ " : ""}${t(lang, "scheduleRepeatOffLabel")}`,
        callback_data: `schr:${job.id}:off`,
      },
    ],
    [
      {
        text: `${active("every", 60) ? "✅ " : ""}${t(lang, "scheduleRepeatHourlyLabel")}`,
        callback_data: `schr:${job.id}:1h`,
      },
    ],
    [
      {
        text: `${active("daily", undefined, "09:00") ? "✅ " : ""}${t(
          lang,
          "scheduleRepeatDailyLabel"
        )}`,
        callback_data: `schr:${job.id}:d9`,
      },
    ],
    [
      { text: t(lang, "scheduleEditButton"), callback_data: `sche:${job.id}` },
    ],
    [
      { text: t(lang, "templateSaveButton"), callback_data: `schtpl:${job.id}` },
    ],
    [
      { text: t(lang, "deleteButton"), callback_data: `schd:${job.id}` },
      { text: t(lang, "backButton"), callback_data: "schlist" },
    ],
  ];
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

const EFFORT_LABELS: Record<string, MessageKey> = {
  off: "effortOff",
  none: "effortOff",
  minimal: "effortMinimal",
  min: "effortMinimal",
  low: "effortLow",
  medium: "effortMedium",
  med: "effortMedium",
  high: "effortHigh",
  xhigh: "effortXhigh",
  extrahigh: "effortXhigh",
  max: "effortMax",
  maximum: "effortMax",
};

/** Human label for a model effort/variant id (`default` when absent). */
function variantLabel(lang: AppContext["config"]["language"], variant?: string): string {
  if (!variant || variant === "default") return t(lang, "effortDefault");
  const key = EFFORT_LABELS[variant.toLowerCase()];
  if (key) return t(lang, key);
  return variant
    .split(/[_-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Usable effort ids of a model (`"default"` is the absence of a variant). */
function modelVariantIds(model: V2ModelInfo | undefined): string[] {
  const raw = Array.isArray(model?.variants) ? model.variants : [];
  const out: string[] = [];
  for (const item of raw) {
    const id =
      typeof item === "string"
        ? item
        : typeof (item as { id?: unknown } | null)?.id === "string"
          ? ((item as { id: string }).id)
          : undefined;
    if (typeof id === "string" && id.length > 0 && id !== "default" && !out.includes(id)) {
      out.push(id);
    }
  }
  return out;
}

/** providerID -> provider name for one project directory, cached. */
async function providersFor(
  ctx: AppContext,
  directory: string | undefined
): Promise<Map<string, string>> {
  const key = directory ?? "";
  ctx.controlProviders ??= new Map();
  const cached = ctx.controlProviders.get(key);
  if (cached) return cached;
  const map = new Map<string, string>();
  const list = ctx.client.provider?.list;
  try {
    const page = list ? await list({ directory }) : undefined;
    const raw: V2ProviderInfo[] = Array.isArray(page)
      ? page
      : Array.isArray(page?.data)
        ? page.data
        : [];
    for (const item of raw) {
      if (typeof item?.id === "string" && typeof item?.name === "string" && item.name.trim() !== "") {
        map.set(item.id, item.name);
      }
    }
  } catch (error) {
    ctx.logError(`provider.list failed: ${String(error)}`);
  }
  ctx.controlProviders.set(key, map);
  return map;
}

/** "Provider / Model" label (falls back to providerID, then the model alone). */
function displayModel(
  providers: Map<string, string>,
  model: { name?: string; modelID?: string; id?: string; providerID?: string } | undefined
): string {
  if (!model) return "?";
  const provider = (model.providerID && providers.get(model.providerID)) || model.providerID || "";
  const name = model.name ?? model.modelID ?? model.id ?? "?";
  return provider ? `${provider} / ${name}` : name;
}

/** Stored model line with its chosen effort, for cards and snapshots. */
function storedModelLabel(
  lang: AppContext["config"]["language"],
  model: { name: string; variant?: string } | undefined
): string {
  if (!model) return "";
  return model.variant ? `${model.name} · ${variantLabel(lang, model.variant)}` : model.name;
}

/** Case-insensitive multi-word match over model name, provider name and ids. */
function matchesModelQuery(
  providers: Map<string, string>,
  model: V2ModelInfo,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  const haystack = [
    displayModel(providers, model),
    model.name,
    model.modelID,
    model.id,
    model.providerID,
    model.providerID ? providers.get(model.providerID) : undefined,
  ]
    .filter((part): part is string => typeof part === "string")
    .join(" ")
    .toLowerCase();
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}

/** Task setup card: text, agent/model/effort, optional delayed start. */
async function sendTaskSetup(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  const agent = draft.agent ?? t(lang, "taskAgentDefault");
  const project = draft.directory
    ? { directory: draft.directory }
    : await resolveProject(ctx, draft.alias);
  const providers = await providersFor(ctx, project?.directory);
  const model = draft.model
    ? displayModel(providers, draft.model)
    : t(lang, "taskAgentDefault");
  const effort = variantLabel(lang, draft.model?.variant);
  const text = [
    t(lang, "taskAskText", { project: `<b>${escapeHtml(draft.project ?? draft.alias)}</b>` }),
    "",
    t(lang, "taskAgent", { agent: escapeHtml(agent) }),
    t(lang, "taskModel", { model: escapeHtml(model) }),
    t(lang, "taskEffort", { effort: escapeHtml(effort) }),
    "",
    t(lang, "taskSetupHint"),
  ].join("\n");
  const rows: InlineButton[][] = [
    [
      { text: `🤖 ${t(lang, "taskAgent").split(":")[0]}`.slice(0, 30), callback_data: "tsa" },
      { text: `🧠 ${t(lang, "taskModel").split(":")[0]}`.slice(0, 30), callback_data: "tsm" },
    ],
    [
      { text: t(lang, "taskEffortButton").slice(0, 30), callback_data: "tse" },
      {
        text: `${draft.askWhen ? "✅ " : ""}${t(lang, "scheduleButton")}`,
        callback_data: "tsw",
      },
    ],
    [{ text: t(lang, "cancelButton"), callback_data: "cancel" }],
  ];
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Agent picker for the current task draft. */
async function sendAgentPicker(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  const project = await resolveProject(ctx, draft.alias);
  if (!ctx.taskAgents) {
    const list = ctx.client.agent?.list;
    try {
      const page = list ? await list({ directory: project?.directory }) : undefined;
      const items = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
      ctx.taskAgents = items.filter(
        (agent): agent is V2AgentInfo =>
          typeof agent?.id === "string" && !agent.hidden && agent.mode !== "subagent"
      );
    } catch (error) {
      ctx.logError(`agent.list failed: ${String(error)}`);
      ctx.taskAgents = [];
    }
  }
  const agents = ctx.taskAgents ?? [];
  if (agents.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "taskAgentNone"));
    return;
  }
  const rows: InlineButton[][] = [
    [{ text: `✅ ${t(lang, "taskAgentDefault")}`, callback_data: "ta:def" }],
  ];
  for (let i = 0; i < Math.min(agents.length, 8); i++) {
    const agent = agents[i]!;
    rows.push([
      {
        text: `${draft.agent === agent.id ? "✅ " : ""}${agent.name ?? agent.id}`.slice(0, 40),
        callback_data: `ta:${i}`,
      },
    ]);
  }
  rows.push([{ text: "↩︎", callback_data: "tsb" }]);
  await ctx.telegram.sendMessage(t(lang, "taskAgentPick"), { buttons: rows });
}

/** Model picker with six models per page and a text search filter. */
async function sendModelPicker(ctx: AppContext, page = 0, query?: string): Promise<void> {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  if (query !== undefined) ctx.taskModelQuery = query.trim();
  const filter = (ctx.taskModelQuery ?? "").trim();
  const project = draft.directory
    ? { directory: draft.directory }
    : await resolveProject(ctx, draft.alias);
  if (!ctx.taskModels) {
    const list = ctx.client.model?.list;
    try {
      const result = list
        ? await list({ directory: project?.directory, type: "chat" })
        : undefined;
      const items = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
      ctx.taskModels = items.filter(
        (model): model is V2ModelInfo =>
          typeof model?.modelID === "string" &&
          typeof model?.providerID === "string" &&
          model.enabled !== false &&
          (model.type === undefined || model.type === "chat")
      );
    } catch (error) {
      ctx.logError(`model.list failed: ${String(error)}`);
      ctx.taskModels = [];
    }
  }
  const models = ctx.taskModels ?? [];
  if (models.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "taskModelNone"));
    return;
  }
  const providers = await providersFor(ctx, project?.directory);
  const entries: { model: V2ModelInfo; index: number }[] = [];
  models.forEach((model, index) => {
    if (matchesModelQuery(providers, model, filter)) entries.push({ model, index });
  });
  const searchRow: InlineButton[] = [
    { text: t(lang, "modelSearchButton").slice(0, 30), callback_data: "tms" },
  ];
  if (filter) {
    searchRow.push({ text: t(lang, "modelSearchClear").slice(0, 30), callback_data: "tmq" });
  }
  if (entries.length === 0) {
    const emptyRows: InlineButton[][] = [
      searchRow,
      [{ text: "↩︎", callback_data: "tsb" }],
    ];
    await ctx.telegram.sendMessage(
      [
        t(lang, "taskModelPick"),
        t(lang, "modelSearchActive", { query: `<code>${escapeHtml(truncate(filter, 60))}</code>` }),
        t(lang, "modelSearchEmpty"),
      ].join("\n"),
      { buttons: emptyRows }
    );
    return;
  }
  const size = 6;
  const pages = Math.max(1, Math.ceil(entries.length / size));
  const current = Math.max(0, Math.min(page, pages - 1));
  ctx.taskModelPage = current;
  const rows: InlineButton[][] = [
    searchRow,
    [{ text: `✅ ${t(lang, "taskAgentDefault")}`, callback_data: "tm:def" }],
  ];
  for (
    let pos = current * size;
    pos < Math.min(entries.length, (current + 1) * size);
    pos++
  ) {
    const { model, index } = entries[pos]!;
    const active = draft.model?.id === model.modelID && draft.model?.providerID === model.providerID;
    rows.push([
      {
        text: `${active ? "✅ " : ""}${displayModel(providers, model)}`.slice(0, 40),
        callback_data: `tm:${index}`,
      },
    ]);
  }
  const nav: InlineButton[] = [];
  if (current > 0) nav.push({ text: "◀", callback_data: `tmp:${current - 1}` });
  nav.push({ text: t(lang, "taskModelPage", { page: current + 1, pages }), callback_data: "tmp:noop" });
  if (current < pages - 1) nav.push({ text: "▶", callback_data: `tmp:${current + 1}` });
  rows.push(nav);
  rows.push([{ text: "↩︎", callback_data: "tsb" }]);
  const text = [
    t(lang, "taskModelPick"),
    ...(filter
      ? [
          t(lang, "modelSearchActive", {
            query: `<code>${escapeHtml(truncate(filter, 60))}</code>`,
          }),
        ]
      : []),
  ].join("\n");
  await ctx.telegram.sendMessage(text, { buttons: rows });
}

/** Model currently chosen in the task draft (to read its effort list). */
function selectedTaskModel(ctx: AppContext): V2ModelInfo | undefined {
  const chosen = ctx.taskDraft?.model;
  if (!chosen) return undefined;
  return (ctx.taskModels ?? []).find(
    (model) => model.modelID === chosen.id && model.providerID === chosen.providerID
  );
}

/** Effort picker for the chosen task model (default + its variants). */
async function sendTaskEffortPicker(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  const model = selectedTaskModel(ctx);
  const variants = modelVariantIds(model);
  if (!model?.modelID || !model.providerID || variants.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "effortUnavailable"));
    return;
  }
  const project = draft.directory
    ? { directory: draft.directory }
    : await resolveProject(ctx, draft.alias);
  const providers = await providersFor(ctx, project?.directory);
  const currentVariant = draft.model?.variant;
  const rows: InlineButton[][] = [
    [
      {
        text: `${currentVariant ? "" : "✅ "}${t(lang, "effortDefault")}`.slice(0, 40),
        callback_data: "te:def",
      },
    ],
  ];
  variants.forEach((variant, index) => {
    rows.push([
      {
        text: `${currentVariant === variant ? "✅ " : ""}${variantLabel(lang, variant)}`.slice(0, 40),
        callback_data: `te:${index}`,
      },
    ]);
  });
  rows.push([{ text: "↩︎", callback_data: "tsb" }]);
  await ctx.telegram.sendMessage(
    [t(lang, "effortPick"), `<i>${escapeHtml(displayModel(providers, model))}</i>`].join("\n"),
    { buttons: rows }
  );
}

/** Start-time picker for the text already collected in `scheduleDraft`. */
async function sendSchedulePicker(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "scheduleAsk"), {
    buttons: [
      [
        { text: t(lang, "schedule1h"), callback_data: "sch:1h" },
        { text: t(lang, "schedule3h"), callback_data: "sch:3h" },
      ],
      [
        { text: t(lang, "scheduleTomorrow"), callback_data: "sch:tomorrow" },
        { text: t(lang, "scheduleNow"), callback_data: "sch:now" },
      ],
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }],
    ],
  });
}

/** One page of the newest-turn diff. */
async function sendDiff(ctx: AppContext, sessionID: string, page: number): Promise<void> {
  const lang = ctx.config.language;
  const files = await sessionDiff(ctx, sessionID);
  if (files.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "diffEmpty"));
    return;
  }
  const index = Math.max(0, Math.min(page, files.length - 1));
  const file = files[index]!;
  const header = [
    `<b>${escapeHtml(t(lang, "diffHeader", {
      files: String(files.length),
      additions: String(file.additions ?? 0),
      deletions: String(file.deletions ?? 0),
    }))}</b>`,
    `<b>${escapeHtml(file.file)}</b>`,
  ].join("\n");
  const patch = truncateHtml(
    `<pre>${escapeHtml(file.patch ?? "")}</pre>`,
    Math.max(500, ctx.config.maxMessageChars - header.length - 120)
  );
  const note = t(lang, "diffPageNote", {
    from: String(index + 1),
    to: String(index + 1),
    total: String(files.length),
  });
  const rows: InlineButton[][] = [];
  if (index > 0) rows.push([{ text: "◀", callback_data: `diff:${sessionID}:${index - 1}` }]);
  if (index < files.length - 1) {
    rows.push([{ text: "▶", callback_data: `diff:${sessionID}:${index + 1}` }]);
  }
  rows.push([
    { text: t(lang, "fileButton"), callback_data: `sfile:${sessionID}:${index}` },
    { text: t(lang, "patchButton"), callback_data: `pat:${sessionID}` },
  ]);
  await ctx.telegram.sendMessage([header, patch, `<i>${escapeHtml(note)}</i>`].join("\n\n"), {
    buttons: rows.length > 0 ? rows : undefined,
  });
}

/** Confirm interrupting the newest running session (active project or all). */
async function sendAbortConfirm(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : undefined;
  const listed = await listAllSessions(ctx);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const inScope = (item: V2SessionInfo): boolean =>
    scope === undefined ||
    dirKey(item.location?.directory ?? item.directory ?? "") === scope;
  const byRecent = (a: V2SessionInfo, b: V2SessionInfo): number =>
    (b.time?.updated ?? 0) - (a.time?.updated ?? 0);
  const session =
    listed
      .filter(
        (item) => typeof item.id === "string" && !item.parentID && view.running.has(item.id)
      )
      .filter(inScope)
      .sort(byRecent)[0] ?? view.orphans.filter(inScope).sort(byRecent)[0];
  if (!session) {
    await ctx.telegram.sendMessage(t(lang, "abortNothing"));
    return;
  }
  const title = session.title ?? session.id;
  ctx.sessionTitles.set(session.id, title);
  await ctx.telegram.sendMessage(
    t(lang, "abortConfirm", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
    {
      buttons: [
        [{ text: t(lang, "abortYes"), callback_data: `abort:${session.id}` }],
        [{ text: t(lang, "cancelButton"), callback_data: "cancel" }],
      ],
    }
  );
}

/** Inline hub: every action in one grouped panel. */
function menuHubButtons(ctx: AppContext): InlineButton[][] {
  const lang = ctx.config.language;
  // The order is by how often an owner needs it: run a task, find a session,
  // answer; then watch/stop; then reporting; then utilities; service last.
  const actions: [string, MenuAction][] = [
    [t(lang, "menuNewSession"), "new"],
    [t(lang, "menuTask"), "task"],
    [t(lang, "menuSessions"), "sessions"],
    [t(lang, "menuReply"), "reply"],
    [t(lang, "runningTitle"), "running"],
    [t(lang, "menuAbort"), "abort"],
    [t(lang, "menuLast"), "last"],
    [t(lang, "menuStats"), "stats"],
    [t(lang, "costButton"), "cost"],
    [t(lang, "menuDigest"), "digest"],
    [t(lang, "menuProject"), "project"],
    [t(lang, "menuScheduled"), "scheduled"],
    [t(lang, "againButton"), "again"],
    [t(lang, "menuTemplates"), "templates"],
    [t(lang, "menuAttach"), "attach"],
    [t(lang, "commandsButton"), "commands"],
    [t(lang, "menuSearch"), "search"],
    [t(lang, "findButton"), "find"],
    [t(lang, "githubButton"), "github"],
    [t(lang, "worktreesButton"), "worktrees"],
    [t(lang, "menuSettings"), "settings"],
    [t(lang, "menuStatus"), "status"],
    [t(lang, "diagButton"), "diag"],
    [t(lang, "menuHelp"), "help"],
  ];
  const rows: InlineButton[][] = [];
  for (let i = 0; i < actions.length; i += 3) {
    rows.push(
      actions.slice(i, i + 3).map(([label, action]) => ({
        text: label.slice(0, 30),
        callback_data: `m:${action}`,
      }))
    );
  }
  return rows;
}

/** Send the control panel (optionally with an intro text). */
async function sendControlPanel(ctx: AppContext, text?: string): Promise<void> {
  const lang = ctx.config.language;
  let body = text;
  if (body === undefined) {
    const project = ctx.activeProject?.label ?? t(lang, "projectAll");
    let running = 0;
    let subagents = 0;
    try {
      const [sessions, active] = await Promise.all([
        withSoftTimeout(listAllSessions(ctx), 1_000),
        withSoftTimeout(activeSessionIDs(ctx), 1_000),
      ]);
      if (sessions && active) {
        const view = runningSessionView(sessions, active);
        const known = new Map(sessions.map((session) => [session.id, session]));
        for (const id of view.running) {
          const session = known.get(id);
          // Subagents live under a parent task; orphan children still count as work.
          if (session?.parentID && known.has(session.parentID)) subagents++;
          else running++;
        }
      }
    } catch {
      // The host may be unavailable; the panel still works without the count.
    }
    body = [
      t(lang, "menuTitle"),
      t(lang, "menuSummary", {
        project: `<b>${escapeHtml(project)}</b>`,
        running: `<b>${running}</b>${subagents > 0 ? ` · 🌿${subagents}` : ""}`,
      }),
    ].join("\n");
  }
  await ctx.telegram.sendMessage(body, {
    keyboard: controlKeyboard(ctx),
    buttons: menuHubButtons(ctx),
  });
}

/** Split `/task` arguments, allowing a quoted project: `/task "My App" fix it`. */
function splitTaskArgs(rest: string): { alias: string; text: string } | undefined {
  const quoted = /^(?:"([^"]+)"|'([^']+)')\s+([\s\S]+)$/.exec(rest);
  if (quoted) {
    return { alias: quoted[1] ?? quoted[2], text: quoted[3].trim() };
  }
  const plain = /^(\S+)\s+([\s\S]+)$/.exec(rest);
  return plain ? { alias: plain[1], text: plain[2].trim() } : undefined;
}

/** Create a session in a project, apply agent/model and deliver the prompt. */
async function createTask(
  ctx: AppContext,
  spec: {
    /** Config alias for "repeat last task"; defaults to the project label. */
    alias?: string;
    project: { directory: string; label: string };
    text: string;
    agent?: string;
    model?: { id: string; providerID: string; name: string; variant?: string };
    files?: PromptFileAttachment[];
  }
): Promise<string> {
  const lang = ctx.config.language;
  const session = ctx.client.session;
  if (!session?.create || !session.prompt) {
    throw new Error("session.create/session.prompt is not available on this host");
  }
  const created = await session.create({
    title: truncateTitle(spec.text || (spec.files?.[0]?.name ?? "file")),
    location: { directory: spec.project.directory },
    ...(spec.agent ? { agent: spec.agent } : {}),
  });
  const info = ((created as { data?: V2SessionInfo } | undefined)?.data ?? created) as
    | V2SessionInfo
    | undefined;
  const sessionID = info?.id;
  if (!sessionID) throw new Error("session.create returned no session id");
  if (spec.model && session.switchModel) {
    await session.switchModel({
      sessionID,
      model: {
        id: spec.model.id,
        providerID: spec.model.providerID,
        ...(spec.model.variant ? { variant: spec.model.variant } : {}),
      },
    });
  }
  await session.prompt({
    sessionID,
    text: spec.text || t(lang, "attachOnlyPrompt"),
    ...(spec.files && spec.files.length > 0 ? { files: spec.files } : {}),
  });
  await confirmTaskCreated(ctx, {
    sessionID,
    alias: spec.alias ?? spec.project.label,
    project: spec.project.label,
    directory: spec.project.directory,
    text: spec.text,
    agent: spec.agent,
    model: spec.model,
  });
  return sessionID;
}

/** `/task <project> <text>`: create a session in the project and prompt it. */
async function sendTask(ctx: AppContext, rest: string): Promise<void> {
  const lang = ctx.config.language;
  const projects = await listProjects(ctx);
  if (projects.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "taskNoProjects"));
    return;
  }

  const args = splitTaskArgs(rest);
  if (!args) {
    await ctx.telegram.sendMessage(
      [t(lang, "taskNoText"), t(lang, "projectsList", { list: projectsHint(ctx, projects) })].join("\n")
    );
    return;
  }

  const { alias, text } = args;
  const project = await resolveProject(ctx, alias);
  if (!project) {
    await ctx.telegram.sendMessage(
      t(lang, "taskUnknown", { project: escapeHtml(alias), list: projectsHint(ctx, projects) })
    );
    return;
  }
  if (text === "") {
    await ctx.telegram.sendMessage(t(lang, "taskNoText"));
    return;
  }

  await createTask(ctx, { alias, project, text });
}

/** Start the task collected in `taskDraft` (agent/model aware). */
async function sendTaskFromDraft(ctx: AppContext, text: string): Promise<void> {
  const draft = ctx.taskDraft;
  if (!draft) return;
  const project = draft.directory
    ? { directory: draft.directory, label: draft.project ?? draft.alias }
    : ((await resolveProject(ctx, draft.alias)) ?? {
        directory: ctx.root,
        label: draft.project ?? draft.alias,
      });
  ctx.taskDraft = undefined;
  if (draft.askWhen) {
    ctx.scheduleDraft = {
      alias: draft.alias,
      project: project.label,
      directory: project.directory,
      text,
      agent: draft.agent,
      model: draft.model,
      at: Date.now(),
    };
    await sendSchedulePicker(ctx);
    return;
  }
  await createTask(ctx, {
    alias: draft.alias,
    project,
    text,
    agent: draft.agent,
    model: draft.model,
  });
}

function sessionElapsed(
  lang: AppContext["config"]["language"],
  session: V2SessionInfo,
  now: number
): string {
  const busy = session.time?.busy ?? session.time?.updated ?? now;
  const idle = session.time?.idle ?? 0;
  // A finished session reports idle after busy: show the run duration, not
  // the time since it started. A running one has no newer idle yet.
  return formatElapsed((idle > busy ? idle : now) - busy, lang);
}

/** One child row inside the running screen. */
function runningChildLine(
  ctx: AppContext,
  child: V2SessionInfo,
  now: number,
  orphan: boolean
): string {
  const lang = ctx.config.language;
  return t(lang, orphan ? "runningOrphanLine" : "runningChildLine", {
    title: `<b>${escapeHtml(truncate(child.title ?? child.id, 60))}</b>`,
    agent: escapeHtml(child.agent ?? "—"),
    project: escapeHtml(
      projectLabel(child.location?.directory ?? child.directory ?? ctx.root)
    ),
    elapsed: sessionElapsed(lang, child, now),
    cost: formatCost(child.cost ?? 0),
  });
}

/**
 * "Running now" tree: top-level tasks with their live subagents plus active
 * subagents whose parent is outside the scanned list. The latter are shown as
 * first-class rows so a task can never look idle just because the parent page
 * is old or belongs to another project.
 */
async function renderRunning(
  ctx: AppContext
): Promise<{ text: string; buttons: InlineButton[][] } | undefined> {
  const lang = ctx.config.language;
  const now = Date.now();
  const listed = await listAllSessions(ctx);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const sessions = listed
    .filter(
      (session) =>
        typeof session.id === "string" && !session.parentID && view.running.has(session.id)
    )
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
    .slice(0, 6);
  const orphans = view.orphans
    .filter((session) => typeof session.id === "string")
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
    .slice(0, 4);
  if (sessions.length === 0 && orphans.length === 0) return undefined;

  const lines = [`<b>${t(lang, "runningTitle")}</b>`];
  const buttons: InlineButton[][] = [];
  for (const session of sessions) {
    const title = session.title ?? session.id;
    if (session.title) ctx.sessionTitles.set(session.id, session.title);
    const started = session.time?.busy ?? session.time?.updated ?? now;
    lines.push(
      t(lang, "runningLine", {
        session: `<b>${escapeHtml(truncate(title, 60))}</b>`,
        project: escapeHtml(
          projectLabel(session.location?.directory ?? session.directory ?? ctx.root)
        ),
        elapsed: formatElapsed(now - started, lang),
        cost: formatCost(session.cost ?? 0),
      })
    );
    buttons.push([
      { text: `⏹ ${truncate(title, 24)}`, callback_data: `abort:${session.id}`.slice(0, 64) },
    ]);
    const children = (view.children.get(session.id) ?? [])
      .filter((child) => typeof child.id === "string")
      .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
      .slice(0, 3);
    for (const child of children) {
      if (child.title) ctx.sessionTitles.set(child.id, child.title);
      lines.push(runningChildLine(ctx, child, now, false));
      buttons.push([
        {
          text: `🌿 ${truncate(child.title ?? child.id, 30)}`,
          callback_data: `sub:${child.id}`.slice(0, 64),
        },
      ]);
    }
  }
  if (orphans.length > 0) {
    lines.push("", `<b>${t(lang, "runningOrphansHeader")}</b>`);
    for (const child of orphans) {
      if (child.title) ctx.sessionTitles.set(child.id, child.title);
      lines.push(runningChildLine(ctx, child, now, true));
      buttons.push([
        {
          text: `🌿 ${truncate(child.title ?? child.id, 30)}`,
          callback_data: `sub:${child.id}`.slice(0, 64),
        },
      ]);
    }
  }
  lines.push("", t(lang, "runningHint"));
  buttons.push([
    { text: t(lang, "refreshButton"), callback_data: "runlist" },
    menuButton(lang),
  ]);
  return {
    text: truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
    buttons,
  };
}

async function sendRunning(ctx: AppContext): Promise<void> {
  const view = await renderRunning(ctx);
  if (!view) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "runningEmpty"), {
      buttons: [navRow(ctx)],
    });
    return;
  }
  await ctx.telegram.sendMessage(view.text, { buttons: view.buttons });
}

async function refreshRunning(ctx: AppContext, messageId: number | undefined): Promise<void> {
  const view = await renderRunning(ctx);
  if (!view) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "runningEmpty"), {
      buttons: [navRow(ctx)],
    });
    return;
  }
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, view.text, { buttons: view.buttons });
  }
}

/** Render one page of a long assistant answer. */
function renderAnswerPage(
  lang: AppContext["config"]["language"],
  title: string,
  pages: string[],
  page: number
): string {
  const total = pages.length;
  const head = t(lang, "lastHeader", { session: escapeHtml(truncate(title, 80)) });
  const label = total > 1 ? `\n<i>${t(lang, "answerPageLabel", { page: String(page + 1), total: String(total) })}</i>` : "";
  const body = pages[page] ?? "";
  // A single long prose page collapses behind "show more"; code stays open
  // because Telegram forbids <pre> inside a blockquote.
  const collapsed =
    total === 1 && body.length > 1_200 && !body.includes("<pre>") && !body.includes("<blockquote");
  const framed = collapsed ? `<blockquote expandable>${body}</blockquote>` : body;
  return `${head}${label}\n\n${framed}`;
}

/** Telegram rejects the whole message when HTML entities are malformed. */
function entityParseError(error: unknown): boolean {
  return (
    error instanceof TelegramError &&
    /parse entities|unsupported start tag|unmatched end tag|unclosed|can't find end tag/i.test(
      error.message
    )
  );
}

/** Send a rendered answer, falling back to literal text if HTML is rejected. */
async function sendAnswerMessage(
  ctx: AppContext,
  html: string,
  buttons: InlineButton[][]
): Promise<number | undefined> {
  try {
    return await ctx.telegram.sendMessage(html, { buttons });
  } catch (error) {
    if (!entityParseError(error)) throw error;
    ctx.logError(`answer HTML rejected, sending plain text: ${String(error)}`);
    return ctx.telegram.sendMessage(htmlToPlain(html), { buttons, plain: true });
  }
}

/** Same fallback for in-place page turns. */
async function editAnswerMessage(
  ctx: AppContext,
  messageId: number,
  html: string,
  buttons: InlineButton[][]
): Promise<void> {
  try {
    await ctx.telegram.editMessageText(messageId, html, { buttons });
  } catch (error) {
    if (!entityParseError(error)) throw error;
    ctx.logError(`answer HTML rejected on edit, sending plain text: ${String(error)}`);
    await ctx.telegram.editMessageText(messageId, htmlToPlain(html), { buttons, plain: true });
  }
}

function answerPageButtons(
  lang: AppContext["config"]["language"],
  page: number,
  total: number,
  sessionID: string,
  options: { speak?: boolean } = {}
): InlineButton[][] {
  const rows: InlineButton[][] = [];
  if (total > 1) {
    const nav: InlineButton[] = [];
    if (page > 0) nav.push({ text: t(lang, "answerPrev"), callback_data: "ap:prev" });
    if (page < total - 1) nav.push({ text: t(lang, "answerNext"), callback_data: "ap:next" });
    if (nav.length > 0) rows.push(nav);
  }
  rows.push([
    { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
    { text: t(lang, "backToSessions"), callback_data: "slist" },
  ]);
  // Full answer as a .md file — the only way to keep long code intact.
  const extra: InlineButton[] = [
    { text: t(lang, "answerFileButton"), callback_data: `af:${sessionID}` },
  ];
  if (options.speak === true) {
    extra.push({ text: t(lang, "speakButton"), callback_data: `speak:${sessionID}` });
  }
  rows.push(extra);
  return rows;
}

/** Everything the session card needs, from the live list (directory, cost). */
async function sessionCardData(
  ctx: AppContext,
  sessionID: string
): Promise<{
  title: string;
  directory?: string;
  cost: number;
  archived: boolean;
  known?: V2SessionInfo;
  children: V2SessionInfo[];
}> {
  const listed = await listAllSessions(ctx);
  const known = listed.find((session) => session.id === sessionID);
  const title =
    known?.title ?? ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title ?? sessionID;
  if (known?.title) ctx.sessionTitles.set(sessionID, known.title);
  return {
    title,
    directory: known?.location?.directory ?? known?.directory ?? ctx.sessionDirs.get(sessionID),
    cost: known?.cost ?? 0,
    archived: known?.archived === true,
    known,
    children: listed.filter((session) => session.parentID === sessionID),
  };
}

/** One action card for a single session (reply, answer, manage, mute). */
async function sendSessionCard(
  ctx: AppContext,
  sessionID: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const directory = data.directory;
  const muteKeys = [
    sessionMuteKey(sessionID),
    ...(directory ? [projectMuteKey(dirKey(directory))] : []),
  ];
  const mutedUntil = mutedBy(ctx.lockDir, muteKeys);
  const lines = [
    t(lang, "sessionCard", {
      session: `<b>${escapeHtml(truncate(data.title, 80))}</b>`,
      project: escapeHtml(projectLabel(directory ?? ctx.root)),
      cost: formatCost(data.cost),
      id: `<code>${escapeHtml(sessionID)}</code>`,
    }),
  ];
  if (data.archived) lines.push(t(lang, "archivedLabel"));
  if (mutedUntil !== undefined) {
    lines.push(t(lang, "cardMuted", { until: escapeHtml(formatMuteUntil(mutedUntil, lang)) }));
  }

  const rows: InlineButton[][] = [
    [
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
      { text: t(lang, "menuLast"), callback_data: `last:${sessionID}` },
    ],
    ...(data.children.length > 0
      ? [
          [
            {
              text: t(lang, "subagentsButton", { count: String(data.children.length) }),
              callback_data: `subl:${sessionID}`.slice(0, 64),
            },
          ],
        ]
      : []),
    [
      { text: t(lang, "renameButton"), callback_data: `sxr:${sessionID}` },
      {
        text: t(lang, data.archived ? "unarchiveButton" : "archiveButton"),
        callback_data: `sxa:${sessionID}`,
      },
    ],
    [
      { text: t(lang, "compactButton"), callback_data: `sxc:${sessionID}` },
      { text: t(lang, "forkButton"), callback_data: `sxf:${sessionID}` },
    ],
    [
      { text: t(lang, "undoButton"), callback_data: `sxu:${sessionID}` },
      { text: t(lang, "deleteButton"), callback_data: `sxd:${sessionID}` },
    ],
    [
      { text: t(lang, "mute1h"), callback_data: `sxm:${sessionID}:1h` },
      { text: t(lang, "mute3h"), callback_data: `sxm:${sessionID}:3h` },
    ],
    [
      { text: t(lang, "muteMorning"), callback_data: `sxm:${sessionID}:am` },
      { text: t(lang, "muteProjectButton"), callback_data: `sxp:${sessionID}` },
    ],
  ];
  if (mutedUntil !== undefined) {
    rows.push([{ text: t(lang, "unmuteButton"), callback_data: `sxn:${sessionID}` }]);
  }
  rows.push([{ text: t(lang, "sessionControls"), callback_data: `sxctl:${sessionID}` }]);
  rows.push([{ text: t(lang, "backToSessions"), callback_data: "slist" }, menuButton(lang)]);

  const text = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    try {
      await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
    } catch {
      const sent = await ctx.telegram.sendMessage(text, { buttons: rows });
      rememberReplyTarget(ctx, sent, sessionID);
    }
  } else {
    const sent = await ctx.telegram.sendMessage(text, { buttons: rows });
    // Replying to a session card continues that session.
    rememberReplyTarget(ctx, sent, sessionID);
  }
}

/** Detail card for a subagent: parent, agent, model, live status, answer. */
async function sendSubagentCard(
  ctx: AppContext,
  sessionID: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const listed = await listAllSessions(ctx);
  const known = listed.find((session) => session.id === sessionID);
  const title =
    known?.title ??
    ctx.sessionTitles.get(sessionID) ??
    (await sessionInfo(ctx, sessionID))?.title ??
    sessionID;
  if (!known) {
    const text = t(lang, "subagentGone");
    const buttons: InlineButton[][] = [
      [{ text: t(lang, "runningTitle"), callback_data: "runlist" }],
    ];
    if (messageId !== undefined) {
      try {
        await ctx.telegram.editMessageText(messageId, text, { buttons });
      } catch {
        await ctx.telegram.sendMessage(text, { buttons });
      }
    } else {
      await ctx.telegram.sendMessage(text, { buttons });
    }
    return;
  }
  if (known.title) ctx.sessionTitles.set(sessionID, known.title);
  const parentID = known.parentID;
  const parent =
    (parentID ? listed.find((session) => session.id === parentID) : undefined) ??
    (parentID
      ? { id: parentID, title: ctx.sessionTitles.get(parentID) ?? parentID } as V2SessionInfo
      : undefined);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const active = view.running.has(sessionID);
  const started = known.time?.busy ?? known.time?.updated ?? Date.now();
  const status = active
    ? t(lang, "subagentRunning", {
        elapsed: formatElapsed(Date.now() - started, lang),
      })
    : known.outcome === "succeeded" || known.time?.idle
      ? t(lang, "subagentDone")
      : known.outcome === "interrupted"
        ? t(lang, "subagentStopped")
        : t(lang, "subagentDone");
  const model = known.model
    ? [known.model.providerID, known.model.id].filter(Boolean).join("/")
    : undefined;
  const lines = [
    `<b>${t(lang, "subagentCardTitle")}</b>`,
    `<b>${escapeHtml(truncate(title, 80))}</b>`,
    parent
      ? t(lang, "subagentParent", {
          parent: `<b>${escapeHtml(truncate(parent.title ?? parent.id, 60))}</b>`,
        })
      : "",
    t(lang, "subagentAgent", { agent: escapeHtml(known.agent ?? "—") }),
    model ? t(lang, "subagentModel", { model: `<code>${escapeHtml(model)}</code>` }) : "",
    t(lang, "subagentStatus", { status }),
    t(lang, "subagentCost", {
      cost: formatCost(known.cost ?? 0),
      input: compactTokens(known.tokens?.input ?? 0),
      output: compactTokens(known.tokens?.output ?? 0),
    }),
  ].filter((line) => line !== "");

  const parentKnown =
    parentID !== undefined && listed.some((session) => session.id === parentID);
  const rows: InlineButton[][] = [
    [
      { text: t(lang, "subagentAnswer"), callback_data: `last:${sessionID}`.slice(0, 64) },
      {
        text: t(lang, active ? "subagentAbort" : "refreshButton"),
        callback_data: (active ? `abort:${sessionID}` : `sub:${sessionID}`).slice(0, 64),
      },
    ],
    [
      {
        text: t(lang, parentKnown ? "subagentBack" : "subagentBackList"),
        callback_data: (parentKnown ? `subp:${parentID}` : "runlist").slice(0, 64),
      },
      ...(active
        ? [{ text: t(lang, "refreshButton"), callback_data: `sub:${sessionID}`.slice(0, 64) }]
        : []),
    ],
  ];
  const text = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    try {
      await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
    } catch {
      const sent = await ctx.telegram.sendMessage(text, { buttons: rows });
      rememberReplyTarget(ctx, sent, parentID ?? sessionID);
    }
  } else {
    const sent = await ctx.telegram.sendMessage(text, { buttons: rows });
    // Replying to a subagent card continues its parent session.
    rememberReplyTarget(ctx, sent, parentID ?? sessionID);
  }
}

/** All subagents of one parent session, active first. */
async function sendSubagentList(
  ctx: AppContext,
  parentID: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const listed = await listAllSessions(ctx);
  const parent = listed.find((session) => session.id === parentID);
  const parentTitle =
    parent?.title ??
    ctx.sessionTitles.get(parentID) ??
    (await sessionInfo(ctx, parentID))?.title ??
    parentID;
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const now = Date.now();
  const children = listed
    .filter((session) => session.parentID === parentID && typeof session.id === "string")
    .sort(
      (a, b) =>
        Number(view.running.has(b.id)) - Number(view.running.has(a.id)) ||
        (b.time?.updated ?? 0) - (a.time?.updated ?? 0)
    )
    .slice(0, 8);
  const lines = [
    `<b>${t(lang, "subagentsHeader")}</b>`,
    `<b>${escapeHtml(truncate(parentTitle, 80))}</b>`,
  ];
  const buttons: InlineButton[][] = [];
  for (const child of children) {
    if (child.title) ctx.sessionTitles.set(child.id, child.title);
    const running = view.running.has(child.id);
    const marker = running ? "▶" : child.outcome === "succeeded" ? "✅" : "•";
    lines.push(
      `${marker} ${escapeHtml(truncate(child.title ?? child.id, 70))}` +
        ` · ${escapeHtml(child.agent ?? "—")} · ${sessionElapsed(lang, child, now)} · ${formatCost(child.cost ?? 0)}`
    );
    buttons.push([
      {
        text: `🌿 ${truncate(child.title ?? child.id, 30)}`,
        callback_data: `sub:${child.id}`.slice(0, 64),
      },
    ]);
  }
  if (children.length === 0) lines.push("", t(lang, "subagentsEmpty"));
  buttons.push([
    {
      text: t(lang, "subagentBack"),
      callback_data: `subp:${parentID}`.slice(0, 64),
    },
    {
      text: t(lang, "refreshButton"),
      callback_data: `subl:${parentID}`.slice(0, 64),
    },
  ]);
  const text = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    try {
      await ctx.telegram.editMessageText(messageId, text, { buttons });
    } catch {
      await ctx.telegram.sendMessage(text, { buttons });
    }
  } else {
    await ctx.telegram.sendMessage(text, { buttons });
  }
}

/** Mute expiry for a card button code. */
export function muteExpiry(code: string, now = Date.now()): number | undefined {
  if (code === "1h") return now + 3_600_000;
  if (code === "3h") return now + 3 * 3_600_000;
  if (code === "am") {
    const date = new Date(now);
    date.setDate(date.getDate() + 1);
    date.setHours(9, 0, 0, 0);
    return date.getTime();
  }
  return undefined;
}

/** Show the last assistant text of exactly one session, paginated. */
async function sendSessionLast(
  ctx: AppContext,
  sessionID: string,
  title?: string
): Promise<void> {
  const lang = ctx.config.language;
  const known = title ?? ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title;
  const shown = known ?? sessionID;
  if (known) ctx.sessionTitles.set(sessionID, known);
  const text = await lastAssistantText(ctx, sessionID);
  if (!text) {
    await ctx.telegram.sendMessage(t(lang, "lastEmpty"), {
      buttons: [
        [
          { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
          { text: t(lang, "backToSessions"), callback_data: "slist" },
        ],
      ],
    });
    return;
  }
  const pages = paginateBlocks(
    markdownToBlocks(text, { language: lang }),
    Math.max(1_200, Math.min(3_600, ctx.config.maxMessageChars - 300))
  );
  const messageId = await sendAnswerMessage(
    ctx,
    renderAnswerPage(lang, shown, pages, 0),
    answerPageButtons(lang, 0, pages.length, sessionID, { speak: canSpeak(ctx) })
  );
  if (messageId !== undefined) {
    ctx.answerPages.set(messageId, { pages, page: 0, title: shown, sessionID, source: text });
    while (ctx.answerPages.size > 200) {
      const oldest = ctx.answerPages.keys().next().value;
      if (oldest === undefined) break;
      ctx.answerPages.delete(oldest);
    }
  }
  // Replying to this transcript continues the same session.
  rememberReplyTarget(ctx, messageId, sessionID);
}

/** Flip one page of an answer view in place. */
async function turnAnswerPage(
  ctx: AppContext,
  messageId: number | undefined,
  direction: "prev" | "next"
): Promise<boolean> {
  if (messageId === undefined) return false;
  const view = ctx.answerPages.get(messageId);
  if (!view) return false;
  const next = Math.max(
    0,
    Math.min(view.pages.length - 1, view.page + (direction === "next" ? 1 : -1))
  );
  if (next === view.page) return true;
  view.page = next;
  await editAnswerMessage(
    ctx,
    messageId,
    renderAnswerPage(ctx.config.language, view.title, view.pages, next),
    answerPageButtons(ctx.config.language, next, view.pages.length, view.sessionID, {
      speak: canSpeak(ctx),
    })
  );
  return true;
}

/**
 * `/last [project|session]`: pick a session and show its last assistant reply.
 * A bare session id shows that session immediately.
 */
async function sendLast(ctx: AppContext, rest: string): Promise<void> {
  const lang = ctx.config.language;
  const token = rest.trim();
  if (/^ses_[A-Za-z0-9]+$/.test(token)) {
    const info = await sessionInfo(ctx, token);
    await sendSessionLast(ctx, token, info?.title);
    return;
  }
  const project = await projectFor(ctx, token);
  if (token !== "" && !project) {
    const projects = await listProjects(ctx);
    await ctx.telegram.sendMessage(
      t(lang, "taskUnknown", { project: escapeHtml(token), list: projectsHint(ctx, projects) })
    );
    return;
  }

  const listed = await listAllSessions(ctx);
  const active = runningIDs(listed, await activeSessionIDs(ctx));
  const sessions = listed
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .filter(
      (session) =>
        !project ||
        dirKey(session.location?.directory ?? session.directory ?? "") ===
          dirKey(project.directory)
    )
    .sort(
      (a, b) =>
        Number(isRunning(b, active)) - Number(isRunning(a, active)) ||
        (b.time?.updated ?? 0) - (a.time?.updated ?? 0)
    )
    .slice(0, 6);
  if (sessions.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "lastNoSession"), { buttons: [navRow(ctx)] });
    return;
  }

  const lines = [t(lang, "lastPick")];
  if (project) lines.push(`${t(lang, "project")}: <b>${escapeHtml(project.label)}</b>`);
  const buttons = sessions.map((session, index) => {
    const title = truncate(session.title ?? session.id, 40);
    if (session.title) ctx.sessionTitles.set(session.id, session.title);
    const time = sessionTime(ctx, session.time?.updated);
    lines.push(
      `${isRunning(session, active) ? "▶" : "•"} <b>${index + 1}.</b> ${escapeHtml(
        truncate(session.title ?? session.id, 90)
      )}` + (time ? ` <i>${escapeHtml(time)}</i>` : "")
    );
    return [
      {
        text: `📄 ${isRunning(session, active) ? "▶ " : ""}${title}`,
        callback_data: `last:${session.id}`,
      },
    ];
  });
  buttons.push([menuButton(lang)]);
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons,
  });
}

/** `/abort [project]`: interrupt the project's newest session. */
async function sendAbort(ctx: AppContext, rest: string): Promise<void> {
  const lang = ctx.config.language;
  const token = rest.trim();
  const project = await projectFor(ctx, token);
  if (token !== "" && !project) {
    const projects = await listProjects(ctx);
    await ctx.telegram.sendMessage(
      t(lang, "taskUnknown", { project: escapeHtml(token), list: projectsHint(ctx, projects) })
    );
    return;
  }

  const sessions = await listAllSessions(ctx);
  const view = runningSessionView(sessions, await activeSessionIDs(ctx));
  const byRecent = (a: V2SessionInfo, b: V2SessionInfo): number =>
    (b.time?.updated ?? 0) - (a.time?.updated ?? 0);
  const session =
    (project
      ? activeSession(sessions, project.directory, view.running)
      : sessions
          .filter(
            (item) =>
              typeof item.id === "string" && !item.parentID && view.running.has(item.id)
          )
          .sort(byRecent)[0]) ??
    (project
      ? view.orphans
          .filter(
            (item) =>
              dirKey(item.location?.directory ?? item.directory ?? "") ===
              dirKey(project.directory)
          )
          .sort(byRecent)[0]
      : view.orphans.sort(byRecent)[0]);
  if (!session) {
    await ctx.telegram.sendMessage(t(lang, "abortNothing"), { buttons: [navRow(ctx)] });
    return;
  }

  const interrupt = ctx.client.session?.interrupt;
  if (!interrupt) throw new Error("session.interrupt is not available on this host");
  await interrupt({ sessionID: session.id });
  await ctx.telegram.sendMessage(
    t(lang, "aborted", { session: escapeHtml(truncate(session.title ?? session.id, 80)) }),
    { buttons: [navRow(ctx)] }
  );
}

/** Localized "13.12, 21:05" timestamp for the session picker. */
function sessionTime(ctx: AppContext, updated: number | undefined): string {
  if (!updated) return "";
  const locale: Record<string, string> = {
    en: "en-GB",
    it: "it-IT",
    ru: "ru-RU",
    zh: "zh-CN",
  };
  try {
    return new Date(updated).toLocaleString(locale[ctx.config.language] ?? "en-GB", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(updated).toISOString().slice(0, 16).replace("T", " ");
  }
}

/** A session is running when the last busy mark is newer than the last idle one. */
function isRunning(session: V2SessionInfo, active?: Set<string>): boolean {
  return active?.has(session.id) === true || (session.time?.busy ?? 0) > (session.time?.idle ?? 0);
}

/**
 * Host active map plus the parents of active subagents: while the AI waits for
 * a `task` tool, the parent session has no busy timestamp of its own but is
 * still running, so it must appear in the lists and the abort picker.
 */
function runningIDs(sessions: V2SessionInfo[], active: Set<string>): Set<string> {
  return runningSessionView(sessions, active).running;
}

async function titleOf(ctx: AppContext, sessionID: string): Promise<string> {
  const cached = ctx.sessionTitles.get(sessionID);
  if (cached) return cached;
  const info = await sessionInfo(ctx, sessionID);
  return info?.title ?? sessionID;
}

/**
 * Admit a user message into an existing session and confirm it in the chat.
 * The delivery mode comes from the chat settings: `steer` also reaches a
 * session that is still running (at its next model call), so the owner can
 * correct the agent mid-task from the phone; `queue` waits for the current turn.
 */
async function promptSession(
  ctx: AppContext,
  sessionID: string,
  title: string,
  text: string,
  files?: PromptFileAttachment[]
): Promise<void> {
  const prompt = ctx.client.session?.prompt;
  if (!prompt) throw new Error("session.prompt is not available on this host");
  await maybeAutoCompact(ctx, sessionID);
  await prompt({
    sessionID,
    text,
    delivery: deliveryMode(ctx),
    ...(files && files.length > 0 ? { files } : {}),
  });
  await ctx.telegram.sendMessage(
    t(ctx.config.language, "replySent", {
      session: `<b>${escapeHtml(truncate(title, 80))}</b>`,
    })
  );
}

/** Compact a session before a prompt when its context estimate crosses the set threshold. */
async function maybeAutoCompact(ctx: AppContext, sessionID: string): Promise<void> {
  const percent = ctx.config.context.autoCompactPercent;
  if (percent <= 0) return;
  const compact = ctx.client.session?.compact;
  if (!compact) return;
  const [estimate, limit] = await Promise.all([
    estimateContext(ctx, sessionID),
    modelContextLimit(ctx, sessionID),
  ]);
  if (!estimate || !limit || estimate.messages < 3) return;
  if (estimate.tokens * 100 < limit * percent) return;
  try {
    await compact({ sessionID });
    ctx.log(
      `auto-compacted ${sessionID}: ~${estimate.tokens} of ${limit} tokens (${percent}%)`
    );
  } catch (error) {
    ctx.logError(`auto-compact failed: ${String(error)}`);
  }
}

/* -------------------- per-session controls and tools -------------------- */

function autoCompactValue(ctx: AppContext): string {
  const percent = ctx.config.context.autoCompactPercent;
  return percent > 0 ? `${percent}%` : t(ctx.config.language, "contextOff");
}

/** Host model list for one project directory, cached per directory. */
async function modelsFor(ctx: AppContext, directory: string | undefined): Promise<V2ModelInfo[]> {
  const key = directory ?? "";
  ctx.controlModels ??= new Map();
  const cached = ctx.controlModels.get(key);
  if (cached) return cached;
  const list = ctx.client.model?.list;
  let items: V2ModelInfo[] = [];
  try {
    const page = list ? await list({ directory, type: "chat" }) : undefined;
    const raw = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    items = raw.filter(
      (model): model is V2ModelInfo =>
        typeof model?.modelID === "string" &&
        typeof model?.providerID === "string" &&
        model.enabled !== false &&
        (model.type === undefined || model.type === "chat")
    );
  } catch (error) {
    ctx.logError(`model.list failed: ${String(error)}`);
  }
  ctx.controlModels.set(key, items);
  return items;
}

/** Host agent list for one project directory, cached per directory. */
async function agentsFor(ctx: AppContext, directory: string | undefined): Promise<V2AgentInfo[]> {
  const key = directory ?? "";
  ctx.controlAgents ??= new Map();
  const cached = ctx.controlAgents.get(key);
  if (cached) return cached;
  const list = ctx.client.agent?.list;
  let items: V2AgentInfo[] = [];
  try {
    const page = list ? await list({ directory }) : undefined;
    const raw = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    items = raw.filter(
      (agent): agent is V2AgentInfo =>
        typeof agent?.id === "string" && !agent.hidden && agent.mode !== "subagent"
    );
  } catch (error) {
    ctx.logError(`agent.list failed: ${String(error)}`);
  }
  ctx.controlAgents.set(key, items);
  return items;
}

function modelLabel(model: V2ModelInfo): string {
  return model.name ?? model.modelID ?? "?";
}

/** Context meter text plus the model/agent lines of the controls card. */
async function controlsBody(
  ctx: AppContext,
  sessionID: string
): Promise<{ text: string; directory?: string; known?: V2SessionInfo }> {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  let known = data.known;
  if (!known) {
    const get = ctx.client.session?.get;
    if (get) {
      try {
        known = (await get({ sessionID })) as V2SessionInfo | undefined;
      } catch {
        // best effort: the card still renders without the runtime details
      }
    }
  }
  const [estimate, limit, providers, models] = await Promise.all([
    estimateContext(ctx, sessionID),
    modelContextLimit(ctx, sessionID),
    providersFor(ctx, data.directory),
    modelsFor(ctx, data.directory),
  ]);
  const knownModel = known?.model;
  const modelInfo = knownModel
    ? models.find((model) => model.modelID === knownModel.id && model.providerID === knownModel.providerID)
    : undefined;
  const modelText = knownModel
    ? displayModel(providers, {
        providerID: knownModel.providerID,
        id: knownModel.id,
        name: modelInfo?.name ?? modelInfo?.modelID,
      })
    : "—";
  const lines = [
    t(lang, "controlsTitle", { session: `<b>${escapeHtml(truncate(data.title, 80))}</b>` }),
    t(lang, "controlsModelLine", {
      model: escapeHtml(modelText),
    }),
    t(lang, "controlsEffortLine", {
      effort: escapeHtml(knownModel ? variantLabel(lang, knownModel.variant) : "—"),
    }),
    t(lang, "controlsAgentLine", {
      agent: escapeHtml(known?.agent ?? ctx.sessionAgents.get(sessionID) ?? "—"),
    }),
  ];
  if (estimate && limit) {
    const percent = Math.max(1, Math.min(999, Math.round((estimate.tokens * 100) / limit)));
    lines.push(
      t(lang, "controlsContextLine", {
        used: compactTokens(estimate.tokens),
        limit: compactTokens(limit),
        percent: String(percent),
      })
    );
  } else if (estimate) {
    lines.push(
      t(lang, "controlsContextOnly", {
        used: compactTokens(estimate.tokens),
        messages: String(estimate.messages),
      })
    );
  } else {
    lines.push(t(lang, "controlsContextNone"));
  }
  lines.push(t(lang, "controlsAutoHint", { value: autoCompactValue(ctx) }));
  return {
    text: truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
    directory: data.directory,
    known,
  };
}

/** Per-session controls: model, agent, context, export, git and files. */
async function sendSessionControls(
  ctx: AppContext,
  sessionID: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const body = await controlsBody(ctx, sessionID);
  const rows: InlineButton[][] = [
    [
      { text: t(lang, "controlsModelButton"), callback_data: `sxml:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsAgentButton"), callback_data: `sxag:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsEffortButton"), callback_data: `sxef:${sessionID}`.slice(0, 64) },
    ],
    [
      { text: t(lang, "controlsExportButton"), callback_data: `sxex:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsGitButton"), callback_data: `sxgi:${sessionID}`.slice(0, 64) },
    ],
    [
      { text: t(lang, "controlsFilesButton"), callback_data: `sxfb:${sessionID}`.slice(0, 64) },
      { text: t(lang, "compactButton"), callback_data: `sxc:${sessionID}`.slice(0, 64) },
    ],
    [
      { text: t(lang, "commandsButton"), callback_data: `cmdl:${sessionID}:0`.slice(0, 64) },
      { text: t(lang, "skillsButton"), callback_data: `skll:${sessionID}:0`.slice(0, 64) },
    ],
    [
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}`.slice(0, 64) },
      { text: t(lang, "backButton"), callback_data: `sx:${sessionID}`.slice(0, 64) },
    ],
    [menuButton(lang)],
  ];
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, body.text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(body.text, { buttons: rows });
  }
}

/** Model picker for a live session (six per page) with a text search filter. */
async function sendSessionModelPicker(
  ctx: AppContext,
  sessionID: string,
  page: number,
  messageId?: number,
  query?: string
): Promise<void> {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const models = await modelsFor(ctx, data.directory);
  if (models.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "modelNone"), {
      buttons: [[{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}` }]],
    });
    return;
  }
  if (query !== undefined) {
    ctx.sessionModelQueries ??= new Map();
    const trimmed = query.trim();
    if (trimmed) ctx.sessionModelQueries.set(sessionID, trimmed);
    else ctx.sessionModelQueries.delete(sessionID);
  }
  const filter = (ctx.sessionModelQueries?.get(sessionID) ?? "").trim();
  const providers = await providersFor(ctx, data.directory);
  const entries: { model: V2ModelInfo; index: number }[] = [];
  models.forEach((model, index) => {
    if (matchesModelQuery(providers, model, filter)) entries.push({ model, index });
  });
  const searchRow: InlineButton[] = [
    { text: t(lang, "modelSearchButton").slice(0, 30), callback_data: `sms:${sessionID}`.slice(0, 64) },
  ];
  if (filter) {
    searchRow.push({
      text: t(lang, "modelSearchClear").slice(0, 30),
      callback_data: `smq:${sessionID}`.slice(0, 64),
    });
  }
  const backButton: InlineButton = {
    text: t(lang, "backButton"),
    callback_data: `sxctl:${sessionID}`.slice(0, 64),
  };
  if (entries.length === 0) {
    const emptyText = [
      `<b>${t(lang, "modelPickerTitle", { session: escapeHtml(truncate(data.title, 60)) })}</b>`,
      t(lang, "modelSearchActive", { query: `<code>${escapeHtml(truncate(filter, 60))}</code>` }),
      t(lang, "modelSearchEmpty"),
    ].join("\n");
    const emptyRows = [searchRow, [backButton]];
    if (messageId !== undefined) {
      await ctx.telegram.editMessageText(messageId, emptyText, { buttons: emptyRows });
    } else {
      await ctx.telegram.sendMessage(emptyText, { buttons: emptyRows });
    }
    return;
  }
  const perPage = 6;
  const pages = Math.max(1, Math.ceil(entries.length / perPage));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const current = data.known?.model;
  const rows: InlineButton[][] = [searchRow];
  for (
    let pos = safePage * perPage;
    pos < Math.min(entries.length, (safePage + 1) * perPage);
    pos++
  ) {
    const { model, index } = entries[pos]!;
    const active =
      current?.id === model.modelID && current?.providerID === model.providerID ? "✅ " : "";
    rows.push([
      {
        text: `${active}${displayModel(providers, model)}`.slice(0, 56),
        callback_data: `sxms:${sessionID}:${index}`.slice(0, 64),
      },
    ]);
  }
  if (pages > 1) {
    const nav: InlineButton[] = [];
    if (safePage > 0) {
      nav.push({
        text: "‹",
        callback_data: `sxml:${sessionID}:${safePage - 1}`.slice(0, 64),
      });
    }
    nav.push({ text: `${safePage + 1}/${pages}`, callback_data: `sxml:${sessionID}:${safePage}`.slice(0, 64) });
    if (safePage + 1 < pages) {
      nav.push({
        text: "›",
        callback_data: `sxml:${sessionID}:${safePage + 1}`.slice(0, 64),
      });
    }
    rows.push(nav);
  }
  rows.push([backButton]);
  const text = [
    `<b>${t(lang, "modelPickerTitle", { session: escapeHtml(truncate(data.title, 60)) })}</b>`,
    ...(filter
      ? [
          t(lang, "modelSearchActive", {
            query: `<code>${escapeHtml(truncate(filter, 60))}</code>`,
          }),
        ]
      : []),
    t(lang, "modelPickerHint"),
  ].join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Effort picker for one model of a live session (default + its variants). */
async function sendSessionEffortPicker(
  ctx: AppContext,
  sessionID: string,
  modelIndex: number,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const models = await modelsFor(ctx, data.directory);
  const model = models[modelIndex];
  const variants = modelVariantIds(model);
  if (!model?.modelID || !model.providerID || variants.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "effortUnavailable"), {
      buttons: [
        [{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) }],
      ],
    });
    return;
  }
  const providers = await providersFor(ctx, data.directory);
  const current = data.known?.model;
  const sameModel = current?.id === model.modelID && current?.providerID === model.providerID;
  const currentVariant = sameModel ? current?.variant : undefined;
  const rows: InlineButton[][] = [
    [
      {
        text: `${sameModel && !currentVariant ? "✅ " : ""}${t(lang, "effortDefault")}`.slice(0, 56),
        callback_data: `sxme:${sessionID}:${modelIndex}:def`.slice(0, 64),
      },
    ],
  ];
  variants.forEach((variant, index) => {
    rows.push([
      {
        text: `${sameModel && currentVariant === variant ? "✅ " : ""}${variantLabel(lang, variant)}`.slice(0, 56),
        callback_data: `sxme:${sessionID}:${modelIndex}:${index}`.slice(0, 64),
      },
    ]);
  });
  rows.push([
    { text: "↩︎", callback_data: `sxml:${sessionID}`.slice(0, 64) },
  ]);
  const text = [
    `<b>${t(lang, "modelPickerTitle", { session: escapeHtml(truncate(data.title, 60)) })}</b>`,
    t(lang, "effortPick"),
    `<i>${escapeHtml(displayModel(providers, model))}</i>`,
  ].join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Agent picker for a live session. */
async function sendSessionAgentPicker(
  ctx: AppContext,
  sessionID: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const agents = await agentsFor(ctx, data.directory);
  if (agents.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "agentNone"), {
      buttons: [[{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}` }]],
    });
    return;
  }
  const current = data.known?.agent ?? ctx.sessionAgents.get(sessionID);
  const rows: InlineButton[][] = agents.slice(0, 12).map((agent, index) => [
    {
      text: `${current === agent.id ? "✅ " : ""}${agent.name ?? agent.id}`.slice(0, 56),
      callback_data: `sxas:${sessionID}:${index}`.slice(0, 64),
    },
  ]);
  rows.push([{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) }]);
  const text = `<b>${t(lang, "agentPickerTitle", {
    session: escapeHtml(truncate(data.title, 60)),
  })}</b>`;
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Export the whole transcript as a Markdown document. */
async function exportTranscript(ctx: AppContext, sessionID: string): Promise<void> {
  const lang = ctx.config.language;
  const title = await titleOf(ctx, sessionID);
  const body = await renderTranscript(ctx, sessionID, title);
  if (!body) {
    await ctx.telegram.sendMessage(t(lang, "exportFailed"));
    return;
  }
  if (body.trim() === "") {
    await ctx.telegram.sendMessage(t(lang, "exportEmpty"));
    return;
  }
  await ctx.telegram.sendDocumentUpload(
    Buffer.from(`${body}\n`, "utf8"),
    `${sessionID}.md`,
    "text/markdown",
    t(lang, "exportCaption", { session: escapeHtml(truncate(title, 60)) })
  );
}

/** Resolve the session whose project supplies commands and skills. */
async function catalogTargetOf(
  ctx: AppContext,
  rest: string
): Promise<{ sessionID: string; title: string; directory: string } | undefined> {
  const token = rest.trim().split(/\s+/)[0] ?? "";
  if (token !== "") {
    if (!/^ses_[A-Za-z0-9]+$/.test(token)) return undefined;
    try {
      const data = await sessionCardData(ctx, token);
      return { sessionID: token, title: data.title, directory: data.directory ?? ctx.root };
    } catch {
      return undefined;
    }
  }
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : undefined;
  const latest = (await listAllSessions(ctx))
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .filter(
      (session) =>
        scope === undefined ||
        dirKey(session.location?.directory ?? session.directory ?? "") === scope
    )
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  if (!latest) return undefined;
  return {
    sessionID: latest.id,
    title: latest.title ?? latest.id,
    directory: latest.location?.directory ?? latest.directory ?? ctx.root,
  };
}

/** Commands and skills of one project; cached briefly because both are static. */
async function loadCatalog(
  ctx: AppContext,
  sessionID: string,
  directory: string
): Promise<{ commands: V2CommandInfo[]; skills: V2SkillInfo[] }> {
  const cached = ctx.catalog;
  if (
    cached &&
    cached.sessionID === sessionID &&
    cached.directory === directory &&
    Date.now() - cached.at < 120_000
  ) {
    return cached;
  }
  const pageOf = async <T>(
    loader: (() => Promise<{ data?: T[] } | T[]>) | undefined
  ): Promise<T[]> => {
    if (!loader) return [];
    try {
      const page = await loader();
      return Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    } catch (error) {
      ctx.logError(`catalog list failed: ${String(error)}`);
      return [];
    }
  };
  const [commandsRaw, skillsRaw] = await Promise.all([
    pageOf<V2CommandInfo>(
      ctx.client.command?.list ? () => ctx.client.command!.list!({ directory }) : undefined
    ),
    pageOf<V2SkillInfo>(
      ctx.client.skill?.list ? () => ctx.client.skill!.list!({ directory }) : undefined
    ),
  ]);
  const commands = commandsRaw
    .filter(
      (item): item is V2CommandInfo =>
        typeof item?.name === "string" && item.name.trim() !== ""
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const skills = skillsRaw
    .filter(
      (item): item is V2SkillInfo =>
        typeof item?.id === "string" &&
        typeof item?.name === "string" &&
        item.name.trim() !== ""
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  ctx.catalog = { sessionID, directory, commands, skills, at: Date.now() };
  return { commands, skills };
}

async function sendCatalog(
  ctx: AppContext,
  target: { sessionID: string; title: string; directory: string },
  tab: "commands" | "skills",
  page: number,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const { commands, skills } = await loadCatalog(ctx, target.sessionID, target.directory);
  const items =
    tab === "commands"
      ? commands.map((item) => ({ label: `/${item.name}`, desc: item.description }))
      : skills.map((item) => ({ label: `/${item.name}`, desc: item.description }));
  const perPage = 8;
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const visible = items.slice(safePage * perPage, safePage * perPage + perPage);
  const lines = [
    t(lang, tab === "commands" ? "commandsTitle" : "skillsTitle", {
      session: `<b>${escapeHtml(truncate(target.title, 60))}</b>`,
    }),
  ];
  if (items.length === 0) {
    lines.push(t(lang, tab === "commands" ? "commandsEmpty" : "skillsEmpty"));
  } else {
    lines.push(t(lang, tab === "commands" ? "commandsHint" : "skillsHint"), "");
    visible.forEach((item, offset) => {
      const index = safePage * perPage + offset;
      const desc = item.desc ? ` — ${escapeHtml(truncate(item.desc, 110))}` : "";
      lines.push(
        `<b>${index + 1}.</b> <code>${escapeHtml(item.label)}</code>${desc}`
      );
    });
  }
  const rows: InlineButton[][] = visible.map((item, offset) => {
    const index = safePage * perPage + offset;
    return [
      {
        text: item.label.slice(0, 52),
        callback_data: `${tab === "commands" ? "cmdgo" : "sklgo"}:${target.sessionID}:${index}`.slice(0, 64),
      },
      {
        text: "⌨️",
        callback_data: `${tab === "commands" ? "cmda" : "sklarg"}:${target.sessionID}:${index}`.slice(0, 64),
      },
    ];
  });
  if (pages > 1) {
    const nav: InlineButton[] = [];
    if (safePage > 0) {
      nav.push({
        text: "‹",
        callback_data: `${tab === "commands" ? "cmdl" : "skll"}:${target.sessionID}:${safePage - 1}`.slice(0, 64),
      });
    }
    nav.push({
      text: `${safePage + 1}/${pages}`,
      callback_data: `${tab === "commands" ? "cmdl" : "skll"}:${target.sessionID}:${safePage}`.slice(0, 64),
    });
    if (safePage + 1 < pages) {
      nav.push({
        text: "›",
        callback_data: `${tab === "commands" ? "cmdl" : "skll"}:${target.sessionID}:${safePage + 1}`.slice(0, 64),
      });
    }
    rows.push(nav);
  }
  rows.push([
    {
      text: t(lang, tab === "commands" ? "commandsTabSkills" : "commandsTabCommands"),
      callback_data: `${tab === "commands" ? "skll" : "cmdl"}:${target.sessionID}:0`.slice(0, 64),
    },
  ]);
  rows.push([
    { text: t(lang, "backButton"), callback_data: `sxctl:${target.sessionID}`.slice(0, 64) },
    menuButton(lang),
  ]);
  const text = lines.join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

async function sendCommandCatalog(
  ctx: AppContext,
  rest: string,
  messageId?: number
): Promise<void> {
  const target = await catalogTargetOf(ctx, rest);
  if (!target) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "commandsNoSession"), {
      buttons: [navRow(ctx)],
    });
    return;
  }
  await sendCatalog(ctx, target, "commands", 0, messageId);
}

async function sendSkillCatalog(
  ctx: AppContext,
  rest: string,
  messageId?: number
): Promise<void> {
  const target = await catalogTargetOf(ctx, rest);
  if (!target) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "commandsNoSession"), {
      buttons: [navRow(ctx)],
    });
    return;
  }
  await sendCatalog(ctx, target, "skills", 0, messageId);
}

/** Run one catalog entry in its session (native command API, prompt fallback). */
async function runCatalogEntry(
  ctx: AppContext,
  sessionID: string,
  kind: "command" | "skill",
  name: string,
  args: string
): Promise<void> {
  const lang = ctx.config.language;
  const title = await titleOf(ctx, sessionID);
  const text = args.trim();
  await maybeAutoCompact(ctx, sessionID);
  if (ctx.client.session?.command) {
    try {
      await ctx.client.session.command({
        sessionID,
        name,
        text,
        delivery: deliveryMode(ctx),
      });
    } catch (error) {
      // Some hosts register skills only as slash prompts, not as commands.
      if (kind !== "skill" || !ctx.client.session.prompt) throw error;
      await ctx.client.session.prompt({
        sessionID,
        text: `/${name}${text === "" ? "" : ` ${text}`}`,
        delivery: deliveryMode(ctx),
      });
    }
  } else if (ctx.client.session?.prompt) {
    await ctx.client.session.prompt({
      sessionID,
      text: `/${name}${text === "" ? "" : ` ${text}`}`,
      delivery: deliveryMode(ctx),
    });
  } else {
    throw new Error("session.command/session.prompt is not available on this host");
  }
  await ctx.telegram.sendMessage(
    t(lang, kind === "command" ? "commandsStarted" : "skillsStarted", {
      name: `<code>/${escapeHtml(name)}</code>`,
      session: `<b>${escapeHtml(truncate(title, 80))}</b>`,
    })
  );
}

/* -------------------- GitHub issues and pull requests -------------------- */

async function githubDirectory(ctx: AppContext): Promise<string> {
  if (ctx.activeProject) return ctx.activeProject.directory;
  const latest = (await listAllSessions(ctx))
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  return (
    latest?.location?.directory ??
    latest?.directory ??
    ctx.config.projects.default ??
    ctx.root
  );
}

async function sendGithubPanel(
  ctx: AppContext,
  mode: "issues" | "pulls" = "issues",
  messageId?: number,
  refresh = false
): Promise<void> {
  const lang = ctx.config.language;
  const directory = await githubDirectory(ctx);
  const tab = refresh ? (ctx.githubView?.tab ?? mode) : mode;
  let view = ctx.githubView;
  if (
    refresh ||
    !view ||
    dirKey(view.directory) !== dirKey(directory) ||
    Date.now() - view.at > 5 * 60_000
  ) {
    const repo = await githubRepoFor(directory, ctx.config.github.repo);
    if (!repo) {
      await ctx.telegram.sendMessage(t(lang, "githubNoRepo"), {
        buttons: [navRow(ctx)],
      });
      return;
    }
    const snapshot = await fetchGithubSnapshot(repo, ctx.config.github.token);
    if (!snapshot.ok) {
      await ctx.telegram.sendMessage(
        t(lang, "githubFailed", { error: escapeHtml(truncate(snapshot.error, 200)) }),
        { buttons: [[{ text: t(lang, "githubRefreshButton"), callback_data: "gh:refresh" }], [menuButton(lang)]] }
      );
      return;
    }
    ctx.githubView = { directory, ...snapshot.data, tab, at: Date.now() };
    view = ctx.githubView;
  } else if (view) {
    view.tab = tab;
  }
  if (!view) return;
  const list = tab === "issues" ? view.issues : view.pulls;
  const lines = [
    t(lang, "githubTitle", { repo: escapeHtml(view.repo.fullName) }),
    ...(view.repo.description ? [escapeHtml(truncate(view.repo.description, 140))] : []),
    t(lang, "githubStats", {
      stars: String(view.repo.stars),
      issues: String(view.repo.openIssues),
      lock: view.repo.private ? " 🔒" : "",
    }),
    `<a href="${escapeHtml(view.repo.url)}">${t(lang, "githubOpenLink")}</a>`,
    "",
    t(lang, tab === "issues" ? "githubIssuesTitle" : "githubPullsTitle"),
  ];
  if (list.length === 0) {
    lines.push(t(lang, tab === "issues" ? "githubNoIssues" : "githubNoPulls"));
  } else {
    list.slice(0, 8).forEach((item) => {
      lines.push(
        `${item.draft ? "📝 " : ""}<b>#${item.number}</b> ${escapeHtml(truncate(item.title, 80))}`
      );
    });
  }
  const rows: InlineButton[][] = list.slice(0, 8).map((item, index) => [
    {
      text: `#${item.number} ${truncate(item.title, 42)}`.slice(0, 60),
      callback_data: `${tab === "issues" ? "ghis" : "ghpr"}:${index}`.slice(0, 64),
    },
  ]);
  rows.push([
    { text: t(lang, "githubIssueButton"), callback_data: "gh:issues" },
    { text: t(lang, "githubPullsButton"), callback_data: "gh:pulls" },
    { text: t(lang, "githubRefreshButton"), callback_data: "gh:refresh" },
  ]);
  rows.push([menuButton(lang)]);
  const text = lines.join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

async function sendGithubCard(
  ctx: AppContext,
  kind: "issue" | "pull",
  index: number,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const view = ctx.githubView;
  const list = kind === "issue" ? view?.issues : view?.pulls;
  const item = list?.[index];
  if (!view || !item) {
    await ctx.telegram.sendMessage(t(lang, "draftExpired"), { buttons: [navRow(ctx)] });
    return;
  }
  const meta = [
    item.author ? `👤 @${escapeHtml(item.author)}` : undefined,
    item.labels.length > 0
      ? `🏷 ${escapeHtml(item.labels.slice(0, 5).join(", "))}`
      : undefined,
    item.comments > 0 ? `💬 ${item.comments}` : undefined,
  ].filter((line): line is string => line !== undefined);
  const body = item.body.trim();
  const lines = [
    `${kind === "pull" ? "🔀" : "🐛"} <b>#${item.number} ${escapeHtml(truncate(item.title, 120))}</b>`,
    ...(meta.length > 0 ? [meta.join(" · ")] : []),
    item.url ? `<a href="${escapeHtml(item.url)}">${t(lang, "githubOpenLink")}</a>` : "",
    ...(body === "" ? [] : ["", `<blockquote>${escapeHtml(truncate(body, 1_200))}</blockquote>`]),
  ];
  const rows: InlineButton[][] = [];
  if (kind === "issue") {
    rows.push([
      {
        text: t(lang, "githubTakeButton"),
        callback_data: `ghwk:${index}`.slice(0, 64),
      },
      { text: t(lang, "backButton"), callback_data: "gh:issues" },
    ]);
  } else {
    rows.push([{ text: t(lang, "backButton"), callback_data: "gh:pulls" }]);
  }
  rows.push([menuButton(lang)]);
  const text = lines.filter((line) => line !== "").join("\n");
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Forward one issue to the newest session of the project (or a new task). */
async function takeGithubIssue(ctx: AppContext, index: number): Promise<void> {
  const lang = ctx.config.language;
  const view = ctx.githubView;
  const issue = view?.issues[index];
  if (!view || !issue) {
    await ctx.telegram.sendMessage(t(lang, "draftExpired"), { buttons: [navRow(ctx)] });
    return;
  }
  const body = issue.body.trim();
  const prompt = t(lang, "githubTakePrompt", {
    number: String(issue.number),
    title: issue.title,
    url: issue.url,
    body: body === "" ? "" : truncate(body, 1_500),
  });
  const latest = (await listAllSessions(ctx))
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .filter(
      (session) =>
        dirKey(session.location?.directory ?? session.directory ?? "") ===
        dirKey(view.directory)
    )
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  if (latest) {
    await promptSession(ctx, latest.id, latest.title ?? latest.id, prompt);
    return;
  }
  const alias = Object.entries(ctx.config.projects).find(
    ([, directory]) => dirKey(directory) === dirKey(view.directory)
  )?.[0];
  await createTask(ctx, {
    ...(alias ? { alias } : {}),
    project: { directory: view.directory, label: alias ?? projectLabel(view.directory) },
    text: prompt,
  });
}

function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return "0 B";
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
  if (size >= 1024) return `${Math.round(size / 1024)} KB`;
  return `${Math.round(size)} B`;
}

function mimeOf(name: string): string {
  const ext = path.extname(name).toLowerCase();
  const table: Record<string, string> = {
    ".md": "text/markdown",
    ".txt": "text/plain",
    ".json": "application/json",
    ".ts": "text/plain",
    ".tsx": "text/plain",
    ".js": "application/javascript",
    ".css": "text/css",
    ".html": "text/html",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".pdf": "application/pdf",
    ".zip": "application/zip",
    ".patch": "text/x-patch",
  };
  return table[ext] ?? "application/octet-stream";
}

/** Resolve `rel` inside `base`; undefined when it escapes the project. */
function safeJoin(base: string, rel: string): string | undefined {
  const root = path.resolve(base);
  const target = path.resolve(root, rel === "" ? "." : rel);
  const normalizedRoot = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (target !== root && !target.toLowerCase().startsWith(normalizedRoot.toLowerCase())) {
    return undefined;
  }
  return target;
}

/** Files that must never leave the machine through the chat. */
function sensitiveName(name: string): boolean {
  return /^(\.env(\..*)?|auth\.json|credentials.*|.*\.(pem|key|pfx|p12))$/i.test(name);
}

/** Show one directory of the session project as tappable entries. */
async function sendProjectFiles(
  ctx: AppContext,
  sessionID: string,
  rel: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const base = data.directory ?? ctx.root;
  const target = safeJoin(base, rel);
  if (!target) {
    await ctx.telegram.sendMessage(t(lang, "filesUnsafe"));
    return;
  }
  let entries: { name: string; dir: boolean; size: number }[] = [];
  try {
    entries = fs
      .readdirSync(target, { withFileTypes: true })
      .filter(
        (entry) =>
          !entry.name.startsWith(".") &&
          entry.name !== "node_modules" &&
          !sensitiveName(entry.name)
      )
      .map((entry) => {
        const isDir = entry.isDirectory();
        let size = 0;
        if (!isDir) {
          try {
            size = fs.statSync(path.join(target, entry.name)).size;
          } catch {
            size = 0;
          }
        }
        return { name: entry.name, dir: isDir, size };
      })
      .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
      .slice(0, 30);
  } catch (error) {
    ctx.logError(`file browser failed: ${String(error)}`);
  }
  ctx.fileBrowser = { sessionID, directory: base, rel, entries };
  const shown = path.relative(base, target) || path.basename(base);
  const lines = [`<b>${t(lang, "filesTitle", { project: escapeHtml(shown) })}</b>`];
  if (entries.length === 0) lines.push(t(lang, "filesEmpty"));
  else lines.push(t(lang, "filesHint"));
  const rows: InlineButton[][] = [];
  entries.forEach((entry, index) => {
    const icon = entry.dir ? "📁" : "📄";
    const size = entry.dir ? "" : ` · ${formatBytes(entry.size)}`;
    rows.push([
      {
        text: `${icon} ${entry.name}${size}`.slice(0, 56),
        callback_data: `fbe:${index}`,
      },
    ]);
  });
  const nav: InlineButton[] = [];
  if (rel !== "") nav.push({ text: t(lang, "filesUpButton"), callback_data: "fbu" });
  nav.push({ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) });
  rows.push(nav);
  rows.push([menuButton(lang)]);
  const text = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Download one project file by its browser index. */
async function sendProjectFile(ctx: AppContext, index: number): Promise<void> {
  const lang = ctx.config.language;
  const browser = ctx.fileBrowser;
  const entry = browser?.entries[index];
  if (!browser || !entry) {
    await ctx.telegram.sendMessage(t(lang, "filesGone"));
    return;
  }
  const rel = browser.rel === "" ? entry.name : path.join(browser.rel, entry.name);
  if (sensitiveName(entry.name)) {
    await ctx.telegram.sendMessage(t(lang, "filesUnsafe"));
    return;
  }
  const target = safeJoin(browser.directory, rel);
  if (!target) {
    await ctx.telegram.sendMessage(t(lang, "filesUnsafe"));
    return;
  }
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile()) {
      await ctx.telegram.sendMessage(t(lang, "filesGone"));
      return;
    }
    if (stat.size > 20 * 1024 * 1024) {
      await ctx.telegram.sendMessage(t(lang, "filesTooBig"));
      return;
    }
    await ctx.telegram.sendDocumentUpload(
      fs.readFileSync(target),
      path.basename(target),
      mimeOf(target),
      t(lang, "exportLinkCaption", { name: escapeHtml(entry.name) })
    );
  } catch (error) {
    ctx.logError(`file download failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "filesGone"));
  }
}

interface WorktreeInfo {
  directory: string;
  alias?: string;
  project: string;
  sessionID?: string;
}

function aliasForDirectory(ctx: AppContext, directory: string): string | undefined {
  return Object.entries(ctx.config.projects).find(
    ([, dir]) => dirKey(dir) === dirKey(directory)
  )?.[0];
}

function shortCommit(value: string | undefined): string {
  return (value ?? "").slice(0, 8) || "—";
}

function worktreeTitle(lang: AppContext["config"]["language"], wt: GitWorktree): string {
  if (wt.branch) return wt.branch;
  if (wt.detached) return t(lang, "worktreeDetached", { head: shortCommit(wt.head) });
  if (wt.bare) return "bare";
  return shortCommit(wt.head);
}

/** Project used by the ☰ hub Worktrees button: the filter, else the latest one. */
async function latestWorktreeInfo(ctx: AppContext): Promise<WorktreeInfo> {
  if (ctx.activeProject) {
    return {
      directory: ctx.activeProject.directory,
      ...(ctx.activeProject.alias ? { alias: ctx.activeProject.alias } : {}),
      project: ctx.activeProject.label,
    };
  }
  const directory = await githubDirectory(ctx);
  const alias = aliasForDirectory(ctx, directory);
  return {
    directory,
    ...(alias ? { alias } : {}),
    project: alias ?? projectLabel(directory),
  };
}

async function sendMenuWorktrees(ctx: AppContext): Promise<void> {
  await sendWorktrees(ctx, await latestWorktreeInfo(ctx));
}

function worktreeListButtons(
  ctx: AppContext,
  view: NonNullable<AppContext["worktreeView"]>
): InlineButton[][] {
  const lang = ctx.config.language;
  const rows: InlineButton[][] = [];
  view.worktrees.slice(0, 12).forEach((wt, index) => {
    const icon = wt.main ? "🌲" : "🌿";
    const marks = [
      wt.current ? "📍" : "",
      wt.dirty !== undefined && wt.dirty > 0 ? `✏️${wt.dirty}` : "",
      wt.locked !== undefined ? "🔒" : "",
      wt.prunable !== undefined ? "⚠️" : "",
    ]
      .filter(Boolean)
      .join(" ");
    rows.push([
      {
        text: `${icon} ${worktreeTitle(lang, wt)}${marks ? ` · ${marks}` : ""}`.slice(0, 60),
        callback_data: `wt:v:${index}`,
      },
    ]);
  });
  const tools: InlineButton[] = [
    { text: t(lang, "worktreeNewButton"), callback_data: "wt:n" },
    { text: t(lang, "refreshButton"), callback_data: "wt:list" },
  ];
  if (view.worktrees.some((wt) => wt.prunable !== undefined)) {
    tools.push({ text: t(lang, "worktreePruneButton"), callback_data: "wt:pr" });
  }
  rows.push(tools);
  const nav: InlineButton[] = [];
  if (view.sessionID) {
    nav.push({
      text: t(lang, "backButton"),
      callback_data: `sxgi:${view.sessionID}`.slice(0, 64),
    });
  }
  nav.push(menuButton(lang));
  rows.push(nav);
  return rows;
}

/** Worktrees screen: list, create, prune and open one worktree. */
async function sendWorktrees(
  ctx: AppContext,
  info: WorktreeInfo,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const project = escapeHtml(truncate(info.project, 60));
  const backButtons = (): InlineButton[][] => {
    const nav: InlineButton[] = [];
    if (info.sessionID) {
      nav.push({
        text: t(lang, "backButton"),
        callback_data: `sxgi:${info.sessionID}`.slice(0, 64),
      });
    }
    nav.push(menuButton(lang));
    return [nav];
  };
  let worktrees: GitWorktree[];
  try {
    worktrees = await gitWorktrees(info.directory);
  } catch (error) {
    ctx.logError(`git worktrees failed: ${String(error)}`);
    const text = [
      t(lang, "worktreesTitle", { project }),
      t(lang, "gitNoRepo"),
      `<code>${escapeHtml(truncate(String(error), 200))}</code>`,
    ].join("\n");
    const back = backButtons();
    if (messageId !== undefined) {
      await ctx.telegram.editMessageText(messageId, text, { buttons: back });
    } else {
      await ctx.telegram.sendMessage(text, { buttons: back });
    }
    return;
  }
  const view: NonNullable<AppContext["worktreeView"]> = {
    ...info,
    worktrees,
    at: Date.now(),
  };
  ctx.worktreeView = view;
  const lines = [t(lang, "worktreesTitle", { project })];
  const shown = worktrees.slice(0, 12);
  for (const wt of shown) {
    const marks = [
      wt.main ? t(lang, "worktreesMain") : "",
      wt.current ? t(lang, "worktreesCurrent") : "",
      wt.dirty !== undefined && wt.dirty > 0
        ? t(lang, "worktreesDirty", { count: String(wt.dirty) })
        : "",
      wt.locked !== undefined ? t(lang, "worktreesLocked") : "",
      wt.prunable !== undefined ? t(lang, "worktreesPrunable") : "",
    ].filter(Boolean);
    lines.push(
      `${wt.main ? "🌲" : "🌿"} <b>${escapeHtml(truncate(worktreeTitle(lang, wt), 70))}</b>` +
        (marks.length > 0 ? ` · ${marks.join(" · ")}` : "")
    );
    lines.push(`   <code>${escapeHtml(truncate(wt.path, 100))}</code>`);
  }
  if (worktrees.length > shown.length) {
    lines.push(t(lang, "worktreesMore", { count: String(worktrees.length - shown.length) }));
  }
  lines.push("", t(lang, "worktreesHint"));
  const text = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  const rows = worktreeListButtons(ctx, view);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** One worktree card; false when the cached view no longer has this index. */
async function sendWorktreeCard(
  ctx: AppContext,
  index: number,
  messageId?: number
): Promise<boolean> {
  const view = ctx.worktreeView;
  const wt = view?.worktrees[index];
  if (!view || !wt) return false;
  const lang = ctx.config.language;
  const title = worktreeTitle(lang, wt);
  const lines = [
    t(lang, "worktreeCardTitle", { branch: escapeHtml(truncate(title, 80)) }),
    t(lang, "worktreePathLine", { path: escapeHtml(truncate(wt.path, 120)) }),
  ];
  if (wt.main) lines.push(t(lang, "worktreeMainBadge"));
  if (wt.current) lines.push(t(lang, "worktreeCurrentBadge"));
  if (wt.locked !== undefined) {
    lines.push(
      t(lang, "worktreeLockedLine", {
        reason: wt.locked ? `: ${escapeHtml(truncate(wt.locked, 80))}` : "",
      })
    );
  }
  if (wt.prunable !== undefined) lines.push(t(lang, "worktreePrunableLine"));
  let status;
  if (!wt.bare && wt.prunable === undefined) {
    try {
      status = await gitStatus(wt.path);
    } catch (error) {
      ctx.logError(`worktree status failed: ${String(error)}`);
    }
  }
  if (status) {
    if (status.lastCommit) {
      lines.push(
        t(lang, "gitLastCommit", { commit: `<code>${escapeHtml(status.lastCommit)}</code>` })
      );
    }
    if (status.files.length === 0) {
      lines.push(t(lang, "gitClean"));
    } else {
      lines.push(t(lang, "gitChanged", { count: String(status.files.length) }));
      for (const file of status.files.slice(0, 5)) {
        lines.push(
          `<code>${escapeHtml(file.code.padEnd(2))}</code> ${escapeHtml(truncate(file.path, 80))}`
        );
      }
      if (status.files.length > 5) {
        lines.push(t(lang, "gitMoreFiles", { count: String(status.files.length - 5) }));
      }
      const stat = status.diffStat.split(/\r?\n/).pop()?.trim();
      if (stat) lines.push(t(lang, "gitDiffStat", { stat: `<code>${escapeHtml(stat)}</code>` }));
    }
  } else if (wt.head) {
    lines.push(
      t(lang, "worktreeHeadLine", { head: `<code>${escapeHtml(shortCommit(wt.head))}</code>` })
    );
  }
  const rows: InlineButton[][] = [];
  const usable = !wt.bare && wt.prunable === undefined;
  if (usable) {
    rows.push([{ text: t(lang, "worktreeTaskButton"), callback_data: `wt:t:${index}` }]);
  }
  if (!wt.main) {
    rows.push([{ text: t(lang, "worktreeRemoveButton"), callback_data: `wt:x:${index}` }]);
  }
  rows.push([
    { text: t(lang, "backButton"), callback_data: "wt:list" },
    menuButton(lang),
  ]);
  const text = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
  return true;
}

async function sendWorktreeRemoveConfirm(
  ctx: AppContext,
  index: number,
  messageId: number | undefined
): Promise<boolean> {
  const view = ctx.worktreeView;
  const wt = view?.worktrees[index];
  if (!view || !wt || wt.main) return false;
  const lang = ctx.config.language;
  const name = escapeHtml(truncate(worktreeTitle(lang, wt), 80));
  const text =
    t(lang, "worktreeRemoveConfirm", { name }) +
    `\n${t(lang, "worktreePathLine", { path: escapeHtml(truncate(wt.path, 120)) })}`;
  const buttons: InlineButton[][] = [
    [
      { text: t(lang, "confirmYes"), callback_data: `wt:x!:${index}` },
      { text: t(lang, "cancelButton"), callback_data: `wt:v:${index}` },
    ],
  ];
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons });
  } else {
    await ctx.telegram.sendMessage(text, { buttons });
  }
  return true;
}

/** Git panel for the session's project folder. */
async function sendGitPanel(
  ctx: AppContext,
  sessionID: string,
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const directory = data.directory ?? ctx.root;
  const project = escapeHtml(projectLabel(directory));
  const back: InlineButton[][] = [
    [{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) }],
  ];
  let status;
  try {
    status = await gitStatus(directory);
  } catch (error) {
    ctx.logError(`git status failed: ${String(error)}`);
    const text = [
      `<b>${t(lang, "gitTitle", { project })}</b>`,
      t(lang, "gitNoRepo"),
      `<code>${escapeHtml(truncate(String(error), 200))}</code>`,
    ].join("\n");
    if (messageId !== undefined) {
      await ctx.telegram.editMessageText(messageId, text, { buttons: back });
    } else {
      await ctx.telegram.sendMessage(text, { buttons: back });
    }
    return;
  }
  const lines = [`<b>${t(lang, "gitTitle", { project })}</b>`];
  const track: string[] = [];
  if (status.ahead > 0) track.push(t(lang, "gitTrackingAhead", { ahead: String(status.ahead) }));
  if (status.behind > 0) track.push(t(lang, "gitTrackingBehind", { behind: String(status.behind) }));
  lines.push(
    `${t(lang, "gitBranchLine", { branch: `<code>${escapeHtml(status.branch)}</code>` })}${
      track.length > 0 ? ` ${track.join(" ")}` : ""
    }`
  );
  if (status.lastCommit) {
    lines.push(t(lang, "gitLastCommit", { commit: `<code>${escapeHtml(status.lastCommit)}</code>` }));
  }
  if (status.files.length === 0) {
    lines.push(t(lang, "gitClean"));
  } else {
    lines.push(t(lang, "gitChanged", { count: String(status.files.length) }));
    for (const file of status.files.slice(0, 10)) {
      lines.push(`<code>${escapeHtml(file.code.padEnd(2))}</code> ${escapeHtml(truncate(file.path, 80))}`);
    }
    if (status.files.length > 10) {
      lines.push(t(lang, "gitMoreFiles", { count: String(status.files.length - 10) }));
    }
    const stat = status.diffStat.split(/\r?\n/).pop()?.trim();
    if (stat) lines.push(t(lang, "gitDiffStat", { stat: `<code>${escapeHtml(stat)}</code>` }));
  }
  const rows: InlineButton[][] = [
    [
      { text: t(lang, "refreshButton"), callback_data: `sxgi:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsFilesButton"), callback_data: `sxfb:${sessionID}`.slice(0, 64) },
    ],
  ];
  if (status.files.length > 0) {
    rows.push([
      { text: t(lang, "gitCommitButton"), callback_data: `sxgc:${sessionID}`.slice(0, 64) },
      { text: t(lang, "gitPushButton"), callback_data: `sxgp:${sessionID}`.slice(0, 64) },
    ]);
  } else if (status.ahead > 0) {
    rows.push([
      { text: t(lang, "gitPushButton"), callback_data: `sxgp:${sessionID}`.slice(0, 64) },
    ]);
  }
  rows.push([
    { text: t(lang, "worktreesButton"), callback_data: `sxwt:${sessionID}`.slice(0, 64) },
  ]);
  rows.push(back[0]!);
  rows.push([menuButton(lang)]);
  const text = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text, { buttons: rows });
  }
}

/** Build the session list body + buttons; undefined when there is nothing. */
async function renderSessions(
  ctx: AppContext,
  token: string
): Promise<{ text: string; buttons: InlineButton[][] } | undefined> {
  const lang = ctx.config.language;
  const project = await projectFor(ctx, token);
  const listed = await listAllSessions(ctx);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const active = view.running;
  const sessions = listed
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .filter(
      (session) =>
        !project ||
        dirKey(session.location?.directory ?? session.directory ?? "") ===
          dirKey(project.directory)
    )
    .sort(
      (a, b) =>
        Number(active.has(b.id)) - Number(active.has(a.id)) ||
        (b.time?.updated ?? 0) - (a.time?.updated ?? 0)
    )
    .slice(0, 6);

  if (sessions.length === 0) return undefined;

  const lines = [t(lang, "sessionsHeader")];
  if (project) lines.push(`${t(lang, "project")}: <b>${escapeHtml(project.label)}</b>`);
  const buttons = sessions.map((session, index) => {
    const title = truncate(session.title ?? session.id, 40);
    if (session.title) ctx.sessionTitles.set(session.id, session.title);
    const time = sessionTime(ctx, session.time?.updated);
    const running = active.has(session.id);
    const childCount = view.children.get(session.id)?.length ?? 0;
    const badge = childCount > 0 ? ` · 🌿${childCount}` : "";
    const marker = running ? "▶" : "•";
    lines.push(
      `${marker} <b>${index + 1}.</b> ${escapeHtml(truncate(session.title ?? session.id, 90))}${badge}` +
        (time ? ` <i>${escapeHtml(time)}</i>` : "")
    );
    return [
      {
        text: `${index + 1}. ${running ? "▶ " : ""}${title}${badge}`,
        callback_data: `sel:${session.id}`,
      },
    ];
  });
  lines.push("", t(lang, "sessionsHint"));
  buttons.push([
    { text: t(lang, "refreshButton"), callback_data: "slist" },
    menuButton(lang),
  ]);
  return {
    text: truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
    buttons,
  };
}

/** `/sessions [project]`: recent sessions with a tap-to-select keyboard. */
async function sendSessions(ctx: AppContext, rest: string): Promise<void> {
  const lang = ctx.config.language;
  const token = rest.trim();
  if (token !== "" && !(await projectFor(ctx, token))) {
    const projects = await listProjects(ctx);
    await ctx.telegram.sendMessage(
      t(lang, "taskUnknown", { project: escapeHtml(token), list: projectsHint(ctx, projects) })
    );
    return;
  }
  ctx.sessionsView = token;
  const view = await renderSessions(ctx, token);
  if (!view) {
    await ctx.telegram.sendMessage(t(lang, "sessionsEmpty"), { buttons: [navRow(ctx)] });
    return;
  }
  await ctx.telegram.sendMessage(view.text, { buttons: view.buttons });
}

/** Re-render the list in place (the list is a snapshot, not a live feed). */
async function refreshSessions(ctx: AppContext, messageId: number | undefined): Promise<void> {
  const view = await renderSessions(ctx, ctx.sessionsView ?? "");
  if (view && messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, view.text, { buttons: view.buttons });
  } else if (!view) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "sessionsEmpty"));
  }
}

/** Full-text results: snippets from recent transcripts, tap to open a session. */
async function sendFindResults(ctx: AppContext, query: string): Promise<void> {
  const lang = ctx.config.language;
  const sessions = await listAllSessions(ctx);
  const matches = await searchTranscripts(ctx, query, sessions, 8);
  if (matches.length === 0) {
    await sendSearchResults(ctx, query);
    return;
  }
  const lines = [
    `<b>${t(lang, "findHeader", { query: escapeHtml(truncate(query, 60)) })}</b>`,
    t(lang, "findTranscriptHeader"),
  ];
  const buttons: InlineButton[][] = [];
  for (const match of matches) {
    const title = match.session.title ?? match.session.id;
    if (match.session.title) ctx.sessionTitles.set(match.session.id, match.session.title);
    lines.push("");
    lines.push(`<b>${escapeHtml(truncate(title, 70))}</b>`);
    lines.push(`<i>${escapeHtml(match.snippet)}</i>`);
    buttons.push([
      { text: `📄 ${truncate(title, 40)}`, callback_data: `sel:${match.session.id}` },
    ]);
  }
  buttons.push([menuButton(lang)]);
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons,
  });
}

/* ------------------------------ task templates ----------------------------- */

/** Unique, callback-safe template id (8–12 chars, `[a-z0-9]`). */
function templateId(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 0x1000)
    .toString(36)
    .padStart(3, "0")}`;
}

function loadTemplateList(ctx: AppContext): TaskTemplate[] {
  return loadRuntimeSettings(ctx.lockDir).templates ?? [];
}

/** Saved task templates: list with a card per template. */
async function sendTemplates(
  ctx: AppContext,
  messageId?: number,
  header?: string
): Promise<void> {
  const lang = ctx.config.language;
  const templates = loadTemplateList(ctx);
  const lines = [header ?? `<b>${t(lang, "templatesTitle")}</b>`];
  const rows: InlineButton[][] = [];
  if (templates.length === 0) {
    lines.push(t(lang, "templatesEmpty"));
  } else {
    for (const tpl of templates) {
      lines.push(
        `• <b>${escapeHtml(truncate(tpl.name, 60))}</b> — ${escapeHtml(truncate(tpl.project, 60))}`
      );
      rows.push([
        {
          // Keep the label within Telegram's 64-byte button budget even for
          // CJK names (3 bytes/char) and the leading icon.
          text: `📋 ${truncate(tpl.name, 18)}`,
          callback_data: `tpl:v:${tpl.id}`,
        },
      ]);
    }
  }
  rows.push([menuButton(lang)]);
  const body = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, body, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(body, { buttons: rows });
  }
}

/** One template card: run now, queue in an hour, delete. */
async function sendTemplateCard(
  ctx: AppContext,
  id: string,
  messageId?: number
): Promise<boolean> {
  const lang = ctx.config.language;
  const tpl = loadTemplateList(ctx).find((item) => item.id === id);
  if (!tpl) return false;
  const lines = [
    `<b>${t(lang, "templateCardTitle", {
      name: escapeHtml(truncate(tpl.name, 60)),
    })}</b>`,
    `📁 ${escapeHtml(truncate(tpl.project, 80))}`,
    ...(tpl.agent ? [`🤖 <code>${escapeHtml(tpl.agent)}</code>`] : []),
    ...(tpl.model ? [`🧠 ${escapeHtml(storedModelLabel(lang, tpl.model))}`] : []),
    "",
    `<blockquote>${escapeHtml(truncate(tpl.text, 900))}</blockquote>`,
  ];
  const buttons: InlineButton[][] = [
    [
      { text: t(lang, "templateRunNow"), callback_data: `tpl:r:${tpl.id}` },
      { text: t(lang, "templateIn1h"), callback_data: `tpl:w:${tpl.id}` },
    ],
    [
      { text: t(lang, "templateTomorrow"), callback_data: `tpl:t:${tpl.id}` },
      { text: t(lang, "templateEditButton"), callback_data: `tpl:e:${tpl.id}` },
    ],
    [
      { text: t(lang, "templateRenameButton"), callback_data: `tpl:n:${tpl.id}` },
      { text: t(lang, "templateDelete"), callback_data: `tpl:d:${tpl.id}` },
    ],
    [{ text: t(lang, "templateListButton"), callback_data: "tpl:l" }],
    [menuButton(lang)],
  ];
  const body = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, body, { buttons });
  } else {
    await ctx.telegram.sendMessage(body, { buttons });
  }
  return true;
}

/** `/again`: repeat the last task with the same project/agent/model. */
async function sendAgain(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const last = loadRuntimeSettings(ctx.lockDir).lastTask;
  if (!last) {
    await ctx.telegram.sendMessage(t(lang, "againEmpty"), { buttons: [navRow(ctx)] });
    return;
  }
  const lines = [
    `<b>${t(lang, "againHeader")}</b>`,
    `📁 ${escapeHtml(last.project)}`,
    ...(last.agent ? [`🤖 <code>${escapeHtml(last.agent)}</code>`] : []),
    ...(last.model ? [`🧠 ${escapeHtml(storedModelLabel(lang, last.model))}`] : []),
    "",
    `<blockquote>${escapeHtml(truncate(last.text, 900))}</blockquote>`,
  ];
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons: [
      [
        { text: t(lang, "againNow"), callback_data: "agn" },
        { text: t(lang, "againIn1h"), callback_data: "agw" },
      ],
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
    ],
  });
}

/** Run (or queue) the task stored by the last successful createTask call. */
async function repeatLastTask(ctx: AppContext, delayMs: number): Promise<void> {
  const lang = ctx.config.language;
  const last = loadRuntimeSettings(ctx.lockDir).lastTask;
  if (!last) {
    await ctx.telegram.sendMessage(t(lang, "againEmpty"));
    return;
  }
  if (delayMs > 0) {
    const at = Date.now() + delayMs;
    addScheduled(
      ctx.lockDir,
      newScheduledJob({
        at,
        alias: last.alias,
        project: last.project,
        directory: last.directory,
        text: last.text,
        agent: last.agent,
        model: last.model,
      })
    );
    await ctx.telegram.sendMessage(
      t(lang, "scheduledAdded", { when: `<b>${escapeHtml(formatWhen(ctx, at))}</b>` })
    );
    return;
  }
  await createTask(ctx, {
    alias: last.alias,
    project: { directory: last.directory, label: last.project },
    text: last.text,
    agent: last.agent,
    model: last.model,
  });
}


async function sendSearchResults(ctx: AppContext, query: string): Promise<void> {
  const lang = ctx.config.language;
  const matches = await searchSessions(ctx, query);
  if (matches.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "searchEmpty"), { buttons: [navRow(ctx)] });
    return;
  }
  const lines = [`<b>${t(lang, "searchHeader")}</b>`, escapeHtml(query)];
  const buttons = matches.map((session, index) => {
    if (session.title) ctx.sessionTitles.set(session.id, session.title);
    const time = sessionTime(ctx, session.time?.updated);
    lines.push(
      `<b>${index + 1}.</b> ${escapeHtml(truncate(session.title ?? session.id, 90))}` +
        (time ? ` <i>${escapeHtml(time)}</i>` : "")
    );
    return [
      {
        text: `${index + 1}. ${truncate(session.title ?? session.id, 40)}`,
        callback_data: `sel:${session.id}`,
      },
    ];
  });
  buttons.push([menuButton(lang)]);
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons,
  });
}

/** `/reply <text>`: continue the selected (or most recent) session. */
async function sendReply(ctx: AppContext, rest: string): Promise<void> {
  const lang = ctx.config.language;
  const text = rest.trim();
  if (text === "") {
    const target = ctx.selectedSession;
    await ctx.telegram.sendMessage(
      t(lang, "replyUsage", {
        target: target ? escapeHtml(truncate(target.title, 80)) : t(lang, "replyTargetLatest"),
      }),
      { buttons: [navRow(ctx)] }
    );
    return;
  }

  let target = ctx.selectedSession;
  if (!target) {
    const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : undefined;
    const latest = (await listAllSessions(ctx))
      .filter((session) => typeof session.id === "string" && !session.parentID)
      .filter(
        (session) =>
          scope === undefined ||
          dirKey(session.location?.directory ?? session.directory ?? "") === scope
      )
      .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
    if (!latest) {
      await ctx.telegram.sendMessage(t(lang, "replyNoSession"), { buttons: [navRow(ctx)] });
      return;
    }
    target = { sessionID: latest.id, title: latest.title ?? latest.id };
  }

  await promptSession(ctx, target.sessionID, target.title, text);
  ctx.selectedSession = undefined;
}

/** Menu "✍️ Reply": arm the newest session and ask for the text in one step. */
async function startReply(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : undefined;
  const latest = (await listAllSessions(ctx))
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .filter(
      (session) =>
        scope === undefined ||
        dirKey(session.location?.directory ?? session.directory ?? "") === scope
    )
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  if (!latest) {
    await ctx.telegram.sendMessage(t(lang, "replyNoSession"), { buttons: [navRow(ctx)] });
    return;
  }
  const title = latest.title ?? latest.id;
  ctx.selectedSession = { sessionID: latest.id, title, at: Date.now() };
  await ctx.telegram.sendMessage(
    t(lang, "replyAskText", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
    { buttons: [[menuButton(lang), { text: t(lang, "cancelButton"), callback_data: "cancel" }]] }
  );
}

/** `/stats [today|24h|week|month|all|csv]`: cost and tokens. */
async function sendStats(ctx: AppContext, rest: string): Promise<void> {
  const lang = ctx.config.language;
  const arg = rest.trim().toLowerCase();
  const directory = ctx.activeProject?.directory;
  const now = Date.now();
  const midnight = localMidnight(now);
  const day = localDayKey(now);
  let since: number;
  let period: string;
  if (arg === "week" || arg === "7d" || arg === "7" || arg === "неделя") {
    since = now - 7 * 86_400_000;
    period = t(lang, "periodWeek");
  } else if (arg === "24h" || arg === "day" || arg === "сутки" || arg === "день") {
    since = now - 86_400_000;
    period = t(lang, "periodDay");
  } else if (arg === "month" || arg === "30d" || arg === "месяц") {
    since = now - 30 * 86_400_000;
    period = t(lang, "periodMonth");
  } else if (arg === "all" || arg === "все" || arg === "всё") {
    since = 0;
    period = t(lang, "periodAll");
  } else {
    since = midnight;
    period = t(lang, "periodToday");
  }

  if (arg === "csv") {
    const snapshot = await collectStats(ctx, now - 7 * 86_400_000, undefined, directory);
    const csv = statsCsv(snapshot);
    await ctx.telegram.sendDocumentUpload(
      Buffer.from(csv, "utf8"),
      `opencode-stats-${day}.csv`,
      "text/csv",
      t(lang, "statsCsvCaption", { period: escapeHtml(t(lang, "periodWeek")) })
    );
    return;
  }

  if (arg === "chart") {
    const timeline = await collectTimeline(ctx, 7, directory);
    const peak = Math.max(...timeline.map((bucket) => bucket.cost), 0);
    if (peak <= 0) {
      await ctx.telegram.sendMessage(t(lang, "statsEmpty"));
      return;
    }
    await ctx.telegram.sendPhotoUpload(
      renderBarChart(timeline),
      `opencode-stats-${day}.png`,
      "image/png",
      t(lang, "statsChartCaption", {
        period: escapeHtml(t(lang, "periodWeek")),
        peak: formatCost(peak),
      }),
      {
        buttons: [
          [
            { text: t(lang, "statsHeatButton"), callback_data: "st:heat" },
            { text: t(lang, "statsCsvButton"), callback_data: "st:csv" },
          ],
        ],
      }
    );
    return;
  }

  if (arg === "heat") {
    await sendHeat(ctx, await collectHours(ctx, 7, directory));
    return;
  }

  const [snapshot, timeline, hours, today] = await Promise.all([
    collectStats(ctx, since, undefined, directory),
    collectTimeline(ctx, 7, directory),
    collectHours(ctx, 7, directory),
    since === midnight
      ? Promise.resolve<StatsSnapshot | undefined>(undefined)
      : collectStats(ctx, midnight, undefined, directory),
  ]);
  const todaySnapshot = today ?? snapshot;
  recordDaily(ctx.lockDir, day, todaySnapshot.cost, todaySnapshot.sessions);
  const stored = lifetimeTotals(ctx.lockDir);
  const lifetime = {
    // Stored history survives deletions; live totals cover older sessions.
    cost: Math.max(stored.cost, snapshot.lifeCost),
    sessions: snapshot.lifeSessions,
  };

  const span = Math.max(1, now - since);
  const previous =
    since > 0
      ? await collectStats(ctx, Math.max(0, since - span), since, directory)
      : undefined;

  const budgetLimit = ctx.config.budget.dailyUsd;
  const budget =
    budgetLimit > 0
      ? { limit: budgetLimit, left: Math.max(0, budgetLimit - todaySnapshot.cost) }
      : undefined;
  let forecast: { projected: number; percent?: number } | undefined;
  if (since === midnight) {
    const elapsed = Math.max(1, now - midnight);
    const projected = (snapshot.cost / elapsed) * 86_400_000;
    // A forecast after a couple of minutes is noise, not a prediction.
    if (elapsed > 3_600_000 && projected > 0) {
      forecast = {
        projected,
        ...(budgetLimit > 0
          ? { percent: Math.round((projected / budgetLimit) * 100) }
          : {}),
      };
    }
  }

  const header = formatStats(snapshot, lang, t(lang, "statsHeader", { period }), {
    previous,
    budget,
    timeline,
    forecast,
    hours,
    lifetime,
  });
  const text = ctx.activeProject
    ? [header, `${t(lang, "project")}: <b>${escapeHtml(ctx.activeProject.label)}</b>`].join("\n")
    : header;
  await ctx.telegram.sendMessage(truncateHtml(text, ctx.config.maxMessageChars), {
    buttons: [
      [
        { text: t(lang, "periodToday"), callback_data: "st:today" },
        { text: t(lang, "periodDay"), callback_data: "st:24h" },
        { text: t(lang, "periodWeek"), callback_data: "st:week" },
      ],
      [
        { text: t(lang, "periodMonth"), callback_data: "st:month" },
        { text: t(lang, "periodAll"), callback_data: "st:all" },
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" },
      ],
      [
        { text: t(lang, "statsHeatButton"), callback_data: "st:heat" },
        { text: t(lang, "statsCsvButton"), callback_data: "st:csv" },
      ],
      [menuButton(lang)],
    ],
  });
}

/** Hour-of-day activity screen: three 8-hour rows sharing one scale. */
async function sendHeat(ctx: AppContext, hours: StatsBucket[]): Promise<void> {
  const lang = ctx.config.language;
  const peak = hours.reduce(
    (best, bucket) => (bucket.cost > best.cost ? bucket : best),
    hours[0]!
  );
  const lines = [
    `<b>${t(lang, "statsHeatHeader", { period: t(lang, "periodWeek") })}</b>`,
  ];
  if (peak.cost <= 0) {
    lines.push(t(lang, "statsEmpty"));
  } else {
    const max = Math.max(...hours.map((bucket) => bucket.cost), 0);
    for (let start = 0; start < 24; start += 8) {
      const range = `${String(start).padStart(2, "0")}–${String(start + 7).padStart(2, "0")}`;
      lines.push(
        t(lang, "statsHeatRow", {
          range,
          bars: `<code>${sparkline(hours.slice(start, start + 8), max)}</code>`,
        })
      );
    }
    lines.push(
      t(lang, "statsHeatPeak", {
        hour: `${peak.label}:00`,
        cost: formatCost(peak.cost),
        sessions: String(peak.sessions),
      })
    );
  }
  await ctx.telegram.sendMessage(lines.join("\n"), {
    buttons: [
      [
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" },
        { text: t(lang, "periodWeek"), callback_data: "st:week" },
      ],
      [
        { text: t(lang, "statsOtherPeriod"), callback_data: "m:stats" },
        menuButton(lang),
      ],
    ],
  });
}

/** Age of the shared heartbeat file, or undefined when missing/unreadable. */
function heartbeatAge(lockDir: string): { age: number; pid?: number } | undefined {
  try {
    const raw = JSON.parse(
      fs.readFileSync(path.join(lockDir, "heartbeat.json"), "utf8")
    ) as { at?: unknown; pid?: unknown };
    if (typeof raw.at !== "number") return undefined;
    return {
      age: Math.max(0, Date.now() - raw.at),
      ...(typeof raw.pid === "number" ? { pid: raw.pid } : {}),
    };
  } catch {
    return undefined;
  }
}

function ageLabel(ms: number, lang: AppContext["config"]["language"] = "en"): string {
  if (lang === "ru") {
    if (ms < 60_000) return `${Math.round(ms / 1000)} с`;
    if (ms < 3_600_000) return `${Math.round(ms / 60_000)} мин`;
    return `${Math.round(ms / 3_600_000)} ч`;
  }
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  return `${Math.round(ms / 3_600_000)}h`;
}

/** Age of the newest successful `getUpdates` cycle, or undefined if unknown. */
function pollMarkAge(lockDir: string): number | undefined {
  try {
    const raw = JSON.parse(
      fs.readFileSync(path.join(lockDir, "poll-mark.json"), "utf8")
    ) as { at?: unknown };
    if (typeof raw.at !== "number") return undefined;
    return Math.max(0, Date.now() - raw.at);
  } catch {
    return undefined;
  }
}

/** `/diag`: why a notification might not arrive. */
async function sendDiag(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const settings = loadRuntimeSettings(ctx.lockDir);
  const heartbeat = heartbeatAge(ctx.lockDir);
  const polled = pollMarkAge(ctx.lockDir);
  const started = Date.now();
  let latency: string = "—";
  try {
    await ctx.telegram.getMe();
    latency = String(Date.now() - started);
  } catch (error) {
    latency = `⚠️ ${truncate(String(error), 60)}`;
  }
  const events = (["permission", "question", "idle", "error", "usage"] as const)
    .filter((key) => ctx.config.events[key])
    .join(", ");
  const lines = [
    `<b>${t(lang, "diagTitle")}</b>`,
    t(lang, "diagVersion", { version: escapeHtml(ctx.client.app?.version ?? "—") }),
    t(lang, "diagPoller", {
      pid: heartbeat?.pid !== undefined ? String(heartbeat.pid) : "—",
      // A successful poll cycle is stronger evidence than the shared flag: a
      // standby activation also writes heartbeat.json, so the flag can read
      // "standby" while this instance is the live poller.
      state:
        polled !== undefined && polled < 60_000
          ? t(lang, "diagOnline")
          : ctx.interactive
            ? t(lang, "diagOnline")
            : t(lang, "diagStandby"),
    }),
    heartbeat === undefined
      ? t(lang, "diagNoHeartbeat")
      : t(lang, "diagHeartbeat", { age: ageLabel(heartbeat.age, lang) }),
    ...(polled === undefined ? [] : [t(lang, "diagPoll", { age: ageLabel(polled, lang) })]),
    ...(lastUpdateAt === undefined
      ? []
      : [t(lang, "diagUpdates", { age: ageLabel(Date.now() - lastUpdateAt, lang) })]),
    t(lang, "diagTelegram", { ms: latency }),
    t(lang, "diagPending", {
      perms: String(ctx.pending.size),
      forms: String(ctx.pendingForms.size),
    }),
    t(lang, "diagEvents", { list: escapeHtml(events || "—") }),
    t(lang, "diagMutes", { count: String(Object.keys(settings.mutes ?? {}).length) }),
    t(lang, "diagState", { dir: `<code>${escapeHtml(ctx.lockDir)}</code>` }),
  ];
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars));
}

/** `/cost`: today, a week, the trend, the budget and the all-time total. */
async function sendCost(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const directory = ctx.activeProject?.directory;
  const now = Date.now();
  const midnight = localMidnight(now);
  const day = localDayKey(now);
  const [today, week, timeline, hours] = await Promise.all([
    collectStats(ctx, midnight, undefined, directory),
    collectStats(ctx, now - 7 * 86_400_000, undefined, directory),
    collectTimeline(ctx, 7, directory),
    collectHours(ctx, 7, directory),
  ]);
  recordDaily(ctx.lockDir, day, today.cost, today.sessions);

  const limit = ctx.config.budget.dailyUsd;
  const lines = [
    `<b>${t(lang, "costTitle")}</b>`,
    t(lang, "costToday", {
      cost: formatCost(today.cost),
      sessions: String(today.sessions),
    }),
  ];
  const elapsed = Math.max(1, now - midnight);
  if (elapsed > 3_600_000 && today.cost > 0) {
    lines.push(
      t(lang, "statsForecast", {
        cost: formatCost((today.cost / elapsed) * 86_400_000),
      })
    );
  }
  lines.push(
    t(lang, "costWeek", {
      cost: formatCost(week.cost),
      sessions: String(week.sessions),
    })
  );

  const peak = Math.max(...timeline.map((bucket) => bucket.cost), 0);
  if (peak > 0) {
    lines.push(
      t(lang, "statsSpark", {
        bars: `<code>${sparkline(timeline)}</code>`,
        peak: formatCost(peak),
      })
    );
  }
  const heatPeak = hours.reduce(
    (best, bucket) => (bucket.cost > best.cost ? bucket : best),
    hours[0]!
  );
  if (heatPeak.cost > 0) {
    lines.push(
      t(lang, "statsHeat", {
        bars: `<code>${sparkline(hours)}</code>`,
        hour: `${heatPeak.label}:00`,
        cost: formatCost(heatPeak.cost),
        sessions: String(heatPeak.sessions),
      })
    );
  }

  if (ctx.config.budget.sessionUsd > 0 || limit > 0) {
    lines.push(
      t(lang, "costBudget", {
        session: formatCost(ctx.config.budget.sessionUsd),
        daily: formatCost(limit),
      })
    );
  }
  if (limit > 0) {
    const left = Math.max(0, limit - today.cost);
    lines.push(
      t(lang, "costLeft", {
        left: formatCost(left),
        percent: String(Math.min(100, Math.round((today.cost / Math.max(0.0001, limit)) * 100))),
      })
    );
  } else {
    lines.push(t(lang, "costNoBudget"));
  }

  const stored = lifetimeTotals(ctx.lockDir);
  const lifetimeCost = Math.max(stored.cost, week.lifeCost);
  if (lifetimeCost > 0) {
    lines.push(
      t(lang, "statsLifetime", {
        cost: formatCost(lifetimeCost),
        sessions: String(week.lifeSessions),
      })
    );
  }

  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons: [
      [
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" },
        { text: t(lang, "statsHeatButton"), callback_data: "st:heat" },
        { text: t(lang, "statsCsvButton"), callback_data: "st:csv" },
      ],
      [menuButton(lang)],
    ],
  });
}

/** Status text shared by `/status` and the control panel. */
function statusText(ctx: AppContext): string {
  const lang = ctx.config.language;
  const events = (
    [
      [ctx.config.events.permission, "eventPermission", "🛡"],
      [ctx.config.events.question, "eventQuestion", "❓"],
      [ctx.config.events.idle, "eventIdle", "✅"],
      [ctx.config.events.error, "eventError", "⚠️"],
      [ctx.config.events.usage, "eventUsage", "⚡"],
    ] as const
  )
    .filter(([enabled]) => enabled)
    .map(([, key, icon]) => `${icon} ${t(lang, key)}`)
    .join(" · ");
  const ignore = [
    ctx.config.ignore.titles.length > 0
      ? `${t(lang, "ignoreTitles")}: ${ctx.config.ignore.titles.join(", ")}`
      : null,
    ctx.config.ignore.agents.length > 0
      ? `${t(lang, "ignoreAgents")}: ${ctx.config.ignore.agents.join(", ")}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const aliases = Object.keys(ctx.config.projects);
  const budget =
    ctx.config.budget.sessionUsd > 0 || ctx.config.budget.dailyUsd > 0
      ? `${t(lang, "budgetLabel")}: ${t(lang, "budgetStatus", {
          session:
            ctx.config.budget.sessionUsd > 0
              ? formatCost(ctx.config.budget.sessionUsd)
              : t(lang, "budgetNone"),
          daily:
            ctx.config.budget.dailyUsd > 0
              ? formatCost(ctx.config.budget.dailyUsd)
              : t(lang, "budgetNone"),
        })}`
      : undefined;
  const now = new Date();
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return truncateHtml(
    [
      t(lang, "statusTitle"),
      "━━━━━━━━━━━━",
      t(lang, "statusOnline"),
      ctx.silenced ? t(lang, "statusSilenced") : t(lang, "statusActive"),
      ctx.interactive ? t(lang, "statusInteractive") : t(lang, "statusStandby"),
      "",
      `📁 ${t(lang, "project")}: <b>${escapeHtml(ctx.project)}</b>`,
      `📣 ${t(lang, "eventsLabel")}: ${events || t(lang, "ignoreNone")}`,
      `🙈 ${t(lang, "ignoreLabel")}: ${escapeHtml(ignore || t(lang, "ignoreNone"))}`,
      ...(aliases.length > 0
        ? [
            `🗂 ${t(lang, "projectsList", {
              list: aliases
                .map((alias) => `<code>${escapeHtml(alias)}</code>`)
                .join(", "),
            })}`,
          ]
        : []),
      ...(budget ? [`💸 ${budget}`] : []),
      "",
      t(lang, "statusUpdated", { time }),
    ].join("\n"),
    ctx.config.maxMessageChars
  );
}

async function sendStatus(ctx: AppContext, messageId?: number): Promise<void> {
  const lang = ctx.config.language;
  const live = liveEnabled(ctx);
  const buttons: InlineButton[][] = [
    [
      { text: t(lang, "refreshButton"), callback_data: "st:r" },
      { text: t(lang, "menuStats"), callback_data: "m:stats" },
    ],
    [
      { text: t(lang, "runningTitle"), callback_data: "m:running" },
      { text: t(lang, "menuSettings"), callback_data: "m:settings" },
    ],
    [
      {
        text: t(lang, live ? "liveButtonUnpin" : "liveButtonPin"),
        callback_data: live ? "live:off" : "live:on",
      },
      menuButton(lang),
    ],
  ];
  const text = statusText(ctx);
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons });
  } else {
    await ctx.telegram.sendMessage(text, { keyboard: controlKeyboard(ctx), buttons });
  }
}

async function sendHelp(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage([t(lang, "help"), "", t(lang, "helpTasks")].join("\n"), {
    keyboard: controlKeyboard(ctx),
    buttons: [
      [menuButton(lang), { text: t(lang, "menuTask"), callback_data: "m:task" }],
      [
        { text: t(lang, "menuSessions"), callback_data: "m:sessions" },
        { text: t(lang, "menuAttach"), callback_data: "m:attach" },
      ],
    ],
  });
}

/** How to hand a photo/file to the agent (also a hub button and /attach). */
async function sendAttachHelp(ctx: AppContext): Promise<void> {
  await ctx.telegram.sendMessage(t(ctx.config.language, "attachHelp"), {
    keyboard: controlKeyboard(ctx),
    buttons: [navRow(ctx)],
  });
}

async function handleCommand(
  ctx: AppContext,
  command: string,
  chatId: number
): Promise<void> {
  const trimmed = command.trim();
  const head = trimmed.split(/\s+/, 1)[0] ?? "";
  const cmd = head.replace(/@\S+$/, "").toLowerCase();
  const rest = trimmed.slice(head.length).trim();
  // Any explicit command supersedes a pending template-name request.
  ctx.templateDraft = undefined;
  ctx.templateRename = undefined;
  ctx.templateEdit = undefined;
  ctx.scheduleEdit = undefined;
  ctx.modelSearchDraft = undefined;
  // An explicit command supersedes a menu draft; /reply is the exception and
  // deliberately uses the selected session.
  if (cmd !== "/reply") {
    ctx.selectedSession = undefined;
    ctx.taskDraft = undefined;
    ctx.searchDraft = undefined;
    ctx.scheduleDraft = undefined;
    ctx.renameDraft = undefined;
    ctx.commandDraft = undefined;
    ctx.worktreeDraft = undefined;
    ctx.taskModelQuery = undefined;
  }
  try {
    switch (cmd) {
      case "/start": {
        ctx.silenced = false;
        const lang = ctx.config.language;
        await ctx.telegram.sendMessage(
          [t(lang, "start", { chatId: String(chatId) }), "", t(lang, "menuHint")].join("\n"),
          { keyboard: controlKeyboard(ctx) }
        );
        return;
      }
      case "/menu": {
        await sendControlPanel(ctx);
        return;
      }
      case "/stop": {
        ctx.silenced = true;
        await ctx.telegram.sendMessage(t(ctx.config.language, "shuttingDone"), { silent: true });
        return;
      }
      case "/task": {
        await sendTask(ctx, rest);
        return;
      }
      case "/sessions": {
        await sendSessions(ctx, rest);
        return;
      }
      case "/reply": {
        await sendReply(ctx, rest);
        return;
      }
      case "/last": {
        await sendLast(ctx, rest);
        return;
      }
      case "/abort": {
        await sendAbort(ctx, rest);
        return;
      }
      case "/running": {
        await sendRunning(ctx);
        return;
      }
      case "/stats": {
        await sendStats(ctx, rest);
        return;
      }
      case "/find": {
        if (rest.trim() === "") await startFind(ctx);
        else await sendFindResults(ctx, rest.trim());
        return;
      }
      case "/again": {
        await sendAgain(ctx);
        return;
      }
      case "/templates": {
        await sendTemplates(ctx);
        return;
      }
      case "/diag": {
        await sendDiag(ctx);
        return;
      }
      case "/cost": {
        await sendCost(ctx);
        return;
      }
      case "/digest": {
        const arg = rest.trim().toLowerCase();
        const period: "day" | "week" | "yesterday" = /^(week|w|7d|нед|неделя)$/.test(arg)
          ? "week"
          : /^(yesterday|yest|вчера)$/.test(arg)
            ? "yesterday"
            : "day";
        await sendDigest(ctx, period);
        return;
      }
      case "/scheduled": {
        await sendScheduledList(ctx);
        return;
      }
      case "/attach": {
        await sendAttachHelp(ctx);
        return;
      }
      case "/commands": {
        await sendCommandCatalog(ctx, rest);
        return;
      }
      case "/skills": {
        await sendSkillCatalog(ctx, rest);
        return;
      }
      case "/github": {
        await sendGithubPanel(ctx);
        return;
      }
      case "/worktrees": {
        const token = rest.trim();
        const project = await projectFor(ctx, token);
        if (token !== "" && !project) {
          const projects = await listProjects(ctx);
          await ctx.telegram.sendMessage(
            t(ctx.config.language, "taskUnknown", {
              project: escapeHtml(token),
              list: projectsHint(ctx, projects),
            })
          );
          return;
        }
        if (project) {
          await sendWorktrees(ctx, {
            directory: project.directory,
            ...(project.alias ? { alias: project.alias } : {}),
            project: project.label,
          });
        } else {
          await sendWorktrees(ctx, await latestWorktreeInfo(ctx));
        }
        return;
      }
      case "/live": {
        const lang = ctx.config.language;
        const mode = rest.trim().toLowerCase();
        const enabled = liveEnabled(ctx);
        const wantOn =
          mode === "on" || mode === "вкл"
            ? true
            : mode === "off" || mode === "выкл"
              ? false
              : !enabled;
        if (wantOn) {
          const error = await enableLive(ctx);
          await ctx.telegram.sendMessage(error ?? t(lang, "liveEnabled"));
        } else {
          await disableLive(ctx);
          await ctx.telegram.sendMessage(t(lang, "liveDisabled"));
        }
        return;
      }
      case "/settings": {
        await sendSettings(ctx);
        return;
      }
      case "/status": {
        await sendStatus(ctx);
        return;
      }
      case "/setup": {
        const snippet = `<pre>${escapeHtml(setupSnippet(ctx))}</pre>`;
        await ctx.telegram.sendMessage(
          [
            "<b>opencode.jsonc</b>",
            snippet,
            `${t(ctx.config.language, "envVars")} <code>TELEGRAM_BOT_TOKEN</code> · <code>TELEGRAM_CHAT_ID=${escapeHtml(ctx.config.telegram.chatId)}</code>`,
          ].join("\n")
        );
        return;
      }
      default: {
        await sendHelp(ctx);
        return;
      }
    }
  } catch (error) {
    ctx.logError(`command ${cmd} failed: ${String(error)}`);
    const message = error instanceof Error ? error.message : String(error);
    try {
      await ctx.telegram.sendMessage(
        t(ctx.config.language, "commandFailed", {
          error: escapeHtml(truncate(message, 300)),
        })
      );
    } catch {
      // the edit/log already failed; nothing else to do
    }
  }
}

/** Kind of an incoming Telegram attachment. */
type IncomingKind = "photo" | "document" | "video" | "animation" | "video_note" | "audio" | "voice";

/** One downloadable file of an incoming message (photo/document/video/audio). */
interface IncomingFile {
  fileId: string;
  name: string;
  mime: string;
  size?: number;
  kind: IncomingKind;
}

/** Pick the meaningful file out of a Telegram message, if any. */
function incomingFile(msg: NonNullable<TelegramUpdate["message"]>): IncomingFile | undefined {
  if (msg.photo && msg.photo.length > 0) {
    const largest = [...msg.photo].sort(
      (a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0)
    )[0]!;
    return {
      fileId: largest.file_id,
      name: `photo-${msg.message_id}.jpg`,
      mime: "image/jpeg",
      size: largest.file_size,
      kind: "photo",
    };
  }
  const doc = msg.document ?? msg.video ?? msg.animation ?? msg.video_note ?? msg.audio;
  if (doc) {
    const kind: IncomingKind = msg.document
      ? "document"
      : msg.video
        ? "video"
        : msg.animation
          ? "animation"
          : msg.video_note
            ? "video_note"
            : "audio";
    return {
      fileId: doc.file_id,
      name:
        ("file_name" in doc ? doc.file_name : undefined) ??
        `${kind}-${msg.message_id}.${kind === "document" || kind === "audio" ? "bin" : "mp4"}`,
      mime: doc.mime_type ?? (kind === "audio" ? "audio/mpeg" : "video/mp4"),
      size: doc.file_size,
      kind,
    };
  }
  if (msg.voice) {
    return {
      fileId: msg.voice.file_id,
      name: `voice-${msg.message_id}.ogg`,
      mime: msg.voice.mime_type ?? "audio/ogg",
      size: msg.voice.file_size,
      kind: "voice",
    };
  }
  return undefined;
}

/** Default prompt for a file without a caption, by attachment kind. */
function attachmentPrompt(
  lang: AppContext["config"]["language"],
  file: IncomingFile,
  caption: string | undefined
): string {
  const text = caption?.trim();
  if (text) return text;
  if (file.kind === "voice" || file.kind === "audio") return t(lang, "attachVoicePrompt");
  if (file.kind === "video" || file.kind === "animation" || file.kind === "video_note") {
    return t(lang, "attachVideoPrompt");
  }
  return t(lang, "attachOnlyPrompt");
}

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
/** Telegram delivers an album as separate updates; wait a moment for the rest. */
const ALBUM_FLUSH_MS = 1_200;

type TelegramMessage = NonNullable<TelegramUpdate["message"]>;

interface AlbumItem {
  msg: TelegramMessage;
  file: IncomingFile;
}

interface AlbumBuffer {
  ctx: AppContext;
  items: AlbumItem[];
  timer: ReturnType<typeof setTimeout>;
}

/** Pending media groups, keyed by `chatId:media_group_id`. */
const albumBuffers = new Map<string, AlbumBuffer>();

/** Most recent top-level session, scoped to the picked project when set. */
async function latestSessionTarget(
  ctx: AppContext
): Promise<{ sessionID: string; title: string; at: number } | undefined> {
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : undefined;
  const latest = (await listAllSessions(ctx))
    .filter((session) => typeof session.id === "string" && !session.parentID)
    .filter(
      (session) =>
        scope === undefined ||
        dirKey(session.location?.directory ?? session.directory ?? "") === scope
    )
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  return latest
    ? { sessionID: latest.id, title: latest.title ?? latest.id, at: Date.now() }
    : undefined;
}

/**
 * Explicit reply wins; otherwise the armed session; otherwise the newest
 * session (so a plain file/photo/voice message works without pre-selecting).
 */
async function resolveAttachmentTarget(
  ctx: AppContext,
  msg: TelegramMessage
): Promise<{ sessionID: string; title: string; at: number } | undefined> {
  const replied = replyTargetOf(ctx, msg.reply_to_message?.message_id);
  if (replied) return { sessionID: replied, title: replied, at: Date.now() };
  const selected = ctx.selectedSession;
  if (selected && Date.now() - selected.at < DRAFT_TTL_MS) return selected;
  if (selected) ctx.selectedSession = undefined;
  return latestSessionTarget(ctx);
}

/** Project used when a file arrives with no session to attach it to. */
async function attachmentProject(ctx: AppContext): Promise<ProjectRef> {
  if (ctx.activeProject) {
    return {
      directory: ctx.activeProject.directory,
      label: ctx.activeProject.label,
      ...(ctx.activeProject.alias ? { alias: ctx.activeProject.alias } : {}),
    };
  }
  const aliases = Object.keys(ctx.config.projects);
  const preferred = aliases.includes("default") ? "default" : aliases[0];
  if (preferred) {
    const project = await resolveProject(ctx, preferred);
    if (project) return project;
  }
  return { directory: ctx.root, label: ctx.project };
}

/** Download one attachment, reporting size/network problems to the chat. */
async function downloadAttachment(
  ctx: AppContext,
  lang: AppContext["config"]["language"],
  file: IncomingFile
): Promise<Buffer | undefined> {
  if (file.size !== undefined && file.size > MAX_ATTACHMENT_BYTES) {
    await ctx.telegram.sendMessage(t(lang, "attachTooBig"));
    return undefined;
  }
  let data: Buffer;
  try {
    const filePath = await ctx.telegram.getFile(file.fileId);
    if (!filePath) throw new Error("getFile returned no path");
    data = await ctx.telegram.downloadFile(filePath);
  } catch (error) {
    ctx.logError(`attachment download failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "attachFailed"));
    return undefined;
  }
  if (data.length > MAX_ATTACHMENT_BYTES) {
    await ctx.telegram.sendMessage(t(lang, "attachTooBig"));
    return undefined;
  }
  return data;
}

function isAudioKind(file: IncomingFile): boolean {
  return file.kind === "voice" || file.kind === "audio";
}

/**
 * Transcribe a voice/audio attachment when a backend is available. Returns the
 * prompt text (caption + transcript) or undefined to keep the old behaviour of
 * forwarding the audio file to the agent.
 */
async function transcribedPrompt(
  ctx: AppContext,
  file: IncomingFile,
  data: Buffer,
  caption: string | undefined
): Promise<string | undefined> {
  if (!isAudioKind(file) || !canTranscribe(ctx)) return undefined;
  const transcript = await transcribeAudio(ctx, {
    data,
    mime: file.mime,
    name: file.name,
  });
  if (!transcript) return undefined;
  const text = caption?.trim();
  const label = t(ctx.config.language, "transcriptLabel");
  return text ? `${text}\n\n${label}\n${transcript}` : transcript;
}

/** Fetch a Telegram file and hand it to the session as a data-URL prompt file. */
async function handleAttachment(ctx: AppContext, msg: TelegramMessage): Promise<void> {
  const lang = ctx.config.language;
  const file = incomingFile(msg);
  if (!file) return;
  const target = await resolveAttachmentTarget(ctx, msg);
  const data = await downloadAttachment(ctx, lang, file);
  if (!data) return;
  const transcript = await transcribedPrompt(ctx, file, data, msg.caption);
  const text = transcript ?? attachmentPrompt(lang, file, msg.caption);
  const files = transcript ? undefined : [{ uri: `data:${file.mime};base64,${data.toString("base64")}`, name: file.name }];
  try {
    if (target) {
      await promptSession(ctx, target.sessionID, await titleOf(ctx, target.sessionID), text, files);
    } else {
      // No session exists yet: start a new task with the file in the selected
      // (or default) project instead of leaving the attachment unanswered.
      const project = await attachmentProject(ctx);
      await createTask(ctx, {
        alias: project.alias ?? project.label,
        project: { directory: project.directory, label: project.label },
        text,
        ...(files && files.length > 0 ? { files } : {}),
      });
    }
    ctx.selectedSession = undefined;
  } catch (error) {
    // The host may reject audio/video because the selected model cannot read it.
    ctx.logError(`attachment prompt failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "attachRejected"));
  }
}

/** Buffer one photo/video of an album; returns false when it is not an album. */
function bufferAlbum(ctx: AppContext, msg: TelegramMessage, file: IncomingFile): boolean {
  const group = msg.media_group_id;
  if (!group) return false;
  const key = `${msg.chat.id}:${group}`;
  const existing = albumBuffers.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    existing.items.push({ msg, file });
    existing.timer = albumTimer(key);
  } else {
    albumBuffers.set(key, { ctx, items: [{ msg, file }], timer: albumTimer(key) });
  }
  return true;
}

function albumTimer(key: string): ReturnType<typeof setTimeout> {
  const timer = setTimeout(() => {
    void flushAlbum(key).catch(() => undefined);
  }, ALBUM_FLUSH_MS);
  (timer as unknown as { unref?: () => void }).unref?.();
  return timer;
}

/** Send buffered album items as one prompt with several files. */
async function flushAlbum(key: string): Promise<void> {
  const buffer = albumBuffers.get(key);
  if (!buffer) return;
  albumBuffers.delete(key);
  const ctx = buffer.ctx;
  const lang = ctx.config.language;
  const items = buffer.items;
  const first = items[0]?.msg;
  if (!first) return;
  const target = await resolveAttachmentTarget(ctx, first);
  const caption = items
    .map((item) => item.msg.caption?.trim())
    .find((value): value is string => typeof value === "string" && value !== "");
  const files: PromptFileAttachment[] = [];
  for (const item of items) {
    const data = await downloadAttachment(ctx, lang, item.file);
    if (!data) continue;
    files.push({
      uri: `data:${item.file.mime};base64,${data.toString("base64")}`,
      name: item.file.name,
    });
  }
  if (files.length === 0) return;
  try {
    if (target) {
      await promptSession(
        ctx,
        target.sessionID,
        await titleOf(ctx, target.sessionID),
        caption ?? t(lang, "attachAlbumPrompt", { count: String(files.length) }),
        files
      );
    } else {
      const project = await attachmentProject(ctx);
      await createTask(ctx, {
        alias: project.alias ?? project.label,
        project: { directory: project.directory, label: project.label },
        text: caption ?? t(lang, "attachAlbumPrompt", { count: String(files.length) }),
        files,
      });
    }
    ctx.selectedSession = undefined;
  } catch (error) {
    ctx.logError(`album prompt failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "attachRejected"));
  }
}

async function handleMessage(ctx: AppContext, update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg) return;
  if (!sameChat(ctx, msg.chat?.id)) return;
  if (!chatTypeAllowed(ctx, msg.chat?.type, msg.chat?.id)) return;
  if (!userAllowed(ctx, msg.from?.id)) return;
  if (typeof msg.text !== "string") {
    if (
      msg.photo ||
      msg.document ||
      msg.video ||
      msg.video_note ||
      msg.animation ||
      msg.audio ||
      msg.voice
    ) {
      // Albums arrive as several updates sharing `media_group_id`; buffer them
      // so the agent receives one prompt with every file instead of N tasks.
      // A file is not a draft answer: drop pending text input flows, but keep
      // the armed session selection because the attachment targets it.
      ctx.taskDraft = undefined;
      ctx.searchDraft = undefined;
      ctx.scheduleDraft = undefined;
      ctx.renameDraft = undefined;
      ctx.gitDraft = undefined;
      ctx.commandDraft = undefined;
      ctx.worktreeDraft = undefined;
      ctx.templateDraft = undefined;
      ctx.templateRename = undefined;
      ctx.templateEdit = undefined;
      ctx.scheduleEdit = undefined;
      ctx.fileBrowser = undefined;
      ctx.modelSearchDraft = undefined;
      const file = incomingFile(msg);
      if (file && bufferAlbum(ctx, msg, file)) return;
      await handleAttachment(ctx, msg);
    }
    return;
  }
  const lang = ctx.config.language;
  const text = msg.text.trim();
  lastUpdateAt = Date.now();
  const action = menuAction(ctx, text);
  if (action) {
    await runMenuAction(ctx, action);
    return;
  }
  if (text.startsWith("/")) {
    await handleCommand(ctx, text, msg.chat.id);
    return;
  }
  // Model picker search: the next plain message filters the model list.
  if (ctx.modelSearchDraft) {
    const draft = ctx.modelSearchDraft;
    ctx.modelSearchDraft = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const query = truncate(text.replace(/\s+/g, " ").trim(), 80);
    try {
      if (draft.kind === "task") {
        if (!ctx.taskDraft) {
          await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
          return;
        }
        await sendModelPicker(ctx, 0, query);
      } else if (draft.sessionID && /^ses_[A-Za-z0-9]+$/.test(draft.sessionID)) {
        ctx.sessionModelQueries ??= new Map();
        if (query) ctx.sessionModelQueries.set(draft.sessionID, query);
        else ctx.sessionModelQueries.delete(draft.sessionID);
        await sendSessionModelPicker(ctx, draft.sessionID, 0);
      }
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  // A Telegram reply to a notification targets that exact session.
  const sessionID = replyTargetOf(ctx, msg.reply_to_message?.message_id);
  if (sessionID) {
    // An explicit reply is not a template name; drop any armed name prompt.
    ctx.templateDraft = undefined;
    ctx.templateRename = undefined;
    ctx.templateEdit = undefined;
    ctx.scheduleEdit = undefined;
    try {
      await promptSession(ctx, sessionID, await titleOf(ctx, sessionID), text);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", {
          error: escapeHtml(truncate(String(error), 200)),
        })
      );
    }
    return;
  }
  // Rename flow: the next plain message is the new title.
  if (ctx.renameDraft) {
    const draft = ctx.renameDraft;
    ctx.renameDraft = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text === "") return;
    try {
      await updateSession(ctx, draft.sessionID, { title: truncateTitle(text) });
      ctx.sessionTitles.set(draft.sessionID, truncateTitle(text));
      await ctx.telegram.sendMessage(t(lang, "renamedToast"));
      await sendSessionCard(ctx, draft.sessionID);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  // Git worktree creation flow: the next plain message is the branch name.
  if (ctx.worktreeDraft) {
    const draft = ctx.worktreeDraft;
    ctx.worktreeDraft = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text === "") return;
    try {
      const result = await gitWorktreeAdd(draft.directory, text);
      if (result.ok) {
        await ctx.telegram.sendMessage(
          t(lang, "worktreeCreated", {
            branch: escapeHtml(truncate(text.trim(), 80)),
            path: escapeHtml(truncate(result.path ?? "", 120)),
          })
        );
        const alias = aliasForDirectory(ctx, draft.directory);
        await sendWorktrees(ctx, {
          directory: draft.directory,
          ...(alias ? { alias } : {}),
          project: draft.project,
          ...(draft.sessionID ? { sessionID: draft.sessionID } : {}),
        });
      } else if (result.output === WORKTREE_BAD_BRANCH) {
        await ctx.telegram.sendMessage(
          t(lang, "worktreeBadBranch", {
            name: `<b>${escapeHtml(truncate(text.trim(), 80))}</b>`,
          })
        );
      } else if (result.output === WORKTREE_PATH_EXISTS) {
        await ctx.telegram.sendMessage(
          t(lang, "worktreePathExists", {
            path: escapeHtml(truncate(result.path ?? "", 120)),
          })
        );
      } else {
        await ctx.telegram.sendMessage(
          t(lang, "worktreeCreateFailed", {
            error: escapeHtml(truncate(result.output, 300)),
          })
        );
      }
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  // Git commit flow: the next plain message is the commit message.
  if (ctx.gitDraft) {
    const draft = ctx.gitDraft;
    ctx.gitDraft = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text === "") return;
    try {
      const result = await gitCommit(draft.directory, text);
      await ctx.telegram.sendMessage(
        result.ok
          ? t(lang, "gitCommitted")
          : t(lang, "gitCommitFailed", {
              error: escapeHtml(truncate(result.output, 300)),
            })
      );
      if (result.ok) await sendGitPanel(ctx, draft.sessionID);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  // Command/skill argument flow: the next plain message is the argument list.
  if (ctx.commandDraft) {
    const draft = ctx.commandDraft;
    ctx.commandDraft = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    try {
      await runCatalogEntry(ctx, draft.sessionID, draft.kind, draft.name, text);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  // Search flow: the next plain message is the query.
  if (ctx.searchDraft) {
    const draft = ctx.searchDraft;
    ctx.searchDraft = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text === "") return;
    try {
      if (draft.mode === "transcript") await sendFindResults(ctx, text);
      else await sendSearchResults(ctx, text);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  // Scheduled job text edit: the next plain message replaces the task text.
  if (ctx.scheduleEdit) {
    const draft = ctx.scheduleEdit;
    ctx.scheduleEdit = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const job = loadScheduled(ctx.lockDir).find((item) => item.id === draft.id);
    if (!job) {
      await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
      return;
    }
    if (text === "") return;
    replaceScheduled(ctx.lockDir, { ...job, text });
    await sendScheduledJob(ctx, draft.id);
    return;
  }
  // Template text edit flow: the next plain message replaces the task text.
  if (ctx.templateEdit) {
    const draft = ctx.templateEdit;
    ctx.templateEdit = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const existing = loadTemplateList(ctx);
    if (!existing.some((item) => item.id === draft.id)) {
      await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
      return;
    }
    if (text === "") return;
    updateRuntimeSettings(ctx.lockDir, {
      templates: existing.map((item) => (item.id === draft.id ? { ...item, text } : item)),
    });
    await sendTemplateCard(ctx, draft.id);
    return;
  }
  // Template rename flow: the next plain message is the new template name.
  if (ctx.templateRename) {
    const draft = ctx.templateRename;
    ctx.templateRename = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const name = truncate(text.replace(/\s+/g, " ").trim(), 60);
    const existing = loadTemplateList(ctx);
    if (!existing.some((item) => item.id === draft.id)) {
      await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
      return;
    }
    if (name === "") return;
    updateRuntimeSettings(ctx.lockDir, {
      templates: existing.map((item) => (item.id === draft.id ? { ...item, name } : item)),
    });
    await sendTemplates(
      ctx,
      undefined,
      t(lang, "templateRenamed", { name: `<b>${escapeHtml(name)}</b>` })
    );
    return;
  }
  // Template save flow: the next plain message is the template name.
  if (ctx.templateDraft) {
    const draft = ctx.templateDraft;
    ctx.templateDraft = undefined;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const name = truncate(text.replace(/\s+/g, " ").trim(), 60);
    if (name === "") return;
    const existing = loadRuntimeSettings(ctx.lockDir).templates ?? [];
    let id = templateId();
    while (existing.some((item) => item.id === id)) id = templateId();
    const tpl: TaskTemplate = {
      id,
      name,
      ...draft.task,
      at: Date.now(),
    };
    updateRuntimeSettings(ctx.lockDir, {
      templates: [...existing, tpl].slice(-50),
    });
    await sendTemplates(
      ctx,
      undefined,
      t(lang, "templateSaved", { name: `<b>${escapeHtml(name)}</b>` })
    );
    return;
  }
  // The next plain message after a menu selection is the task or reply text.
  const taskDraft = ctx.taskDraft;
  if (taskDraft) {
    if (Date.now() - taskDraft.at > DRAFT_TTL_MS) {
      ctx.taskDraft = undefined;
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text === "") return;
    try {
      await sendTaskFromDraft(ctx, text);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  const selected = ctx.selectedSession;
  if (!selected) return;
  ctx.selectedSession = undefined;
  if (Date.now() - selected.at > DRAFT_TTL_MS) {
    await ctx.telegram.sendMessage(t(lang, "draftExpired"));
    return;
  }
  try {
    await promptSession(ctx, selected.sessionID, selected.title, text);
  } catch (error) {
    await ctx.telegram.sendMessage(
      t(lang, "commandFailed", {
        error: escapeHtml(truncate(String(error), 200)),
      })
    );
  }
}

async function handleCallback(ctx: AppContext, update: TelegramUpdate): Promise<void> {
  const cb = update.callback_query;
  if (!cb?.message) return;
  if (!sameChat(ctx, cb.message.chat?.id)) return;
  if (!chatTypeAllowed(ctx, cb.message.chat?.type, cb.message.chat?.id)) return;
  if (!userAllowed(ctx, cb.from?.id)) return;

  const messageId = cb.message.message_id;
  const entry = messageId !== undefined ? ctx.pending.get(messageId) : undefined;
  lastUpdateAt = Date.now();
  // Any inline tap supersedes a pending model search prompt.
  ctx.modelSearchDraft = undefined;

  // Inline hub: every action is reachable from one ☰ Меню tap.
  if (cb.data?.startsWith("m:")) {
    const action = cb.data.slice(2) as MenuAction;
    const known: MenuAction[] = [
      "menu",
      "sessions",
      "reply",
      "task",
      "new",
      "last",
      "abort",
      "running",
      "stats",
      "project",
      "search",
      "find",
      "again",
      "templates",
      "diag",
      "cost",
      "digest",
      "scheduled",
      "attach",
      "commands",
      "github",
      "worktrees",
      "settings",
      "status",
      "help",
    ];
    if (!known.includes(action)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await runMenuAction(ctx, action);
    } catch (error) {
      ctx.logError(`menu action ${action} failed: ${String(error)}`);
    }
    return;
  }

  // Pinned live status card: pin/unpin from the status screen.
  if (cb.data === "live:on" || cb.data === "live:off") {
    const lang = ctx.config.language;
    try {
      if (cb.data === "live:on") {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        const error = await enableLive(ctx);
        if (error) await ctx.telegram.sendMessage(error);
      } else {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "liveDisabled"));
        await disableLive(ctx);
        await ctx.telegram.sendMessage(t(lang, "liveDisabled"));
      }
      await sendStatus(ctx, messageId);
    } catch (error) {
      ctx.logError(`live toggle failed: ${String(error)}`);
    }
    return;
  }

  // Status card refresh: edit the same message in place, no new spam.
  if (cb.data === "st:r") {
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(ctx.config.language, "statusRefreshed")
      );
      await sendStatus(ctx, messageId);
    } catch (error) {
      ctx.logError(`status refresh failed: ${String(error)}`);
    }
    return;
  }

  // "🔄 Refresh" on the session list: re-read the host and edit in place.
  if (cb.data === "slist") {
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(ctx.config.language, "menuProcessing")
      );
      await refreshSessions(ctx, messageId);
    } catch (error) {
      ctx.logError(`session refresh failed: ${String(error)}`);
    }
    return;
  }

  // "🔄 Refresh" on the running screen.
  if (cb.data === "runlist") {
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(ctx.config.language, "menuProcessing")
      );
      await refreshRunning(ctx, messageId);
    } catch (error) {
      ctx.logError(`running refresh failed: ${String(error)}`);
    }
    return;
  }

  // Paged "last answer" view: older/newer.
  if (cb.data === "ap:prev" || cb.data === "ap:next") {
    try {
      const handled = await turnAnswerPage(
        ctx,
        messageId,
        cb.data === "ap:next" ? "next" : "prev"
      );
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        handled ? undefined : t(ctx.config.language, "expiredOrStale")
      );
    } catch (error) {
      ctx.logError(`answer page failed: ${String(error)}`);
    }
    return;
  }

  // Session picker: remember the tapped session for the following /reply.
  if (cb.data?.startsWith("sel:")) {
    const sessionID = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const title = ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title;
    if (!title) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.selectedSession = { sessionID, title, at: Date.now() };
    ctx.taskDraft = undefined;
    const lang = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "sessionSelectedToast"));
      if (messageId !== undefined) {
        await ctx.telegram.editMessageText(
          messageId,
          t(lang, "sessionsSelected", {
            session: `<b>${escapeHtml(truncate(title, 80))}</b>`,
          }),
          {
            buttons: [
              [
                { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
                { text: t(lang, "menuLast"), callback_data: `last:${sessionID}` },
              ],
              [
                { text: t(lang, "manageButton"), callback_data: `sx:${sessionID}` },
                { text: t(lang, "backToSessions"), callback_data: "slist" },
              ],
            ],
          }
        );
      }
    } catch (error) {
      ctx.logError(`session picker update failed: ${String(error)}`);
    }
    return;
  }

  // "📄 File" under an answer: the full Markdown, nothing lost to pagination.
  if (cb.data?.startsWith("af:")) {
    const sessionID = cb.data.slice(3);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      const view = messageId === undefined ? undefined : ctx.answerPages.get(messageId);
      const text = view?.source ?? (await lastAssistantText(ctx, sessionID));
      if (!text) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "lastEmpty"));
        return;
      }
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "answerFileSent"));
      const title =
        view?.title ?? ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title ?? sessionID;
      await ctx.telegram.sendDocumentUpload(
        Buffer.from(text.endsWith("\n") ? text : `${text}\n`, "utf8"),
        `opencode-answer-${sessionID}.md`,
        "text/markdown",
        t(ctx.config.language, "answerFileCaption", { session: escapeHtml(truncate(title, 80)) })
      );
    } catch (error) {
      ctx.logError(`answer file failed: ${String(error)}`);
    }
    return;
  }

  // Subagent detail card (tapped in /running or in the parent's subagent list).
  if (cb.data?.startsWith("sub:")) {
    const sessionID = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendSubagentCard(ctx, sessionID, messageId);
    } catch (error) {
      ctx.logError(`subagent card failed: ${String(error)}`);
    }
    return;
  }

  // Subagent list of one parent session.
  if (cb.data?.startsWith("subl:")) {
    const parentID = cb.data.slice(5);
    if (!/^ses_[A-Za-z0-9]+$/.test(parentID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendSubagentList(ctx, parentID, messageId);
    } catch (error) {
      ctx.logError(`subagent list failed: ${String(error)}`);
    }
    return;
  }

  // "Back to parent" from a subagent card.
  if (cb.data?.startsWith("subp:")) {
    const parentID = cb.data.slice(5);
    if (!/^ses_[A-Za-z0-9]+$/.test(parentID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const known = (await listAllSessions(ctx)).find((session) => session.id === parentID);
    if (!known) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      await sendSessionCard(ctx, parentID, messageId);
    } catch (error) {
      ctx.logError(`subagent parent failed: ${String(error)}`);
    }
    return;
  }

  // "📄 Last reply" on a session card (or in the /last picker).
  if (cb.data?.startsWith("last:")) {
    const sessionID = cb.data.slice(5);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const title = ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title;
    if (!title) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendSessionLast(ctx, sessionID, title);
    } catch (error) {
      ctx.logError(`last reply failed: ${String(error)}`);
    }
    return;
  }

  // Command and skill catalogs: list, page, run, or ask for arguments.
  const catalogAction = /^(cmdl|cmdgo|cmda|skll|sklgo|sklarg):(ses_[A-Za-z0-9]+):(\d+)$/.exec(
    cb.data ?? ""
  );
  if (catalogAction) {
    const lang = ctx.config.language;
    const [, kind, sid, rawIndex] = catalogAction;
    const index = Number(rawIndex);
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      const data = await sessionCardData(ctx, sid!);
      const directory = data.directory ?? ctx.root;
      if (
        !ctx.catalog ||
        ctx.catalog.sessionID !== sid ||
        dirKey(ctx.catalog.directory) !== dirKey(directory)
      ) {
        await loadCatalog(ctx, sid!, directory);
      }
      const catalog = ctx.catalog;
      if (!catalog) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      const target = { sessionID: sid!, title: data.title, directory };
      if (kind === "cmdl" || kind === "skll") {
        await sendCatalog(
          ctx,
          target,
          kind === "cmdl" ? "commands" : "skills",
          Number.isFinite(index) ? index : 0,
          messageId
        );
        return;
      }
      const isCommand = kind === "cmdgo" || kind === "cmda";
      const entry = isCommand ? catalog.commands[index] : catalog.skills[index];
      if (!entry) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      if (kind === "cmda" || kind === "sklarg") {
        ctx.commandDraft = {
          sessionID: sid!,
          name: entry.name,
          kind: isCommand ? "command" : "skill",
          at: Date.now(),
        };
        await ctx.telegram.sendMessage(
          t(lang, "commandsAskArgs", { name: `<code>/${escapeHtml(entry.name)}</code>` }),
          {
            buttons: [
              [
                { text: t(lang, "cancelButton"), callback_data: "cancel" },
                menuButton(lang),
              ],
            ],
          }
        );
        return;
      }
      try {
        await runCatalogEntry(
          ctx,
          sid!,
          isCommand ? "command" : "skill",
          entry.name,
          ""
        );
      } catch (error) {
        ctx.logError(`catalog run failed: ${String(error)}`);
        await ctx.telegram.sendMessage(
          t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
        );
      }
    } catch (error) {
      ctx.logError(`catalog action failed: ${String(error)}`);
    }
    return;
  }

  // GitHub panel: tabs, issue cards and "take into work".
  if (cb.data?.startsWith("gh")) {
    const lang = ctx.config.language;
    try {
      if (cb.data === "gh:issues" || cb.data === "gh:pulls" || cb.data === "gh:refresh") {
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendGithubPanel(
          ctx,
          cb.data === "gh:pulls" ? "pulls" : "issues",
          messageId,
          cb.data === "gh:refresh"
        );
        return;
      }
      const card = /^gh(is|pr):(\d+)$/.exec(cb.data);
      if (card) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendGithubCard(ctx, card[1] === "is" ? "issue" : "pull", Number(card[2]), messageId);
        return;
      }
      const take = /^ghwk:(\d+)$/.exec(cb.data);
      if (take) {
        const index = Number(take[1]);
        const issue = ctx.githubView?.issues[index];
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          issue
            ? t(lang, "githubTakeAsk", { number: String(issue.number) })
            : t(lang, "menuProcessing")
        );
        try {
          await takeGithubIssue(ctx, index);
        } catch (error) {
          ctx.logError(`github take failed: ${String(error)}`);
          await ctx.telegram.sendMessage(
            t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
          );
        }
        return;
      }
      await staleCallbackAck(ctx, cb.id, messageId);
    } catch (error) {
      ctx.logError(`github action failed: ${String(error)}`);
    }
    return;
  }

  // Git worktrees: list, card, branch creation, task start, removal, prune.
  if (cb.data?.startsWith("wt:")) {
    const lang = ctx.config.language;
    const action = cb.data.slice(3);
    const match = /^(v|x|x!|t):(\d+)$/.exec(action);
    const index = match ? Number(match[2]) : -1;
    const view = ctx.worktreeView;
    const info: WorktreeInfo | undefined = view
      ? {
          directory: view.directory,
          ...(view.alias ? { alias: view.alias } : {}),
          project: view.project,
          ...(view.sessionID ? { sessionID: view.sessionID } : {}),
        }
      : undefined;
    try {
      if (action === "list") {
        if (!view || !info) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await sendWorktrees(ctx, info, messageId);
        return;
      }
      if (action === "n") {
        if (!view || !info) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        clearDrafts(ctx);
        ctx.worktreeDraft = {
          at: Date.now(),
          directory: view.directory,
          project: view.project,
          ...(view.sessionID ? { sessionID: view.sessionID } : {}),
        };
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang, "worktreeAskBranch", { project: escapeHtml(truncate(view.project, 60)) }),
          {
            buttons: [
              [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
            ],
          }
        );
        return;
      }
      if (action === "pr") {
        if (!view || !info) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        const result = await gitWorktreePrune(view.directory);
        await ctx.telegram.sendMessage(
          result.ok
            ? t(lang, "worktreePruned")
            : t(lang, "worktreePruneFailed", {
                error: escapeHtml(truncate(result.output, 300)),
              })
        );
        await sendWorktrees(ctx, info, messageId);
        return;
      }
      if (action.startsWith("v:")) {
        if (!view || index < 0 || index >= view.worktrees.length) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id);
        if (!(await sendWorktreeCard(ctx, index, messageId))) {
          await staleCallbackAck(ctx, cb.id, messageId);
        }
        return;
      }
      if (action.startsWith("x:")) {
        if (!view || index < 0 || index >= view.worktrees.length) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id);
        if (!(await sendWorktreeRemoveConfirm(ctx, index, messageId))) {
          await staleCallbackAck(ctx, cb.id, messageId);
        }
        return;
      }
      if (action.startsWith("x!:")) {
        const wt = view?.worktrees[index];
        if (!view || !info || !wt || wt.main) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        const result = await gitWorktreeRemove(view.directory, wt.path);
        await ctx.telegram.sendMessage(
          result.ok
            ? t(lang, "worktreeRemoved")
            : t(lang, "worktreeRemoveFailed", {
                error: escapeHtml(truncate(result.output, 300)),
              })
        );
        await sendWorktrees(ctx, info, messageId);
        return;
      }
      if (action.startsWith("t:")) {
        const wt = view?.worktrees[index];
        if (!view || !wt || wt.bare || wt.prunable !== undefined) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        clearDrafts(ctx);
        const title = worktreeTitle(lang, wt);
        ctx.taskDraft = {
          alias: view.alias ?? view.project,
          at: Date.now(),
          project: truncate(`${view.project} · ${title}`, 80),
          directory: wt.path,
        };
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang, "worktreeTaskAsk", {
            project: escapeHtml(truncate(view.project, 60)),
            branch: escapeHtml(truncate(title, 80)),
          }),
          {
            buttons: [
              [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
            ],
          }
        );
        return;
      }
      await staleCallbackAck(ctx, cb.id, messageId);
    } catch (error) {
      ctx.logError(`worktree action failed: ${String(error)}`);
      await ctx.telegram
        .sendMessage(
          t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
        )
        .catch(() => {});
    }
    return;
  }

  // Worktrees button on the git panel: open the list for that session project.
  if (cb.data?.startsWith("sxwt:")) {
    const lang = ctx.config.language;
    const sid = cb.data.slice(5);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      const data = await sessionCardData(ctx, sid);
      const directory = data.directory ?? ctx.root;
      const alias = aliasForDirectory(ctx, directory);
      await sendWorktrees(
        ctx,
        {
          directory,
          ...(alias ? { alias } : {}),
          project: alias ?? projectLabel(directory),
          sessionID: sid,
        },
        messageId
      );
    } catch (error) {
      ctx.logError(`worktrees open failed: ${String(error)}`);
    }
    return;
  }

  // Model search prompt for a live session picker.
  if (cb.data?.startsWith("sms:") || cb.data?.startsWith("smq:")) {
    const lang = ctx.config.language;
    const sid = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      if (cb.data.startsWith("smq:")) {
        ctx.sessionModelQueries ??= new Map();
        ctx.sessionModelQueries.delete(sid);
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await sendSessionModelPicker(ctx, sid, 0, messageId, "");
        return;
      }
      ctx.modelSearchDraft = { kind: "session", sessionID: sid, at: Date.now() };
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
      await ctx.telegram.sendMessage(t(lang, "modelSearchAsk"), {
        buttons: [
          [
            { text: t(lang, "backButton"), callback_data: `sxml:${sid}`.slice(0, 64) },
            { text: t(lang, "cancelButton"), callback_data: "cancel" },
          ],
        ],
      });
    } catch (error) {
      ctx.logError(`model search failed: ${String(error)}`);
    }
    return;
  }

  // Per-session controls: model, effort, agent, context, export, git and files.
  if (cb.data && /^sx(ctl|ml|ms|me|ef|ag|as|ex|gi|gc|gp|fb):/.test(cb.data)) {
    const lang = ctx.config.language;
    const body = cb.data;
    const parts = body.split(":");
    const sid = body.startsWith("sxctl:")
      ? body.slice(6)
      : body.startsWith("sxml:") ||
          body.startsWith("sxms:") ||
          body.startsWith("sxme:") ||
          body.startsWith("sxag:") ||
          body.startsWith("sxas:")
        ? parts[1] ?? ""
        : body.slice(5);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      if (body.startsWith("sxctl:")) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendSessionControls(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxml:")) {
        const page = Number(parts[2] ?? 0);
        await ctx.telegram.answerCallbackQuery(cb.id);
        // A fresh open (no page in callback) clears an old search filter;
        // pagination callbacks keep the active filter.
        await sendSessionModelPicker(
          ctx,
          sid,
          Number.isFinite(page) ? page : 0,
          messageId,
          parts[2] === undefined ? "" : undefined
        );
        return;
      }
      if (body.startsWith("sxms:")) {
        const index = Number(parts[2]);
        const data = await sessionCardData(ctx, sid);
        const models = await modelsFor(ctx, data.directory);
        const model = models[index];
        if (!model?.modelID || !model.providerID) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        // Models with effort variants ask for the effort before switching.
        if (modelVariantIds(model).length > 0) {
          await ctx.telegram.answerCallbackQuery(cb.id);
          await sendSessionEffortPicker(ctx, sid, index, messageId);
          return;
        }
        if (!ctx.client.session?.switchModel) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        try {
          await ctx.client.session.switchModel({
            sessionID: sid,
            model: { id: model.modelID, providerID: model.providerID },
          });
          const providers = await providersFor(ctx, data.directory);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang, "modelApplied", { name: displayModel(providers, model) })
          );
          await sendSessionControls(ctx, sid, messageId);
        } catch (error) {
          ctx.logError(`model switch failed: ${String(error)}`);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang, "modelFailed", { error: truncate(String(error), 100) }),
            { alert: true }
          );
        }
        return;
      }
      if (body.startsWith("sxef:")) {
        const data = await sessionCardData(ctx, sid);
        const models = await modelsFor(ctx, data.directory);
        const current = data.known?.model;
        const index = current
          ? models.findIndex(
              (model) => model.modelID === current.id && model.providerID === current.providerID
            )
          : -1;
        if (index < 0 || modelVariantIds(models[index]).length === 0) {
          await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "effortUnavailable"), {
            alert: true,
          });
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendSessionEffortPicker(ctx, sid, index, messageId);
        return;
      }
      if (body.startsWith("sxme:")) {
        const modelIndex = Number(parts[2]);
        const variantKey = parts[3] ?? "";
        const data = await sessionCardData(ctx, sid);
        const models = await modelsFor(ctx, data.directory);
        const model = models[modelIndex];
        if (!model?.modelID || !model.providerID || !ctx.client.session?.switchModel) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        let variant: string | undefined;
        if (variantKey !== "def") {
          const variants = modelVariantIds(model);
          const vi = Number(variantKey);
          if (!Number.isInteger(vi) || vi < 0 || vi >= variants.length) {
            await staleCallbackAck(ctx, cb.id, messageId);
            return;
          }
          variant = variants[vi];
        }
        try {
          await ctx.client.session.switchModel({
            sessionID: sid,
            model: {
              id: model.modelID,
              providerID: model.providerID,
              ...(variant ? { variant } : {}),
            },
          });
          const providers = await providersFor(ctx, data.directory);
          const name = displayModel(providers, model) + (variant ? ` · ${variantLabel(lang, variant)}` : "");
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang, "modelApplied", { name })
          );
          await sendSessionControls(ctx, sid, messageId);
        } catch (error) {
          ctx.logError(`model switch failed: ${String(error)}`);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang, "modelFailed", { error: truncate(String(error), 100) }),
            { alert: true }
          );
        }
        return;
      }
      if (body.startsWith("sxag:")) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendSessionAgentPicker(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxas:")) {
        const index = Number(parts[2]);
        const data = await sessionCardData(ctx, sid);
        const agents = await agentsFor(ctx, data.directory);
        const agent = agents[index];
        if (!agent?.id || !ctx.client.session?.switchAgent) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        try {
          await ctx.client.session.switchAgent({ sessionID: sid, agent: agent.id });
          ctx.sessionAgents.set(sid, agent.id);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang, "agentApplied", { name: agent.name ?? agent.id })
          );
          await sendSessionControls(ctx, sid, messageId);
        } catch (error) {
          ctx.logError(`agent switch failed: ${String(error)}`);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang, "agentFailed", { error: truncate(String(error), 100) }),
            { alert: true }
          );
        }
        return;
      }
      if (body.startsWith("sxex:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await exportTranscript(ctx, sid);
        return;
      }
      if (body.startsWith("sxgi:")) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendGitPanel(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxfb:")) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendProjectFiles(ctx, sid, "", messageId);
        return;
      }
      if (body.startsWith("sxgc:")) {
        const data = await sessionCardData(ctx, sid);
        const directory = data.directory ?? ctx.root;
        ctx.gitDraft = {
          sessionID: sid,
          directory,
          project: projectLabel(directory),
          at: Date.now(),
        };
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "gitCommitButton"));
        await ctx.telegram.sendMessage(
          t(lang, "gitAskMessage", { project: `<b>${escapeHtml(projectLabel(directory))}</b>` }),
          { buttons: [[{ text: t(lang, "cancelButton"), callback_data: "cancel" }]] }
        );
        return;
      }
      if (body.startsWith("sxgp:")) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        if (messageId !== undefined) {
          await ctx.telegram.editMessageText(messageId, t(lang, "gitPushConfirm"), {
            buttons: [
              [
                { text: t(lang, "confirmYes"), callback_data: `sxgp!:${sid}`.slice(0, 64) },
                { text: t(lang, "cancelButton"), callback_data: `sxgi:${sid}`.slice(0, 64) },
              ],
            ],
          });
        }
        return;
      }
      await staleCallbackAck(ctx, cb.id, messageId);
    } catch (error) {
      ctx.logError(`session controls failed: ${String(error)}`);
      await ctx.telegram
        .sendMessage(
          t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
        )
        .catch(() => {});
    }
    return;
  }

  // Confirmed push.
  if (cb.data?.startsWith("sxgp!:")) {
    const lang = ctx.config.language;
    const sid = cb.data.slice(6);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      const data = await sessionCardData(ctx, sid);
      const result = await gitPush(data.directory ?? ctx.root);
      await ctx.telegram.sendMessage(
        result.ok
          ? t(lang, "gitPushed")
          : t(lang, "gitPushFailed", { error: escapeHtml(truncate(result.output, 300)) })
      );
      await sendGitPanel(ctx, sid, messageId);
    } catch (error) {
      ctx.logError(`git push failed: ${String(error)}`);
    }
    return;
  }

  // Project file browser: open an entry or go up.
  if (cb.data?.startsWith("fbe:") || cb.data === "fbu") {
    const lang = ctx.config.language;
    const browser = ctx.fileBrowser;
    if (!browser) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      if (cb.data === "fbu") {
        const parent = path.dirname(browser.rel);
        await sendProjectFiles(
          ctx,
          browser.sessionID,
          parent === "." ? "" : parent,
          messageId
        );
        return;
      }
      const index = Number(cb.data.slice(4));
      const entry = browser.entries[index];
      if (!entry) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      if (entry.dir) {
        const rel = browser.rel === "" ? entry.name : path.join(browser.rel, entry.name);
        await sendProjectFiles(ctx, browser.sessionID, rel, messageId);
      } else {
        await sendProjectFile(ctx, index);
      }
    } catch (error) {
      ctx.logError(`file browser action failed: ${String(error)}`);
    }
    return;
  }

  // Session card and its management actions.
  if (cb.data?.startsWith("sx")) {
    const lang = ctx.config.language;
    const body = cb.data;
    const sid = body.startsWith("sxm:")
      ? body.split(":")[1] ?? ""
      : body.slice(body.indexOf(":") + 1);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      if (body.startsWith("sx:")) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxr:")) {
        ctx.renameDraft = { sessionID: sid, at: Date.now() };
        ctx.selectedSession = undefined;
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "renameButton"));
        const title = await titleOf(ctx, sid);
        await ctx.telegram.sendMessage(
          t(lang, "renameAsk", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
          { buttons: [[{ text: t(lang, "cancelButton"), callback_data: "cancel" }]] }
        );
        return;
      }
      if (body.startsWith("sxa:")) {
        const data = await sessionCardData(ctx, sid);
        await updateSession(ctx, sid, { archived: !data.archived });
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          t(lang, data.archived ? "unarchivedToast" : "archivedToast")
        );
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxc:")) {
        await compactSession(ctx, sid);
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "compactQueued"));
        return;
      }
      if (body.startsWith("sxf:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        const forked = await forkSession(ctx, sid);
        if (forked?.id) {
          if (forked.title) ctx.sessionTitles.set(forked.id, forked.title);
          await ctx.telegram.sendMessage(
            t(lang, "forkCreated", {
              session: `<code>${escapeHtml(forked.id)}</code>`,
            }),
            { buttons: [[{ text: t(lang, "replyToButton"), callback_data: `ans:${forked.id}` }]] }
          );
        }
        return;
      }
      if (body.startsWith("sxu:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await undoLastTurn(ctx, sid);
        await ctx.telegram.sendMessage(t(lang, "undoDone"));
        return;
      }
      if (body.startsWith("sxd!:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await deleteSession(ctx, sid);
        ctx.sessionTitles.delete(sid);
        if (messageId !== undefined) {
          await ctx.telegram.editMessageText(
            messageId,
            `<b>${escapeHtml(t(lang, "deleteDone"))}</b>`
          );
        }
        return;
      }
      if (body.startsWith("sxd:")) {
        const title = await titleOf(ctx, sid);
        await ctx.telegram.answerCallbackQuery(cb.id);
        if (messageId !== undefined) {
          await ctx.telegram.editMessageText(
            messageId,
            t(lang, "deleteConfirm", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
            {
              buttons: [
                [
                  { text: t(lang, "confirmYes"), callback_data: `sxd!:${sid}` },
                  { text: t(lang, "cancelButton"), callback_data: `sx:${sid}` },
                ],
              ],
            }
          );
        }
        return;
      }
      if (body.startsWith("sxm:")) {
        const cut = body.lastIndexOf(":");
        const code = body.slice(cut + 1);
        const until = muteExpiry(code);
        if (!until) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        addMute(ctx.lockDir, sessionMuteKey(sid), until);
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          t(lang, "muteToast", { until: formatMuteUntil(until, lang) })
        );
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxp:")) {
        const data = await sessionCardData(ctx, sid);
        if (!data.directory) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        const until = Date.now() + 3 * 3_600_000;
        addMute(ctx.lockDir, projectMuteKey(dirKey(data.directory)), until);
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          t(lang, "muteToast", { until: formatMuteUntil(until, lang) })
        );
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxn:")) {
        const data = await sessionCardData(ctx, sid);
        clearMute(ctx.lockDir, sessionMuteKey(sid));
        if (data.directory) clearMute(ctx.lockDir, projectMuteKey(dirKey(data.directory)));
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "unmuteToast"));
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      await staleCallbackAck(ctx, cb.id, messageId);
    } catch (error) {
      ctx.logError(`session action failed: ${String(error)}`);
      await ctx.telegram
        .sendMessage(
          t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
        )
        .catch(() => {});
    }
    return;
  }

  // "📥 .patch": download the last turn's diff as a file.
  if (cb.data?.startsWith("pat:")) {
    const lang = ctx.config.language;
    const sid = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      const files = await sessionDiff(ctx, sid);
      if (files.length === 0) {
        await ctx.telegram.sendMessage(t(lang, "diffEmpty"));
        return;
      }
      const body = files
        .map((file) => {
          const head = `diff --git a/${file.file} b/${file.file}`;
          return file.patch?.trim() ? `${head}\n${file.patch.trim()}` : head;
        })
        .join("\n\n");
      const title = await titleOf(ctx, sid);
      await ctx.telegram.sendDocumentUpload(
        Buffer.from(`${body}\n`, "utf8"),
        `${sid}.patch`,
        "text/x-patch",
        t(lang, "patchCaption", { session: escapeHtml(truncate(title, 60)) })
      );
    } catch (error) {
      ctx.logError(`patch download failed: ${String(error)}`);
    }
    return;
  }

  // "📎 File": send one changed file from the last turn.
  if (cb.data?.startsWith("sfile:")) {
    const lang = ctx.config.language;
    const parts = cb.data.split(":");
    const sid = parts[1] ?? "";
    const index = Number(parts[2]);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid) || !Number.isInteger(index) || index < 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      const sessions = await listAllSessions(ctx);
      const info = sessions.find((session) => session.id === sid);
      const directory = info?.location?.directory ?? info?.directory ?? ctx.root;
      const files = await sessionDiff(ctx, sid);
      const file = files[index];
      if (!file) {
        await ctx.telegram.sendMessage(t(lang, "diffEmpty"));
        return;
      }
      const absolute = path.resolve(directory, file.file);
      const root = path.resolve(directory);
      if (absolute !== root && !absolute.startsWith(root + path.sep)) {
        await ctx.telegram.sendMessage(t(lang, "fileMissing"));
        return;
      }
      let stat: ReturnType<typeof fs.statSync>;
      try {
        stat = fs.statSync(absolute);
      } catch {
        await ctx.telegram.sendMessage(t(lang, "fileMissing"));
        return;
      }
      if (!stat.isFile()) {
        await ctx.telegram.sendMessage(t(lang, "fileMissing"));
        return;
      }
      if (stat.size > 20 * 1024 * 1024) {
        await ctx.telegram.sendMessage(t(lang, "attachTooBig"));
        return;
      }
      await ctx.telegram.sendDocumentUpload(
        fs.readFileSync(absolute),
        path.basename(absolute),
        "application/octet-stream",
        t(lang, "fileCaption", { name: escapeHtml(path.basename(absolute)) })
      );
    } catch (error) {
      ctx.logError(`file send failed: ${String(error)}`);
    }
    return;
  }

  // "🔁 Repeat last task": run now or queue for an hour.
  if (cb.data === "agn" || cb.data === "agw") {
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(ctx.config.language, "menuProcessing")
      );
      if (messageId !== undefined) {
        await ctx.telegram.deleteMessage(messageId).catch(() => false);
      }
      await repeatLastTask(ctx, cb.data === "agw" ? 3_600_000 : 0);
    } catch (error) {
      ctx.logError(`repeat task failed: ${String(error)}`);
      await ctx.telegram
        .sendMessage(
          t(ctx.config.language, "commandFailed", {
            error: escapeHtml(truncate(String(error), 200)),
          })
        )
        .catch(() => {});
    }
    return;
  }

  // "✍️ Reply" on a notification: arm that session for the next plain text.
  if (cb.data?.startsWith("ans:")) {
    const sessionID = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang = ctx.config.language;
    const title = ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title;
    if (!title) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.taskDraft = undefined;
    ctx.templateDraft = undefined;
    ctx.selectedSession = { sessionID, title, at: Date.now() };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "sessionSelectedToast"));
      await ctx.telegram.sendMessage(
        t(lang, "replyAskText", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
        { buttons: [[menuButton(lang), { text: t(lang, "cancelButton"), callback_data: "cancel" }]] }
      );
    } catch (error) {
      ctx.logError(`reply prompt failed: ${String(error)}`);
    }
    return;
  }

  // Menu task flow: project chosen, the next plain text is the task.
  if (cb.data?.startsWith("tproj:")) {
    const lang = ctx.config.language;
    const alias = cb.data.slice(6);
    const project = await resolveProject(ctx, alias);
    if (!project) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.selectedSession = undefined;
    ctx.templateDraft = undefined;
    ctx.taskModelQuery = undefined;
    ctx.modelSearchDraft = undefined;
    ctx.taskDraft = {
      alias: project.alias ?? alias,
      at: Date.now(),
      project: project.label,
    };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      await sendTaskSetup(ctx, messageId);
    } catch (error) {
      ctx.logError(`task picker update failed: ${String(error)}`);
    }
    return;
  }

  // Menu project filter (sessions/stats/last/abort scope).
  if (cb.data?.startsWith("proj:")) {
    const lang = ctx.config.language;
    const token = cb.data.slice(5);
    try {
      if (token === "all") {
        ctx.activeProject = undefined;
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "projectAllSelected"));
        if (messageId !== undefined) {
          await ctx.telegram.editMessageText(
            messageId,
            `<b>${t(lang, "projectAllSelected")}</b>`,
            {
              buttons: [
                [
                  menuButton(lang),
                  { text: t(lang, "menuSessions"), callback_data: "m:sessions" },
                  { text: t(lang, "menuStats"), callback_data: "m:stats" },
                ],
              ],
            }
          );
        }
        return;
      }
      const project = await resolveProject(ctx, token);
      if (!project) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      ctx.activeProject = {
        alias: project.alias,
        directory: project.directory,
        label: project.label,
      };
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang, "projectSelected", { project: project.label })
      );
      if (messageId !== undefined) {
        await ctx.telegram.editMessageText(
          messageId,
          [
            t(lang, "projectSelected", { project: `<b>${escapeHtml(project.label)}</b>` }),
            t(lang, "projectHint"),
          ].join("\n"),
          {
            buttons: [
              [
                menuButton(lang),
                { text: t(lang, "menuSessions"), callback_data: "m:sessions" },
                { text: t(lang, "menuStats"), callback_data: "m:stats" },
              ],
            ],
          }
        );
      }
    } catch (error) {
      ctx.logError(`project picker failed: ${String(error)}`);
    }
    return;
  }

  // Notification settings panel.
  if (cb.data === "settings") {
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`settings panel failed: ${String(error)}`);
    }
    return;
  }

  // Notification toggles (persisted in the shared state directory).
  if (cb.data?.startsWith("evt:")) {
    const lang = ctx.config.language;
    const key = cb.data.slice(4);
    if (
      key !== "permission" &&
      key !== "question" &&
      key !== "idle" &&
      key !== "error" &&
      key !== "usage"
    ) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const saved = loadRuntimeSettings(ctx.lockDir);
    const next = !ctx.config.events[key];
    ctx.config.events[key] = next;
    // Merge only this key: the rest of the runtime overrides (budget, digest,
    // mutes, lastTask, language, idle pause) must survive a notification toggle.
    updateRuntimeSettings(ctx.lockDir, {
      events: { ...saved.events, [key]: next },
    });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "settingsSaved"));
      await sendSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`settings toggle failed: ${String(error)}`);
    }
    return;
  }

  // Chat settings hub: budget, digest, progress, language, pause.
  if (cb.data?.startsWith("set:")) {
    const lang = ctx.config.language;
    const key = cb.data.slice(4);
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      if (key === "budget") await sendBudgetSettings(ctx, messageId);
      else if (key === "digest") await sendDigestSettings(ctx, messageId);
      else if (key === "progress") await sendProgressSettings(ctx, messageId);
      else if (key === "tts") await sendTtsSettings(ctx, messageId);
      else if (key === "quiet") await sendQuietSettings(ctx, messageId);
      else if (key === "context") await sendContextSettings(ctx, messageId);
      else if (key === "lang") await sendLanguageSettings(ctx, messageId);
      else if (key === "idle") await sendIdleSettings(ctx, messageId);
      else if (key === "delivery") await sendDeliverySettings(ctx, messageId);
      else await sendSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`settings submenu failed: ${String(error)}`);
    }
    return;
  }

  // Delivery mode for prompts to a running session.
  if (cb.data === "dlv:steer" || cb.data === "dlv:queue") {
    const lang = ctx.config.language;
    const mode = cb.data === "dlv:queue" ? "queue" : "steer";
    ctx.config.delivery = mode;
    updateRuntimeSettings(ctx.lockDir, { delivery: mode });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang, mode === "queue" ? "deliveryQueueSaved" : "deliverySteerSaved")
      );
      await sendDeliverySettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`delivery setting failed: ${String(error)}`);
    }
    return;
  }

  // Quiet hours: "quiet:night" / "quiet:late" / "quiet:midnight" / "quiet:off".
  if (cb.data?.startsWith("quiet:")) {
    const lang = ctx.config.language;
    const code = cb.data.slice(6);
    const windows: Record<string, { start: string; end: string }> = {
      night: { start: "22:00", end: "08:00" },
      late: { start: "23:00", end: "07:00" },
      midnight: { start: "00:00", end: "07:00" },
    };
    try {
      if (code === "off") {
        updateRuntimeSettings(ctx.lockDir, { quiet: undefined });
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "quietOffToast"));
      } else if (windows[code]) {
        const window = windows[code]!;
        updateRuntimeSettings(ctx.lockDir, { quiet: window });
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          t(lang, "quietApplied", { range: `${window.start}–${window.end}` })
        );
      } else {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      await sendQuietSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`quiet hours failed: ${String(error)}`);
    }
    return;
  }

  // Context auto-compaction: "ctx:<percent>".
  if (cb.data?.startsWith("ctx:")) {
    const lang = ctx.config.language;
    const percent = Number(cb.data.slice(4));
    if (!Number.isFinite(percent) || percent < 0 || percent > 95) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.config.context.autoCompactPercent = Math.round(percent);
    updateRuntimeSettings(ctx.lockDir, { context: { autoCompactPercent: Math.round(percent) } });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        percent > 0
          ? t(lang, "contextApplied", { percent: String(Math.round(percent)) })
          : t(lang, "contextOff")
      );
      await sendContextSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`context setting failed: ${String(error)}`);
    }
    return;
  }

  // Budget value: "bg:s:<usd>" per session, "bg:d:<usd>" per day.
  if (cb.data?.startsWith("bg:")) {
    const lang = ctx.config.language;
    const parts = cb.data.split(":");
    const amount = Number(parts[2]);
    if ((parts[1] !== "s" && parts[1] !== "d") || !Number.isFinite(amount) || amount < 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    if (parts[1] === "s") ctx.config.budget.sessionUsd = amount;
    else ctx.config.budget.dailyUsd = amount;
    updateRuntimeSettings(ctx.lockDir, { budget: { ...ctx.config.budget } });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "settingsSaved"));
      await sendBudgetSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`budget setting failed: ${String(error)}`);
    }
    return;
  }

  // Digest preview: "dig:day" / "dig:yest" / "dig:week" flips it in place.
  if (cb.data === "dig:day" || cb.data === "dig:yest" || cb.data === "dig:week") {
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      const period: "day" | "week" | "yesterday" =
        cb.data === "dig:week" ? "week" : cb.data === "dig:yest" ? "yesterday" : "day";
      await sendDigest(ctx, period, messageId);
    } catch (error) {
      ctx.logError(`digest refresh failed: ${String(error)}`);
    }
    return;
  }

  // Digest enable/time: "dg:off" or "dg:HH:MM".
  if (cb.data?.startsWith("dg:")) {
    const lang = ctx.config.language;
    const value = cb.data.slice(3);
    if (value === "off") {
      ctx.config.digest.enabled = false;
    } else if (/^\d{2}:\d{2}$/.test(value)) {
      ctx.config.digest.enabled = true;
      ctx.config.digest.at = value;
    } else {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    updateRuntimeSettings(ctx.lockDir, { digest: { ...ctx.config.digest } });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        ctx.config.digest.enabled
          ? t(lang, "digestApplied", { time: ctx.config.digest.at })
          : t(lang, "settingsSaved")
      );
      await sendDigestSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`digest setting failed: ${String(error)}`);
    }
    return;
  }

  // Progress messages: "pg:on" / "pg:off".
  if (cb.data === "pg:on" || cb.data === "pg:off") {
    const lang = ctx.config.language;
    const enabled = cb.data === "pg:on";
    ctx.config.progress.enabled = enabled;
    updateRuntimeSettings(ctx.lockDir, { progress: { enabled } });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang, enabled ? "progressEnabledToast" : "progressDisabledToast")
      );
      await sendProgressSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`progress setting failed: ${String(error)}`);
    }
    return;
  }

  // Interface language: "lg:ru" and friends.
  if (cb.data?.startsWith("lg:")) {
    const code = cb.data.slice(3);
    if (code !== "ru" && code !== "en" && code !== "it" && code !== "zh") {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.config.language = code;
    updateRuntimeSettings(ctx.lockDir, { language: code });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(code, "languageApplied", { language: code.toUpperCase() })
      );
      await sendLanguageSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`language setting failed: ${String(error)}`);
    }
    return;
  }

  // Speech: enable/disable, auto-speech and voice choice.
  if (cb.data === "tts:on" || cb.data === "tts:off") {
    const lang = ctx.config.language;
    const enabled = cb.data === "tts:on";
    ctx.config.tts.enabled = enabled;
    if (!enabled) ctx.config.tts.auto = false;
    updateRuntimeSettings(ctx.lockDir, {
      tts: { enabled, auto: ctx.config.tts.auto },
    });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang, enabled ? "ttsEnabledToast" : "ttsDisabledToast")
      );
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts toggle failed: ${String(error)}`);
    }
    return;
  }

  if (cb.data === "tts:auto:on" || cb.data === "tts:auto:off") {
    const lang = ctx.config.language;
    const auto = cb.data === "tts:auto:on";
    ctx.config.tts.auto = auto;
    if (auto) ctx.config.tts.enabled = true;
    updateRuntimeSettings(ctx.lockDir, {
      tts: { auto, enabled: ctx.config.tts.enabled },
    });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang, auto ? "ttsAutoOn" : "ttsAutoOff")
      );
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts auto toggle failed: ${String(error)}`);
    }
    return;
  }

  if (cb.data === "tts:digest:on" || cb.data === "tts:digest:off") {
    const lang = ctx.config.language;
    const digestSpeech = cb.data === "tts:digest:on";
    ctx.config.tts.digest = digestSpeech;
    if (digestSpeech) ctx.config.tts.enabled = true;
    updateRuntimeSettings(ctx.lockDir, {
      tts: { digest: digestSpeech, enabled: ctx.config.tts.enabled },
    });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang, digestSpeech ? "ttsDigestEnabled" : "ttsDigestDisabled")
      );
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts digest toggle failed: ${String(error)}`);
    }
    return;
  }

  if (cb.data?.startsWith("ttv:")) {
    const lang = ctx.config.language;
    const voice = cb.data.slice(4);
    if (!ttsVoiceChoices(lang).some((choice) => choice.id === voice)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.config.tts.voice = voice;
    updateRuntimeSettings(ctx.lockDir, { tts: { voice } });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "ttsVoiceApplied", { voice }));
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts voice failed: ${String(error)}`);
    }
    return;
  }

  // Completion-notice pause: "idl:<ms>".
  if (cb.data?.startsWith("idl:")) {
    const lang = ctx.config.language;
    const ms = Number(cb.data.slice(4));
    if (!Number.isFinite(ms) || ms < 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.config.idleCooldownMs = ms;
    updateRuntimeSettings(ctx.lockDir, { idleCooldownMs: ms });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "settingsSaved"));
      await sendIdleSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`idle setting failed: ${String(error)}`);
    }
    return;
  }


  // Scheduled job detail, one-shot run/snooze and repeat mode.
  if (cb.data === "schlist" || cb.data?.startsWith("schlist:")) {
    const requested = Number(cb.data.includes(":") ? cb.data.split(":")[1] : 0);
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      await sendScheduledList(
        ctx,
        messageId,
        Number.isFinite(requested) && requested > 0 ? requested : 0
      );
    } catch (error) {
      ctx.logError(`scheduled list failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("schrun:")) {
    const lang = ctx.config.language;
    const jobID = cb.data.slice(7);
    if (!jobID || !loadScheduled(ctx.lockDir).some((item) => item.id === jobID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const claimKey = `schrun:${messageId ?? 0}:${jobID}`;
    if (!claimAction(ctx, claimKey)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      let outcome: "ok" | "missing" | "busy";
      try {
        outcome = await runScheduledNow(ctx, jobID);
      } catch (error) {
        ctx.logError(`scheduled run now failed: ${String(error)}`);
        outcome = "ok";
        await ctx.telegram
          .sendMessage(
            t(lang, "commandFailed", {
              error: escapeHtml(truncate(String(error), 200)),
            })
          )
          .catch(() => {});
      }
      if (outcome === "missing" || outcome === "busy") {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      const stillQueued = loadScheduled(ctx.lockDir).some((item) => item.id === jobID);
      if (stillQueued) await sendScheduledJob(ctx, jobID, messageId);
      else await sendScheduledList(ctx, messageId);
    } catch (error) {
      ctx.logError(`scheduled run now failed: ${String(error)}`);
    } finally {
      releaseAction(ctx, claimKey);
    }
    return;
  }
  if (cb.data?.startsWith("schs:")) {
    const lang = ctx.config.language;
    const parts = cb.data.split(":");
    const jobID = parts[1] ?? "";
    const mode = parts[2] ?? "1h";
    const job = loadScheduled(ctx.lockDir).find((item) => item.id === jobID);
    if (!job) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const now = Date.now();
    let at: number;
    let toastKey: "scheduleSnoozed" | "scheduleSnoozed3h" | "scheduleSnoozedTomorrow";
    if (mode === "1h" || mode === "") {
      at = now + 3_600_000;
      toastKey = "scheduleSnoozed";
    } else if (mode === "3h") {
      at = now + 3 * 3_600_000;
      toastKey = "scheduleSnoozed3h";
    } else if (mode === "tom") {
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0);
      if (tomorrow.getTime() <= now) tomorrow.setDate(tomorrow.getDate() + 1);
      at = tomorrow.getTime();
      toastKey = "scheduleSnoozedTomorrow";
    } else {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    replaceScheduled(ctx.lockDir, { ...job, at });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, toastKey));
      await sendScheduledJob(ctx, jobID, messageId);
    } catch (error) {
      ctx.logError(`scheduled snooze failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("sche:")) {
    const lang = ctx.config.language;
    const jobID = cb.data.slice(5);
    if (!jobID || !loadScheduled(ctx.lockDir).some((item) => item.id === jobID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    clearDrafts(ctx);
    ctx.scheduleEdit = { id: jobID, at: Date.now() };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      await ctx.telegram.sendMessage(t(lang, "scheduleEditAsk"));
    } catch (error) {
      ctx.logError(`scheduled edit start failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("schtpl:")) {
    const lang = ctx.config.language;
    const jobID = cb.data.slice(7);
    const job = loadScheduled(ctx.lockDir).find((item) => item.id === jobID);
    if (!job) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    clearDrafts(ctx);
    ctx.templateDraft = {
      task: {
        alias: job.alias,
        project: job.project,
        directory: job.directory,
        text: job.text,
        ...(job.agent !== undefined ? { agent: job.agent } : {}),
        ...(job.model !== undefined ? { model: job.model } : {}),
        at: Date.now(),
      },
      at: Date.now(),
    };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      await ctx.telegram.sendMessage(t(lang, "templateAskName"), {
        buttons: [
          [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
        ],
      });
    } catch (error) {
      ctx.logError(`scheduled save template start failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("schj:")) {
    const lang = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      await sendScheduledJob(ctx, cb.data.slice(5), messageId);
    } catch (error) {
      ctx.logError(`scheduled detail failed: ${String(error)}`);
    }
    return;
  }

  if (cb.data?.startsWith("schr:")) {
    const lang = ctx.config.language;
    const parts = cb.data.split(":");
    const jobID = parts[1] ?? "";
    const code = parts[2] ?? "";
    const job = loadScheduled(ctx.lockDir).find((item) => item.id === jobID);
    if (!job) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    let repeat = job.repeat;
    if (code === "off") repeat = undefined;
    else if (code === "1h") repeat = { kind: "every", minutes: 60 };
    else if (code === "d9") repeat = { kind: "daily", at: "09:00" };
    else {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const now = Date.now();
    const next = repeat ? nextRunAt({ ...job, repeat }, now) : undefined;
    const at = repeat && job.at <= now && next !== undefined ? next : job.at;
    replaceScheduled(ctx.lockDir, { ...job, repeat, at });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(
          lang,
          code === "off"
            ? "scheduleRepeatOffToast"
            : code === "1h"
              ? "scheduleRepeatHourlyToast"
              : "scheduleRepeatDailyToast"
        )
      );
      await sendScheduledJob(ctx, jobID, messageId);
    } catch (error) {
      ctx.logError(`scheduled repeat failed: ${String(error)}`);
    }
    return;
  }

  if (cb.data?.startsWith("schd:")) {
    const lang = ctx.config.language;
    removeScheduled(ctx.lockDir, cb.data.slice(5));
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "scheduledCancelled"));
      await sendScheduledList(ctx, messageId);
    } catch (error) {
      ctx.logError(`scheduled cancel failed: ${String(error)}`);
    }
    return;
  }

  // Task setup: agent, model search, effort and delayed start.
  if (
    cb.data === "tsa" ||
    cb.data === "tsm" ||
    cb.data === "tse" ||
    cb.data === "tsw" ||
    cb.data === "tsb" ||
    cb.data === "tms" ||
    cb.data === "tmq"
  ) {
    if (!ctx.taskDraft) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      if (cb.data === "tsa") {
        ctx.modelSearchDraft = undefined;
        await sendAgentPicker(ctx);
      } else if (cb.data === "tsm") {
        ctx.modelSearchDraft = undefined;
        await sendModelPicker(ctx, 0, "");
      } else if (cb.data === "tse") {
        ctx.modelSearchDraft = undefined;
        await sendTaskEffortPicker(ctx);
      } else if (cb.data === "tms") {
        ctx.modelSearchDraft = { kind: "task", at: Date.now() };
        if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
        await ctx.telegram.sendMessage(t(lang, "modelSearchAsk"), {
          buttons: [[{ text: "↩︎", callback_data: "tsb" }]],
        });
      } else if (cb.data === "tmq") {
        ctx.modelSearchDraft = undefined;
        if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
        await sendModelPicker(ctx, 0, "");
      } else if (cb.data === "tsb") {
        ctx.modelSearchDraft = undefined;
        ctx.taskModelQuery = undefined;
        await sendTaskSetup(ctx);
      } else {
        ctx.taskDraft.askWhen = !ctx.taskDraft.askWhen;
        await sendTaskSetup(ctx, messageId);
      }
    } catch (error) {
      ctx.logError(`task setup failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("ta:")) {
    if (!ctx.taskDraft) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang = ctx.config.language;
    const key = cb.data.slice(3);
    if (key === "def") ctx.taskDraft.agent = undefined;
    else {
      const agent = ctx.taskAgents?.[Number(key)];
      if (!agent?.id) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      ctx.taskDraft.agent = agent.id;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "settingsSaved"));
      if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
      await sendTaskSetup(ctx);
    } catch (error) {
      ctx.logError(`agent picker failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("tm:")) {
    if (!ctx.taskDraft) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang = ctx.config.language;
    const key = cb.data.slice(3);
    let needsEffort = false;
    ctx.modelSearchDraft = undefined;
    ctx.taskModelQuery = undefined;
    if (key === "def") ctx.taskDraft.model = undefined;
    else {
      const model = ctx.taskModels?.[Number(key)];
      if (!model?.modelID || !model.providerID) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      ctx.taskDraft.model = {
        id: model.modelID,
        providerID: model.providerID,
        name: model.name ?? model.modelID,
      };
      needsEffort = modelVariantIds(model).length > 0;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "settingsSaved"));
      if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
      // Models with effort variants open the effort picker before returning to setup.
      if (needsEffort) await sendTaskEffortPicker(ctx);
      else await sendTaskSetup(ctx);
    } catch (error) {
      ctx.logError(`model picker failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("te:")) {
    if (!ctx.taskDraft?.model) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang = ctx.config.language;
    const key = cb.data.slice(3);
    if (key === "def") {
      delete ctx.taskDraft.model.variant;
    } else {
      const variants = modelVariantIds(selectedTaskModel(ctx));
      const index = Number(key);
      const variant =
        Number.isInteger(index) && index >= 0 && index < variants.length
          ? variants[index]
          : undefined;
      if (!variant) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      ctx.taskDraft.model.variant = variant;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "settingsSaved"));
      if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
      await sendTaskSetup(ctx);
    } catch (error) {
      ctx.logError(`effort picker failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("tmp:")) {
    const page = cb.data.slice(4);
    if (page === "noop") {
      await ctx.telegram.answerCallbackQuery(cb.id);
      return;
    }
    if (!ctx.taskDraft) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
      await sendModelPicker(ctx, Number(page));
    } catch (error) {
      ctx.logError(`model page failed: ${String(error)}`);
    }
    return;
  }

  // Delayed start chosen for the text already collected in `scheduleDraft`.
  if (cb.data?.startsWith("sch:")) {
    const lang = ctx.config.language;
    const draft = ctx.scheduleDraft;
    if (!draft) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const now = Date.now();
    let at: number;
    if (cb.data === "sch:1h") at = now + 3_600_000;
    else if (cb.data === "sch:3h") at = now + 3 * 3_600_000;
    else if (cb.data === "sch:tomorrow") {
      const date = new Date(now);
      date.setDate(date.getDate() + 1);
      date.setHours(9, 0, 0, 0);
      at = date.getTime();
    } else if (cb.data === "sch:now") at = now;
    else {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.scheduleDraft = undefined;
    try {
      if (at <= now) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        if (messageId !== undefined) await ctx.telegram.deleteMessage(messageId).catch(() => false);
        await createTask(ctx, {
          alias: draft.alias,
          project: { directory: draft.directory, label: draft.project },
          text: draft.text,
          agent: draft.agent,
          model: draft.model,
        });
        return;
      }
      const job = newScheduledJob({
        at,
        alias: draft.alias,
        project: draft.project,
        directory: draft.directory,
        text: draft.text,
        agent: draft.agent,
        model: draft.model,
      });
      addScheduled(ctx.lockDir, job);
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "settingsSaved"));
      if (messageId !== undefined) {
        await ctx.telegram.editMessageText(
          messageId,
          t(lang, "scheduledAdded", { when: `<b>${escapeHtml(formatWhen(ctx, at))}</b>` })
        );
      }
    } catch (error) {
      ctx.logError(`schedule choice failed: ${String(error)}`);
    }
    return;
  }

  // Completion actions: "do it", continue, retry and diff.
  if (cb.data?.startsWith("doit:") || cb.data?.startsWith("cont:") || cb.data?.startsWith("retry:")) {
    const sessionID = cb.data.slice(
      cb.data.startsWith("doit:") ? 5 : cb.data.startsWith("cont:") ? 5 : 6
    );
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang = ctx.config.language;
    try {
      const text = cb.data.startsWith("doit:")
        ? t(lang, "doItPrompt")
        : cb.data.startsWith("cont:")
          ? t(lang, "continuePrompt")
          : await lastUserText(ctx, sessionID);
      if (!text) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "retryEmpty"));
        return;
      }
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      await promptSession(ctx, sessionID, await titleOf(ctx, sessionID), text);
    } catch (error) {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "replyFailedRetry"));
      ctx.logError(`completion action failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("diff:")) {
    const payload = cb.data.slice(5);
    const cut = payload.lastIndexOf(":");
    const sessionID = cut >= 0 ? payload.slice(0, cut) : payload;
    const page = cut >= 0 ? Number(payload.slice(cut + 1)) : 0;
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendDiff(ctx, sessionID, Number.isFinite(page) ? page : 0);
    } catch (error) {
      ctx.logError(`diff failed: ${String(error)}`);
    }
    return;
  }

  // "📎 Files" on a completion notification: resend artifacts from the turn.
  if (cb.data?.startsWith("files:")) {
    const sessionID = cb.data.slice(6);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      const count = await sendArtifacts(ctx, sessionID);
      const text = await lastAssistantText(ctx, sessionID);
      const linked =
        text && count < MAX_SENT
          ? await sendLinkedArtifacts(ctx, sessionID, text, { limit: MAX_SENT - count })
          : 0;
      if (count + linked === 0) {
        await ctx.telegram.sendMessage(t(ctx.config.language, "artifactsEmpty"));
      }
    } catch (error) {
      ctx.logError(`artifacts failed: ${String(error)}`);
    }
    return;
  }

  // "🔊 Speak": synthesize the last answer and send it as audio.
  if (cb.data?.startsWith("speak:")) {
    const lang = ctx.config.language;
    const sessionID = cb.data.slice(6);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      if (!canSpeak(ctx)) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "ttsDisabled"));
        return;
      }
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "ttsPreparing"));
      const text = await lastAssistantText(ctx, sessionID);
      if (!text) {
        await ctx.telegram.sendMessage(t(lang, "ttsEmpty"));
        return;
      }
      const spoken = await sendSpokenAnswer(ctx, sessionID, text);
      if (!spoken) await ctx.telegram.sendMessage(t(lang, "ttsFailed"));
    } catch (error) {
      ctx.logError(`speak failed: ${String(error)}`);
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "ttsFailed")).catch(() => {});
    }
    return;
  }

  // One-tap follow-up: tests / commit / review for the same session.
  if (cb.data?.startsWith("act:")) {
    const lang = ctx.config.language;
    const payload = cb.data.slice(4);
    const cut = payload.indexOf(":");
    const kind = cut >= 0 ? payload.slice(0, cut) : payload;
    const sessionID = cut >= 0 ? payload.slice(cut + 1) : "";
    if (
      (kind !== "t" && kind !== "c" && kind !== "r") ||
      !/^ses_[A-Za-z0-9]+$/.test(sessionID)
    ) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const text =
      kind === "t"
        ? t(lang, "quickTestsPrompt")
        : kind === "c"
          ? t(lang, "quickCommitPrompt")
          : t(lang, "quickReviewPrompt");
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      await promptSession(ctx, sessionID, await titleOf(ctx, sessionID), text);
    } catch (error) {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "replyFailedRetry"));
      ctx.logError(`quick action failed: ${String(error)}`);
    }
    return;
  }

  // Menu stats period.
  if (cb.data?.startsWith("st:")) {
    const lang = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      await sendStats(ctx, cb.data.slice(3));
    } catch (error) {
      ctx.logError(`stats menu failed: ${String(error)}`);
    }
    return;
  }

  // Menu abort confirmation.
  if (cb.data?.startsWith("abort:")) {
    const lang = ctx.config.language;
    const sessionID = cb.data.slice(6);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      const interrupt = ctx.client.session?.interrupt;
      if (!interrupt) throw new Error("session.interrupt is not available on this host");
      await interrupt({ sessionID });
      const title = ctx.sessionTitles.get(sessionID) ?? sessionID;
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "abortedToast"));
      if (messageId !== undefined) {
        await ctx.telegram.editMessageText(
          messageId,
          t(lang, "aborted", { session: escapeHtml(truncate(title, 80)) })
        );
      }
    } catch (error) {
      ctx.logError(`abort button failed: ${String(error)}`);
      await ctx.telegram
        .sendMessage(
          t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
        )
        .catch(() => {});
    }
    return;
  }

  // Drop any armed selection/draft from its inline cancel button.
  if (cb.data === "cancel") {
    const lang = ctx.config.language;
    ctx.selectedSession = undefined;
    ctx.taskDraft = undefined;
    ctx.worktreeDraft = undefined;
    ctx.templateDraft = undefined;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "cancelledToast"));
      if (messageId !== undefined) {
        await ctx.telegram.editMessageText(
          messageId,
          `<b>${escapeHtml(t(lang, "cancelledToast"))}</b>`
        );
      }
    } catch (error) {
      ctx.logError(`cancel button failed: ${String(error)}`);
    }
    return;
  }

  // Multiselect question buttons: "qm:<index>" toggles an option, "qdone"
  // submits the selection.
  if (cb.data && (cb.data === "qdone" || cb.data.startsWith("qm:"))) {
    const formEntry = messageId !== undefined ? ctx.pendingForms.get(messageId) : undefined;
    if (!formEntry || formEntry.fieldType !== "multiselect" || !formEntry.selected) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang = ctx.config.language;
    if (cb.data === "qdone") {
      if (formEntry.selected.size < Math.max(1, formEntry.minItems ?? 1)) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "questionNeedOne"));
        return;
      }
      const choices = formEntry.options.filter((choice) => formEntry.selected!.has(choice.value));
      await answerForm(ctx, messageId, formEntry, choices, cb.id);
      return;
    }
    const choice = formEntry.options[Number(cb.data.slice(3))];
    if (choice === undefined) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    if (formEntry.selected.has(choice.value)) {
      formEntry.selected.delete(choice.value);
    } else {
      if (formEntry.maxItems !== undefined && formEntry.selected.size >= formEntry.maxItems) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "questionTooMany"));
        return;
      }
      formEntry.selected.add(choice.value);
    }
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang, "questionSelected", { count: String(formEntry.selected.size) })
      );
      if (messageId !== undefined) {
        await ctx.telegram.editMessageText(
          messageId,
          formEntry.text ?? t(lang, "question"),
          {
            buttons: questionButtons(lang, formEntry.options, formEntry.skip === true, {
              multi: true,
              selected: formEntry.selected,
            }),
          }
        );
      }
    } catch (error) {
      ctx.logError(`multiselect toggle failed: ${String(error)}`);
    }
    return;
  }

  // Question buttons: "q:<index>" answers the form's single field, "qskip"
  // rejects the question. Same ownership/chat gates as permission taps.
  if (cb.data && (cb.data === "qskip" || cb.data.startsWith("q:"))) {
    const formEntry = messageId !== undefined ? ctx.pendingForms.get(messageId) : undefined;
    if (!formEntry) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    if (cb.data === "qskip") {
      await answerForm(ctx, messageId, formEntry, null, cb.id);
      return;
    }
    const choice = formEntry.options[Number(cb.data.slice(2))];
    if (choice === undefined) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    await answerForm(ctx, messageId, formEntry, choice, cb.id);
    return;
  }

  // Saved task templates: list, save-from-confirmation, card, run, queue, delete.
  if (cb.data === "tpl:l") {
    ctx.templateDraft = undefined;
    ctx.templateRename = undefined;
    ctx.templateEdit = undefined;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendTemplates(ctx, messageId);
    } catch (error) {
      ctx.logError(`templates list failed: ${String(error)}`);
    }
    return;
  }

  if (cb.data === "tpl:s") {
    const lang = ctx.config.language;
    const snapshot =
      messageId !== undefined ? ctx.taskSnapshots?.get(messageId) : undefined;
    // Never fall back to `lastTask`: if this confirmation predates a reload or
    // fell out of the bounded snapshot cache, saving would capture a newer task.
    if (!snapshot) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    clearDrafts(ctx);
    ctx.templateDraft = { task: snapshot, at: Date.now() };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
      await ctx.telegram.sendMessage(t(lang, "templateAskName"), {
        buttons: [
          [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
        ],
      });
    } catch (error) {
      ctx.logError(`template save start failed: ${String(error)}`);
    }
    return;
  }

  if (
    cb.data?.startsWith("tpl:v:") ||
    cb.data?.startsWith("tpl:r:") ||
    cb.data?.startsWith("tpl:w:") ||
    cb.data?.startsWith("tpl:d:") ||
    cb.data?.startsWith("tpl:n:") ||
    cb.data?.startsWith("tpl:e:") ||
    cb.data?.startsWith("tpl:t:")
  ) {
    const lang = ctx.config.language;
    const action = cb.data[4];
    const id = cb.data.slice(6);
    ctx.templateDraft = undefined;
    ctx.templateRename = undefined;
    ctx.templateEdit = undefined;
    const templates = loadTemplateList(ctx);
    const tpl = templates.find((item) => item.id === id);
    if (!tpl) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    if (action === "e") {
      clearDrafts(ctx);
      ctx.templateEdit = { id, at: Date.now() };
      try {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang, "templateAskEdit", {
            name: `<b>${escapeHtml(truncate(tpl.name, 60))}</b>`,
          }),
          {
            buttons: [
              [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
            ],
          }
        );
      } catch (error) {
        ctx.logError(`template edit start failed: ${String(error)}`);
      }
      return;
    }
    if (action === "n") {
      clearDrafts(ctx);
      ctx.templateRename = { id, at: Date.now() };
      try {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang, "templateAskRename", {
            name: `<b>${escapeHtml(truncate(tpl.name, 60))}</b>`,
          }),
          {
            buttons: [
              [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)],
            ],
          }
        );
      } catch (error) {
        ctx.logError(`template rename start failed: ${String(error)}`);
      }
      return;
    }
    if (action === "v") {
      try {
        await ctx.telegram.answerCallbackQuery(cb.id);
        if (!(await sendTemplateCard(ctx, id, messageId))) {
          await staleCallbackAck(ctx, cb.id, messageId);
        }
      } catch (error) {
        ctx.logError(`template card failed: ${String(error)}`);
      }
      return;
    }
    if (action === "r" || action === "w" || action === "t") {
      // One-shot actions claim the tapped message so duplicate updates from the
      // same Telegram batch cannot create two sessions or two scheduled jobs.
      const claimKey = `${messageId ?? 0}:${action}:${id}`;
      if (!claimAction(ctx, claimKey)) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      try {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "menuProcessing"));
        if (action === "w" || action === "t") {
          const now = Date.now();
          let at: number;
          if (action === "t") {
            const tomorrow = new Date(now);
            tomorrow.setDate(tomorrow.getDate() + 1);
            tomorrow.setHours(9, 0, 0, 0);
            if (tomorrow.getTime() <= now) tomorrow.setDate(tomorrow.getDate() + 1);
            at = tomorrow.getTime();
          } else {
            at = now + 3_600_000;
          }
          addScheduled(
            ctx.lockDir,
            newScheduledJob({
              at,
              alias: tpl.alias,
              project: tpl.project,
              directory: tpl.directory,
              text: tpl.text,
              agent: tpl.agent,
              model: tpl.model,
            })
          );
          const confirmation = t(lang, "scheduledAdded", {
            when: `<b>${escapeHtml(formatWhen(ctx, at))}</b>`,
          });
          // Replace the card so the queue button cannot be tapped again.
          const edited =
            messageId !== undefined
              ? await ctx.telegram
                  .editMessageText(messageId, confirmation)
                  .then(() => true)
                  .catch(() => false)
              : false;
          if (!edited) await ctx.telegram.sendMessage(confirmation).catch(() => {});
          return;
        }
        if (messageId !== undefined) {
          await ctx.telegram.deleteMessage(messageId).catch(() => false);
        }
        await createTask(ctx, {
          alias: tpl.alias,
          project: { directory: tpl.directory, label: tpl.project },
          text: tpl.text,
          agent: tpl.agent,
          model: tpl.model,
        });
      } catch (error) {
        ctx.logError(`template run failed: ${String(error)}`);
        await ctx.telegram
          .sendMessage(
            t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
          )
          .catch(() => {});
      }
      return;
    }
    if (action === "d") {
      const next = templates.filter((item) => item.id !== id);
      updateRuntimeSettings(ctx.lockDir, { templates: next });
      try {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang, "templateDeleted"));
        await sendTemplates(ctx, messageId);
      } catch (error) {
        ctx.logError(`template delete failed: ${String(error)}`);
      }
      return;
    }
    await staleCallbackAck(ctx, cb.id, messageId);
    return;
  }

  if (!entry || !cb.data) {
    // Buttons from a previous instance / already settled.
    await staleCallbackAck(ctx, cb.id, messageId);
    return;
  }

  const decision = DECISIONS[cb.data];
  if (!decision) {
    await reportOutcome(ctx, undefined, cb.id, t(ctx.config.language, "expiredOrStale"));
    return;
  }

  const lang = ctx.config.language;
  try {
    await replyPermission(ctx, entry.sessionID, entry.requestID, decision);
    ctx.pending.delete(messageId);
    const text =
      decision === "reject"
        ? t(lang, "doneRejected")
        : t(lang, "doneAllowed", { decision: decisionLabel(lang, decision) });
    await reportOutcome(ctx, messageId, cb.id, text);
  } catch (error) {
    logReplyError(ctx, "permission reply", error);
    if (isSettledError(error)) {
      ctx.pending.delete(messageId);
      await reportOutcome(ctx, messageId, cb.id, t(lang, "answeredInTerminal"));
    } else {
      // Keep the pending entry and the message with its buttons: the user can
      // tap again after a transient network/server failure. Editing the body
      // here would remove the inline keyboard and the only interactive path.
      await reportOutcome(ctx, undefined, cb.id, t(lang, "replyFailedRetry"));
    }
  }
}

/** Acknowledge a callback whose target message/button is outdated or settled elsewhere. */
async function staleCallbackAck(
  ctx: AppContext,
  callbackId: string,
  messageId?: number
): Promise<void> {
  await reportOutcome(
    ctx,
    messageId,
    callbackId,
    t(ctx.config.language, "expiredOrStale"),
    "italic"
  );
}

/**
 * Show a tap outcome in both places: a toast on the button and the message
 * body (which also drops the now-useless keyboard). Feedback is best-effort:
 * a failed edit/ack never turns a successful reply into an error path.
 */
async function reportOutcome(
  ctx: AppContext,
  messageId: number | undefined,
  callbackId: string,
  text: string,
  style: "bold" | "italic" = "bold"
): Promise<void> {
  const escaped = escapeHtml(text);
  const html = style === "italic" ? `<i>${escaped}</i>` : `<b>${escaped}</b>`;
  const results = await Promise.allSettled([
    ctx.telegram.answerCallbackQuery(callbackId, text),
    ...(messageId === undefined ? [] : [ctx.telegram.editMessageText(messageId, html)]),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      ctx.logError(`tap feedback failed: ${String(result.reason)}`);
    }
  }
}

/**
 * Settle a pending question from an explicit tap: reply through the active
 * form/question surface ({@link replyQuestion}), close the message, and fall
 * back to the "answered elsewhere" wording when the request was settled in the
 * meantime. Tap-only: the initial message is never a source of answers.
 */
async function answerForm(
  ctx: AppContext,
  messageId: number,
  formEntry: PendingForm,
  choice: FormChoice | FormChoice[] | null,
  callbackId: string
): Promise<void> {
  const lang = ctx.config.language;
  try {
    await replyQuestion(
      ctx,
      formEntry.formID,
      formEntry.sessionID,
      formEntry.fieldKey,
      formEntry.fieldType,
      choice
    );
    ctx.pendingForms.delete(messageId);
    // Tell the session owner's `form.*` handler that the chat already wrote
    // the outcome, so it does not relabel it as "answered in OpenCode".
    rememberTelegramAnswer(ctx, formEntry.formID);
    const text = choice === null ? t(lang, "doneSkipped") : t(lang, "doneAnswered");
    await reportOutcome(ctx, messageId, callbackId, text);
  } catch (error) {
    logReplyError(ctx, "question reply", error);
    if (isInvalidAnswerError(error)) {
      // The form is still pending, but the host rejected this answer shape.
      // Retrying the same tap can never succeed, so drop the buttons and
      // point at the terminal instead of looping "tap again". Checked before
      // the settled classifier: "Unknown form field" also contains "unknown form".
      ctx.pendingForms.delete(messageId);
      await reportOutcome(ctx, messageId, callbackId, t(lang, "answerNotTappable"));
    } else if (isSettledError(error)) {
      ctx.pendingForms.delete(messageId);
      await reportOutcome(ctx, messageId, callbackId, t(lang, "answeredInTerminal"));
    } else {
      // Keep the pending entry and the message with its buttons so the tap can
      // be retried; an edit would strip the inline keyboard.
      await reportOutcome(ctx, undefined, callbackId, t(lang, "replyFailedRetry"));
    }
  }
}

/** Route one Telegram update (commands and callbacks). Exported for tests. */
export async function dispatch(ctx: AppContext, update: TelegramUpdate): Promise<void> {
  if (update.callback_query) {
    await handleCallback(ctx, update);
    return;
  }
  if (update.message) {
    await handleMessage(ctx, update);
    return;
  }
}

/** Build digest text for a window compared with the preceding span. */
async function buildDigestText(
  ctx: AppContext,
  since: number,
  span: number,
  header: string,
  until?: number
): Promise<string> {
  const snapshot = await collectStats(ctx, since, until ?? Number.POSITIVE_INFINITY);
  const previous = await collectStats(ctx, since - span, since);
  return truncateHtml(
    formatDigest(snapshot, previous, ctx.config.language, header),
    ctx.config.maxMessageChars
  );
}

/** Manual digest: today, yesterday or the last 7 days, with an inline switch. */
async function sendDigest(
  ctx: AppContext,
  period: "day" | "week" | "yesterday",
  messageId?: number
): Promise<void> {
  const lang = ctx.config.language;
  const now = Date.now();
  const midnight = localMidnight(now);
  let since: number;
  let until: number | undefined;
  let span: number;
  let header: string;
  if (period === "yesterday") {
    since = localMidnight(midnight - 1);
    until = midnight;
    span = Math.max(1, until - since);
    header = t(lang, "digestYesterdayHeader");
  } else if (period === "week") {
    span = 7 * 86_400_000;
    since = now - span;
    header = t(lang, "digestWeeklyHeader");
  } else {
    span = Math.max(1, now - midnight);
    since = midnight;
    header = t(lang, "digestHeader");
  }
  const text = await buildDigestText(ctx, since, span, header, until);
  const buttons: InlineButton[][] = [
    [
      {
        text: `${period === "day" ? "✅ " : ""}${t(lang, "digestDayButton")}`,
        callback_data: "dig:day",
      },
      {
        text: `${period === "yesterday" ? "✅ " : ""}${t(lang, "digestYesterdayButton")}`,
        callback_data: "dig:yest",
      },
      {
        text: `${period === "week" ? "✅ " : ""}${t(lang, "digestWeekButton")}`,
        callback_data: "dig:week",
      },
    ],
    [menuButton(lang)],
  ];
  if (messageId !== undefined) {
    await ctx.telegram.editMessageText(messageId, text, { buttons });
  } else {
    await ctx.telegram.sendMessage(text, { buttons });
  }
}

/**
 * Once-a-day cost/token digest, plus an optional weekly summary on Mondays.
 * Only the poller owner posts it, and per-day claim files namespaced by the bot
 * token make each fire at most once across every activation on the host. If
 * sending fails the claim is removed so a later tick can retry.
 */
function startDigestTimer(ctx: AppContext, lockDir: string): () => void {
  const digest = ctx.config.digest;
  if (!digest.enabled) return () => {};

  const [hour, minute] = digest.at.split(":").map((part) => Number(part));
  let stopped = false;

  const claim = (file: string): boolean => {
    try {
      fs.mkdirSync(lockDir, { recursive: true });
      fs.writeFileSync(path.join(lockDir, file), String(Date.now()), { flag: "wx" });
      return true;
    } catch {
      return false;
    }
  };

  const send = async (since: number, span: number, header: string): Promise<void> => {
    const text = await buildDigestText(ctx, since, span, header);
    await ctx.telegram.sendMessage(text);
    if (ctx.config.tts.digest && canSpeak(ctx)) {
      const plain = htmlToPlain(text).trim();
      if (plain !== "") {
        // Speech is a bonus: a failure must not affect the digest itself.
        await sendSpokenText(ctx, plain, { silent: true }).catch((error: unknown) =>
          ctx.logError(`digest speech failed: ${String(error)}`)
        );
      }
    }
  };

  const tick = async (): Promise<void> => {
    if (stopped || !ctx.interactive || ctx.silenced) return;
    // Quiet hours postpone the digest (the claim stays free, so it lands later).
    if (quietActive(lockDir)) return;
    const now = new Date();
    if (now.getHours() < hour || (now.getHours() === hour && now.getMinutes() < minute)) return;

    // Local calendar day, so a late start still gets exactly one digest.
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const lang = ctx.config.language;
    const dailyClaim = `digest-${day}.lock`;
    if (claim(dailyClaim)) {
      try {
        const since = localMidnight();
        await send(since, Date.now() - since, t(lang, "digestHeader"));
      } catch (error) {
        ctx.logError(`daily digest failed: ${String(error)}`);
        try {
          fs.unlinkSync(path.join(lockDir, dailyClaim));
        } catch {
          // best effort; the next daily tick would send anyway
        }
      }
    }

    // Weekly summary: Mondays only, same wall-clock time as the daily one.
    if (!digest.weekly || now.getDay() !== 1) return;
    const weeklyClaim = `digest-week-${day}.lock`;
    if (!claim(weeklyClaim)) return;
    try {
      const since = Date.now() - 7 * 86_400_000;
      await send(since, 7 * 86_400_000, t(lang, "digestWeeklyHeader"));
    } catch (error) {
      ctx.logError(`weekly digest failed: ${String(error)}`);
      try {
        fs.unlinkSync(path.join(lockDir, weeklyClaim));
      } catch {
        // best effort
      }
    }
  };

  const timer = setInterval(() => void tick(), 60_000);
  (timer as unknown as { unref?: () => void }).unref?.();
  void tick();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

/** Resolve with undefined when `work` takes longer than `ms` (never rejects). */
function withSoftTimeout<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), ms);
      (timer as unknown as { unref?: () => void }).unref?.();
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Register the owner-scoped Telegram command menu. Cosmetic, so every request
 * is bounded: a hung API call must never stall the polling loop.
 */
async function sendCommandMenu(ctx: AppContext): Promise<void> {
  const lang = ctx.config.language;
  const commands = [
    { command: "start", description: t(lang, "commandStart") },
    { command: "task", description: t(lang, "commandTask") },
    { command: "sessions", description: t(lang, "commandSessions") },
    { command: "reply", description: t(lang, "commandReply") },
    { command: "last", description: t(lang, "commandLast") },
    { command: "abort", description: t(lang, "commandAbort") },
    { command: "running", description: t(lang, "commandRunning") },
    { command: "stats", description: t(lang, "commandStats") },
    { command: "find", description: t(lang, "commandFind") },
    { command: "again", description: t(lang, "commandAgain") },
    { command: "templates", description: t(lang, "commandTemplates") },
    { command: "cost", description: t(lang, "commandCost") },
    { command: "digest", description: t(lang, "commandDigest") },
    { command: "scheduled", description: t(lang, "commandScheduled") },
    { command: "attach", description: t(lang, "commandAttach") },
    { command: "commands", description: t(lang, "commandCommands") },
    { command: "skills", description: t(lang, "commandSkills") },
    { command: "github", description: t(lang, "commandGithub") },
    { command: "worktrees", description: t(lang, "commandWorktrees") },
    { command: "live", description: t(lang, "commandLive") },
    { command: "diag", description: t(lang, "commandDiag") },
    { command: "settings", description: t(lang, "commandSettings") },
    { command: "status", description: t(lang, "commandStatus") },
    { command: "setup", description: t(lang, "commandSetup") },
    { command: "menu", description: t(lang, "commandMenu") },
    { command: "stop", description: t(lang, "commandStop") },
    { command: "help", description: t(lang, "commandHelp") },
  ];
  // Closed bot: keep the menu scoped to the owner's chat and clear the global
  // default so other users see no commands at all.
  await withSoftTimeout(ctx.telegram.setMyCommands([]), 15_000);
  const ownerChatId = Number(ctx.config.telegram.chatId);
  await withSoftTimeout(
    ctx.telegram.setMyCommands(
      commands,
      Number.isFinite(ownerChatId) ? { type: "chat", chat_id: ownerChatId } : undefined
    ),
    15_000
  );
}

/**
 * Start the polling loop. Returns a dispose that stops the loop at the next
 * cycle boundary; the lock is released only after the in-flight update has
 * been dispatched and persisted. If a host SDK call never settles, the lock
 * is kept (and heartbeated) rather than risking a split-brain standby; the
 * process then needs a restart.
 */
export function startPoller(ctx: AppContext, options: PollerOptions = {}): () => void {
  // An explicit lockDir is used as-is (tests, power users); the default is
  // namespaced per bot token so two bots on one host can never share a lock
  // or cross-pollute each other's update offset.
  const namespace = tokenNamespace(ctx.config.telegram.botToken);
  const lockDir = options.lockDir ?? path.join(defaultLockDir(), namespace);
  const longPoll = options.longPollSeconds ?? 20;
  const acquireDelay = options.acquireDelayMs ?? POLL_ACQUIRE_DELAY_MS;
  const standstill = options.standstillMs ?? STANDSTILL_MS;
  const failureDelay = options.failureDelayMs ?? FAILURE_DELAY_MS;
  const pollInterval = options.pollIntervalMs ?? 250;
  const lock = openPollerLock(lockDir, { log: ctx.log });
  const stopDigest = startDigestTimer(ctx, lockDir);

  let running = true;
  let owned = false;
  let commandsAttempted = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const controller = new AbortController();

  const initial = readState(lockDir);
  let offset = initial.offset;
  /**
   * Persist offset + silence in one atomic write. Called after every handled
   * update (and every dedupe hit) so a dispose mid-batch, a crash or a lost
   * write can never make Telegram redeliver an update forever.
   */
  const commit = (next: number): void => {
    offset = next;
    writeState(lockDir, { offset, silenced: ctx.silenced });
  };
  if (initial.silenced) {
    ctx.silenced = true;
    ctx.log("resuming silenced state persisted by /stop");
  }
  warnOpenGroupChat(ctx);

  function setInteractive(value: boolean): void {
    if (owned === value) return;
    owned = value;
    if (!value) commandsAttempted = false; // retry the menu after regaining ownership
    ctx.interactive = value;
    try {
      options.onInteractiveChange?.(value);
    } catch (error) {
      ctx.logError(`interactive callback failed: ${String(error)}`);
    }
  }

  /**
   * Long poll with a hard local deadline.
   *
   * The HTTP client already times out, but a socket that dies across a VPN
   * reconnect or a laptop suspend can leave `fetch` pending forever and then
   * the bot is deaf while still heartbeating the lock. Race the request
   * against a watchdog and retry with a fresh connection.
   */
  async function fetchUpdates(): Promise<TelegramUpdate[]> {
    const cycle = new AbortController();
    const relayAbort = (): void => cycle.abort();
    controller.signal.addEventListener("abort", relayAbort, { once: true });
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        ctx.telegram.getUpdates(offset, longPoll, cycle.signal),
        new Promise<never>((_, reject) => {
          watchdog = setTimeout(() => {
            cycle.abort();
            reject(new Error(`getUpdates hung for more than ${longPoll + 15}s`));
          }, (longPoll + 15) * 1000);
          (watchdog as unknown as { unref?: () => void }).unref?.();
        }),
      ]);
    } finally {
      if (watchdog) clearTimeout(watchdog);
      controller.signal.removeEventListener("abort", relayAbort);
    }
  }

  const loopDone = (async () => {
    while (running) {
      if (!lock.tryAcquire()) {
        setInteractive(false);
        // A live owner persists /stop; standby instances mirror it so silence
        // reaches every project of this bot token, not just the poller.
        const shared = readState(lockDir);
        if (shared.silenced !== ctx.silenced) ctx.silenced = shared.silenced;
        await sleep(acquireDelay);
        continue;
      }
      // Another instance may have polled while we waited: never replay its
      // updates, and honor the silence it persisted. Read-only: a standby that
      // writes here could clobber a live owner's state.
      if (!owned) {
        const shared = readState(lockDir);
        offset = Math.max(offset, shared.offset);
        ctx.silenced = shared.silenced;
      }
      setInteractive(true);
      if (!heartbeat) {
        heartbeat = setInterval(lock.heartbeat, 10_000);
        // v1 hosts have no plugin dispose chain: never keep a server process
        // alive just because of a poller heartbeat.
        (heartbeat as unknown as { unref?: () => void }).unref?.();
      }
      if (!commandsAttempted) {
        // The menu is cosmetic: attempt it once per ownership acquisition
        // instead of retrying every poll cycle (which would hammer the API on
        // failure). A lost/regained lock resets the flag, so a boot-time
        // network failure still recovers.
        commandsAttempted = true;
        // Never await this: a hung `setMyCommands` request would otherwise
        // block `getUpdates` forever and leave the bot deaf while still
        // heartbeating the poller lock.
        void sendCommandMenu(ctx).catch((error) => {
          ctx.logError(`setMyCommands failed: ${String(error)}`);
        });
      }
      try {
        const updates = await fetchUpdates();
        // Proof of a live poll cycle for /diag and the watchdog: a poller can
        // hold the lock yet be stuck before `getUpdates` (hung API call).
        try {
          fs.writeFileSync(
            path.join(lockDir, "poll-mark.json"),
            JSON.stringify({ at: Date.now(), count: updates.length })
          );
        } catch {
          // diagnostics are best effort
        }
        for (const update of updates) {
          if (!running) break;
          const seenKey = `${namespace}:${update.update_id}`;
          if (seenUpdates.has(seenKey)) {
            // Already dispatched in this process lifetime (the state write may
            // have been lost to a crash): confirm it, or Telegram returns it
            // on every poll and the offset never moves again.
            commit(update.update_id + 1);
            continue;
          }
          if (seenUpdates.size >= SEEN_MAX) {
            const oldest = seenUpdates.values().next().value;
            if (oldest !== undefined) seenUpdates.delete(oldest);
          }
          await dispatch(ctx, update);
          // Persist per update, without a `running` guard: the update was
          // handled, so a dispose during the batch must not replay it (or
          // discard the /stop it just recorded).
          commit(update.update_id + 1);
          seenUpdates.add(seenKey);
        }
      } catch (error) {
        if (!running) break; // aborted by dispose
        if (error instanceof TelegramError && error.code === 409) {
          // Another process on the host is polling; stand by until it stops.
          lock.release();
          setInteractive(false);
          await sleep(standstill);
          continue;
        }
        // Non-409 error: do not advance offset, retry with same offset next cycle
        ctx.logError(`getUpdates failed: ${String(error)}`);
        await sleep(failureDelay);
      }
      // Short pause between long-poll cycles: keeps the loop off the CPU when
      // updates come back empty and (in tests or offline mode) prevents a
      // microtask-only spin from starving timers.
      if (running) await sleep(pollInterval);
    }
  })().catch((error) => {
    ctx.logError(`poller crashed: ${String(error)}`);
  });

  return () => {
    running = false;
    controller.abort();
    stopDigest();
    setInteractive(false);
    // Keep the heartbeat and lock until the loop drains: releasing first lets
    // a standby acquire the lock, read stale state and overwrite the /stop
    // silence or offset that the in-flight dispatch is about to commit.
    // A bounded fallback still hands the lock over: if a dispatch never
    // settles (host reloads mid-request), a fresh activation must eventually
    // be able to poll instead of waiting on a zombie lock forever.
    const forceRelease = setTimeout(() => {
      if (heartbeat) clearInterval(heartbeat);
      lock.release();
    }, 90_000);
    (forceRelease as unknown as { unref?: () => void }).unref?.();
    void loopDone.finally(() => {
      clearTimeout(forceRelease);
      if (heartbeat) clearInterval(heartbeat);
      lock.release();
    });
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
