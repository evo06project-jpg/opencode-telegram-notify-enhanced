/**
 * opencode-telegram-notify — configuration loading and validation.
 *
 * Token values support `${VAR}` expansion from the process environment so
 * secrets never have to live inside opencode.jsonc.
 */

import path from "node:path";

export const LANGUAGES = ["en", "it", "zh", "ru"] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = "en";

/** Non-standard but common shorthand; `cn` is a country code, not a language. */
const LANGUAGE_ALIASES = new Map<string, Language>([["cn", "zh"]]);

function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

/**
 * Resolve a BCP-47-style language tag (`zh-CN`, `zh-Hans`, `it_IT`, `en-US`).
 * Matching is case-insensitive and falls back to the primary subtag. Unknown
 * tags use English so a config typo never disables notifications.
 */
export function parseLanguage(value: unknown): Language {
  if (typeof value !== "string") return DEFAULT_LANGUAGE;

  const tag = value.trim().toLowerCase().replace(/_/g, "-");
  if (tag === "") return DEFAULT_LANGUAGE;
  if (isLanguage(tag)) return tag;

  // Full-tag aliases first so future region aliases (e.g. zh-tw -> zh-hant)
  // can be added without changing the base-language path below.
  const exactAlias = LANGUAGE_ALIASES.get(tag);
  if (exactAlias) return exactAlias;

  const primary = tag.split("-")[0];
  if (isLanguage(primary)) return primary;
  return LANGUAGE_ALIASES.get(primary) ?? DEFAULT_LANGUAGE;
}

export interface EventsConfig {
  permission: boolean;
  question: boolean;
  idle: boolean;
  error: boolean;
  usage: boolean;
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  allowedUserIds: string[];
}

/**
 * Sessions that never produce notifications.
 *
 * Background and automation runs (`opencode run --agent reviewer --title …`)
 * show up on the same event stream as interactive work, so the only way to keep
 * them out of the chat is to match the session: by title (case-insensitive
 * substring, because hosts append suffixes) or by agent name (case-insensitive
 * exact match, the stable identifier behind `opencode run --agent`).
 */
export interface IgnoreConfig {
  titles: string[];
  agents: string[];
}

export interface DigestConfig {
  enabled: boolean;
  /** Local time "HH:MM" for the daily digest. */
  at: string;
  /** Also send a weekly summary on Mondays at the same time. */
  weekly: boolean;
}

export interface BudgetConfig {
  /** Warn when one session costs more than this (USD); 0 disables. */
  sessionUsd: number;
  /** Warn when today's total crosses this (USD); 0 disables. */
  dailyUsd: number;
}

export interface ProgressConfig {
  /** Post a live "working" message while a task runs. */
  enabled: boolean;
  /** Only after the task has been busy for this long (ms). */
  afterMs: number;
  /** Refresh interval for the progress message (ms). */
  everyMs: number;
}

/** Context-window guard rails. */
export interface ContextConfig {
  /** Compact automatically before a prompt when the estimate crosses this percent (0 = off). */
  autoCompactPercent: number;
}

/**
 * Speech-to-text for voice messages. The local backend needs `uvx` (from uv)
 * and downloads a whisper model once; an OpenAI-compatible endpoint or a custom
 * command can be used instead. When every backend fails the audio is forwarded
 * to the agent as before.
 */
export interface TranscriptionConfig {
  /** Try to transcribe voice/audio before attaching it. */
  enabled: boolean;
  /** OpenAI-compatible `/audio/transcriptions` URL (optional). */
  endpoint?: string;
  /** Bearer token for {@link endpoint}. */
  apiKey?: string;
  /** Model name for {@link endpoint} (default `whisper-1`). */
  endpointModel: string;
  /** Custom command; `{file}` is replaced by the downloaded audio path. */
  command?: string;
  /** Local faster-whisper model name (`tiny`, `base`, `small`, `medium`, ...). */
  model: string;
  /** Spoken language (`auto` lets whisper detect it). */
  language: string;
  /** Local compute device (`cpu`; `cuda` needs cuBLAS). */
  device: string;
  /** CTranslate2 compute type (`int8` is the CPU default). */
  computeType: string;
  /** Explicit path to `uvx` when it is not on PATH. */
  uvxPath?: string;
  /** Optional `UV_CACHE_DIR` for the spawned `uvx`. */
  cacheDir?: string;
  /** Optional `HF_HOME` for downloaded whisper models. */
  hfHome?: string;
  /** Hard limit for one transcription run (ms). */
  timeoutMs: number;
}

/**
 * Text-to-speech for assistant answers. The default backend is `edge-tts`
 * through `uvx` (MP3, no ffmpeg needed); a custom command may replace it.
 * A custom command receives `{input}` (UTF-8 text file) and `{output}` (path
 * where the audio file must be written).
 */
export interface TtsConfig {
  /** Show the "🔊 Speak" button and allow auto-speech. */
  enabled: boolean;
  /** Speak every completion automatically (otherwise only on tap). */
  auto: boolean;
  /** Also speak the daily/weekly digest. */
  digest: boolean;
  /** Voice id, e.g. `ru-RU-DmitryNeural`; empty picks a language default. */
  voice: string;
  /** Custom command with `{input}` and `{output}` placeholders. */
  command?: string;
  /** Maximum characters sent to the synthesizer (long answers are cut). */
  maxChars: number;
  /** Explicit path to `uvx` when it is not on PATH. */
  uvxPath?: string;
  /** Optional `UV_CACHE_DIR` for the spawned `uvx`. */
  cacheDir?: string;
  /** Hard limit for one synthesis run (ms). */
  timeoutMs: number;
}


/**
 * GitHub issues/PR intake for the current project. The repository comes from
 * the `origin` remote unless {@link repo} overrides it; a token unlocks private
 * repositories and a higher API rate limit.
 */
export interface GithubConfig {
  /** `owner/repo` override when the directory is not a GitHub clone. */
  repo?: string;
  /** Personal access token (`GITHUB_TOKEN` is used when omitted). */
  token?: string;
}

/** How a prompt to an already-running session is admitted. */
export type DeliveryMode = "steer" | "queue";

export interface AppConfig {
  telegram: TelegramConfig;
  language: Language;
  events: EventsConfig;
  /** Sessions whose notifications are dropped (background/automation runs). */
  ignore: IgnoreConfig;
  /** alias -> absolute project directory, for /task, /last, /abort and /stats. */
  projects: Record<string, string>;
  /** Optional daily cost/token digest. */
  digest: DigestConfig;
  /** Cost warnings (0 disables either threshold). */
  budget: BudgetConfig;
  /** Live progress message for long-running tasks. */
  progress: ProgressConfig;
  /** Context-window auto-compaction. */
  context: ContextConfig;
  /** GitHub issues/PR intake. */
  github: GithubConfig;
  /** Speech-to-text for voice/audio attachments. */
  transcription: TranscriptionConfig;
  /** Text-to-speech for assistant answers. */
  tts: TtsConfig;
  /** Send files/images the agent produced along with the completion notice. */
  artifacts: boolean;
  /** Ignore group chats entirely; only private chats are served. */
  privateOnly: boolean;
  /** Allow inline tap buttons (permissions). Notification-only when false. */
  interactions: boolean;
  /** Debounce window before an idle/completion notification fires (ms). */
  idleDebounceMs: number;
  /** Minimum gap between completion notifications for the same session (ms); 0 disables. */
  idleCooldownMs: number;
  /** Delivery mode for prompts sent to a running session (default steer). */
  delivery: DeliveryMode;
  /** Maximum characters of a formatted message body. */
  maxMessageChars: number;
  /** Hide command/tool args from notification bodies (privacy). */
  hideCommands: boolean;
  /** Optional append-only debug log file path. */
  logFile?: string;
  /** Optional override for the poller lock/state directory. */
  lockDir?: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/** Resolve `${VAR}` references inside a string against the environment. */
export function expandEnv(
  value: string,
  env: Record<string, string | undefined> = process.env
): string {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_m, name: string) => env[name] ?? "");
}

/**
 * Resolve an optional debug log file path from raw options. Shared by
 * `loadConfig` and the pre-config failure reporter, so a bad config can still
 * be written to the very log file the user asked for.
 */
export function resolveLogFile(
  raw: unknown,
  env: Record<string, string | undefined> = process.env
): string | undefined {
  const value = (raw as { logFile?: unknown } | null | undefined)?.logFile;
  return typeof value === "string" && value.trim() !== ""
    ? expandEnv(value.trim(), env)
    : undefined;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true" || value === "1" || value === 1) return true;
  if (value === false || value === "false" || value === "0" || value === 0) return false;
  return fallback;
}

function asNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** Like {@link asNumber} but keeps fractions (USD thresholds). */
function asFloat(value: unknown, fallback: number, min: number, max: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Normalize a string list. Arrays are the documented shape; a plain string is
 * split on `separator`, which is whitespace for id lists but comma-only for
 * the `ignore` rules (a session title may contain spaces).
 */
function asStringList(value: unknown, separator: RegExp = /[,\s]+/): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter((v) => v.length > 0);
  }
  if (typeof value === "string") {
    return value
      .split(separator)
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
  }
  return [];
}

/**
 * Normalize the `projects` option: alias -> absolute directory. Aliases are
 * lowercased so `/task MyApp` and `/task myapp` hit the same project.
 */
function asProjects(
  value: unknown,
  env: Record<string, string | undefined>
): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>)) {
    if (typeof rawValue !== "string") continue;
    const alias = rawKey.trim().toLowerCase();
    const directory = expandEnv(rawValue.trim(), env).trim();
    if (alias === "" || directory === "") continue;
    if (!path.isAbsolute(directory)) {
      throw new ConfigError(`options.projects.${rawKey} must be an absolute path`);
    }
    out[alias] = path.normalize(directory);
  }
  return out;
}

/**
 * Validate and normalize raw plugin options into an AppConfig.
 * Throws ConfigError with a precise message when required values are missing.
 *
 * OpenCode v1 has no per-plugin options, so the flat environment variables
 * `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `TELEGRAM_LANGUAGE` act as
 * fallbacks for the corresponding values.
 */
export function loadConfig(
  raw: unknown,
  env: Record<string, string | undefined> = process.env
): AppConfig {
  const root = (raw ?? {}) as Record<string, unknown>;
  const tg = (root.telegram ?? {}) as Record<string, unknown>;
  const events = (root.events ?? {}) as Record<string, unknown>;

  let botToken = expandEnv(String(tg.botToken ?? ""), env).trim();
  // Backwards- and configs-friendly: allow flat TELEGRAM_BOT_TOKEN env.
  if (botToken === "") botToken = env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  if (botToken === "") {
    throw new ConfigError(
      "options.telegram.botToken is required (use " +
        "${TELEGRAM_BOT_TOKEN} to read it from the environment)"
    );
  }
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(botToken)) {
    throw new ConfigError(
      "options.telegram.botToken does not look like a Telegram token (<numeric-id>:<secret>)"
    );
  }

  const chatIdRaw =
    expandEnv(String(tg.chatId ?? ""), env).trim() || env.TELEGRAM_CHAT_ID?.trim() || "";
  if (chatIdRaw === "") {
    throw new ConfigError(
      "options.telegram.chatId is required (use " +
        "${TELEGRAM_CHAT_ID} to read it from the environment)"
    );
  }

  // A non-empty explicit string option wins even when unsupported:
  // parseLanguage falls back to English rather than silently taking a
  // different value from the env.
  const configuredLanguage =
    typeof root.language === "string" && root.language.trim() !== ""
      ? root.language
      : env.TELEGRAM_LANGUAGE;
  const language = parseLanguage(configuredLanguage);
  const ignore = (root.ignore ?? {}) as Record<string, unknown>;
  const digest = (root.digest ?? {}) as Record<string, unknown>;
  const budget = (root.budget ?? {}) as Record<string, unknown>;
  const progress = (root.progress ?? {}) as Record<string, unknown>;
  const contextCfg = (root.context ?? {}) as Record<string, unknown>;
  const githubCfg = (root.github ?? {}) as Record<string, unknown>;
  const githubString = (key: string, fallback = ""): string => {
    const value = githubCfg[key];
    return typeof value === "string" && value.trim() !== ""
      ? expandEnv(value.trim(), env)
      : fallback;
  };
  const transcription = (root.transcription ?? {}) as Record<string, unknown>;
  const transString = (key: string, fallback = ""): string => {
    const value = transcription[key];
    return typeof value === "string" && value.trim() !== ""
      ? expandEnv(value.trim(), env)
      : fallback;
  };
  const tts = (root.tts ?? {}) as Record<string, unknown>;
  const ttsString = (key: string, fallback = ""): string => {
    const value = tts[key];
    return typeof value === "string" && value.trim() !== ""
      ? expandEnv(value.trim(), env)
      : fallback;
  };
  const digestAt =
    typeof digest.at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(digest.at.trim())
      ? digest.at.trim()
      : "21:00";

  // A relative lockDir resolves against each process's cwd, so two instances
  // of the same bot could take different locks and both poll. Require an
  // absolute path (the default is already host-wide and per token).
  const lockDirRaw =
    typeof root.lockDir === "string" && root.lockDir.trim() !== ""
      ? expandEnv(root.lockDir.trim(), env)
      : undefined;
  const lockDir = lockDirRaw === "" ? undefined : lockDirRaw;
  if (lockDir !== undefined && !path.isAbsolute(lockDir)) {
    throw new ConfigError(
      "options.lockDir must be an absolute path (it is shared by every instance of the bot)"
    );
  }

  return {
    telegram: {
      botToken,
      chatId: chatIdRaw,
      allowedUserIds: asStringList(tg.allowedUserIds)
        .map((v) => expandEnv(v, env).trim())
        .filter((v) => v.length > 0),
    },
    language,
    events: {
      permission: asBool(events.permission, true),
      question: asBool(events.question, true),
      idle: asBool(events.idle, true),
      error: asBool(events.error, true),
      usage: asBool(events.usage, true),
    },
    interactions: asBool(root.interactions, true),
    ignore: {
      titles: asStringList(ignore.titles, /,/).map((v) => v.toLowerCase()),
      agents: asStringList(ignore.agents, /,/).map((v) => v.toLowerCase()),
    },
    projects: asProjects(root.projects, env),
    digest: {
      enabled: asBool(digest.enabled, false),
      at: digestAt,
      weekly: asBool(digest.weekly, false),
    },
    budget: {
      sessionUsd: asFloat(budget.sessionUsd, 0, 0, 1_000_000),
      dailyUsd: asFloat(budget.dailyUsd, 0, 0, 1_000_000),
    },
    progress: {
      enabled: asBool(progress.enabled, false),
      afterMs: asNumber(progress.afterMs, 45_000, 5_000, 3_600_000),
      everyMs: asNumber(progress.everyMs, 60_000, 10_000, 3_600_000),
    },
    context: {
      autoCompactPercent: asNumber(contextCfg.autoCompactPercent, 0, 0, 95),
    },
    github: {
      repo: githubString("repo") || undefined,
      token: githubString("token") || expandEnv("${GITHUB_TOKEN}", env).trim() || undefined,
    },
    transcription: {
      enabled: asBool(transcription.enabled, true),
      endpoint: transString("endpoint") || undefined,
      apiKey: transString("apiKey") || undefined,
      endpointModel: transString("endpointModel", "whisper-1"),
      command: transString("command") || undefined,
      model: transString("model", "small"),
      // The chat language is a good default; `auto` lets whisper detect it.
      language: transString("language", language),
      device: transString("device", "cpu"),
      computeType: transString("computeType", "int8"),
      uvxPath: transString("uvxPath") || undefined,
      cacheDir: transString("cacheDir") || undefined,
      hfHome: transString("hfHome") || undefined,
      timeoutMs: asNumber(transcription.timeoutMs, 180_000, 10_000, 900_000),
    },
    tts: {
      enabled: asBool(tts.enabled, false),
      auto: asBool(tts.auto, false),
      digest: asBool(tts.digest, false),
      voice: ttsString("voice"),
      command: ttsString("command") || undefined,
      maxChars: asNumber(tts.maxChars, 1_200, 100, 5_000),
      uvxPath: ttsString("uvxPath") || undefined,
      cacheDir: ttsString("cacheDir") || undefined,
      timeoutMs: asNumber(tts.timeoutMs, 120_000, 10_000, 600_000),
    },
    artifacts: asBool(root.artifacts, true),
    privateOnly: asBool(root.privateOnly, true),
    idleDebounceMs: asNumber(root.idleDebounceMs, 2_000, 0, 600_000),
    idleCooldownMs: asNumber(root.idleCooldownMs, 120_000, 0, 3_600_000),
    delivery: root.delivery === "queue" ? "queue" : "steer",
    maxMessageChars: asNumber(root.maxMessageChars, 3800, 500, 3900),
    hideCommands: asBool(root.hideCommands, false),
    logFile: resolveLogFile(root, env),
    lockDir,
  };
}
