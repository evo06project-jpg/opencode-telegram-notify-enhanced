/**
 * opencode-telegram-notify — generated bundle, do not edit by hand.
 * Source of truth: src2/ (entry src2/index.ts)
 * Rebuild: node scripts/bundle.mjs
 * rev 2026-12-20T14:31:58.110Z
 */

// src2/app.ts
import fs14 from "node:fs";
import { basename as basename2, join, resolve as resolvePath2 } from "node:path";

// src2/config.ts
import path from "node:path";
var LANGUAGES = ["en", "it", "zh", "ru"];
var DEFAULT_LANGUAGE = "en";
var LANGUAGE_ALIASES = /* @__PURE__ */ new Map([["cn", "zh"]]);
function isLanguage(value) {
  return LANGUAGES.includes(value);
}
function parseLanguage(value) {
  if (typeof value !== "string") return DEFAULT_LANGUAGE;
  const tag = value.trim().toLowerCase().replace(/_/g, "-");
  if (tag === "") return DEFAULT_LANGUAGE;
  if (isLanguage(tag)) return tag;
  const exactAlias = LANGUAGE_ALIASES.get(tag);
  if (exactAlias) return exactAlias;
  const primary = tag.split("-")[0];
  if (isLanguage(primary)) return primary;
  return LANGUAGE_ALIASES.get(primary) ?? DEFAULT_LANGUAGE;
}
var ConfigError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
};
function expandEnv(value, env = process.env) {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_m, name) => env[name] ?? "");
}
function resolveLogFile(raw, env = process.env) {
  const value = raw?.logFile;
  return typeof value === "string" && value.trim() !== "" ? expandEnv(value.trim(), env) : void 0;
}
function asBool(value, fallback) {
  if (value === true || value === "true" || value === "1" || value === 1) return true;
  if (value === false || value === "false" || value === "0" || value === 0) return false;
  return fallback;
}
function asNumber(value, fallback, min, max) {
  if (value === void 0 || value === null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}
function asFloat(value, fallback, min, max) {
  if (value === void 0 || value === null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function asStringList(value, separator = /[,\s]+/) {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter((v) => v.length > 0);
  }
  if (typeof value === "string") {
    return value.split(separator).map((v) => v.trim()).filter((v) => v.length > 0);
  }
  return [];
}
function asProjects(value, env) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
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
function loadConfig(raw, env = process.env) {
  const root = raw ?? {};
  const tg = root.telegram ?? {};
  const events = root.events ?? {};
  let botToken = expandEnv(String(tg.botToken ?? ""), env).trim();
  if (botToken === "") botToken = env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  if (botToken === "") {
    throw new ConfigError(
      "options.telegram.botToken is required (use ${TELEGRAM_BOT_TOKEN} to read it from the environment)"
    );
  }
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(botToken)) {
    throw new ConfigError(
      "options.telegram.botToken does not look like a Telegram token (<numeric-id>:<secret>)"
    );
  }
  const chatIdRaw = expandEnv(String(tg.chatId ?? ""), env).trim() || env.TELEGRAM_CHAT_ID?.trim() || "";
  if (chatIdRaw === "") {
    throw new ConfigError(
      "options.telegram.chatId is required (use ${TELEGRAM_CHAT_ID} to read it from the environment)"
    );
  }
  const configuredLanguage = typeof root.language === "string" && root.language.trim() !== "" ? root.language : env.TELEGRAM_LANGUAGE;
  const language = parseLanguage(configuredLanguage);
  const ignore = root.ignore ?? {};
  const digest = root.digest ?? {};
  const budget = root.budget ?? {};
  const progress = root.progress ?? {};
  const contextCfg = root.context ?? {};
  const githubCfg = root.github ?? {};
  const githubString = (key, fallback = "") => {
    const value = githubCfg[key];
    return typeof value === "string" && value.trim() !== "" ? expandEnv(value.trim(), env) : fallback;
  };
  const transcription = root.transcription ?? {};
  const transString = (key, fallback = "") => {
    const value = transcription[key];
    return typeof value === "string" && value.trim() !== "" ? expandEnv(value.trim(), env) : fallback;
  };
  const tts = root.tts ?? {};
  const ttsString = (key, fallback = "") => {
    const value = tts[key];
    return typeof value === "string" && value.trim() !== "" ? expandEnv(value.trim(), env) : fallback;
  };
  const digestAt = typeof digest.at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(digest.at.trim()) ? digest.at.trim() : "21:00";
  const lockDirRaw = typeof root.lockDir === "string" && root.lockDir.trim() !== "" ? expandEnv(root.lockDir.trim(), env) : void 0;
  const lockDir = lockDirRaw === "" ? void 0 : lockDirRaw;
  if (lockDir !== void 0 && !path.isAbsolute(lockDir)) {
    throw new ConfigError(
      "options.lockDir must be an absolute path (it is shared by every instance of the bot)"
    );
  }
  return {
    telegram: {
      botToken,
      chatId: chatIdRaw,
      allowedUserIds: asStringList(tg.allowedUserIds).map((v) => expandEnv(v, env).trim()).filter((v) => v.length > 0)
    },
    language,
    events: {
      permission: asBool(events.permission, true),
      question: asBool(events.question, true),
      idle: asBool(events.idle, true),
      error: asBool(events.error, true),
      usage: asBool(events.usage, true)
    },
    interactions: asBool(root.interactions, true),
    ignore: {
      titles: asStringList(ignore.titles, /,/).map((v) => v.toLowerCase()),
      agents: asStringList(ignore.agents, /,/).map((v) => v.toLowerCase())
    },
    projects: asProjects(root.projects, env),
    digest: {
      enabled: asBool(digest.enabled, false),
      at: digestAt,
      weekly: asBool(digest.weekly, false)
    },
    budget: {
      sessionUsd: asFloat(budget.sessionUsd, 0, 0, 1e6),
      dailyUsd: asFloat(budget.dailyUsd, 0, 0, 1e6)
    },
    progress: {
      enabled: asBool(progress.enabled, false),
      afterMs: asNumber(progress.afterMs, 45e3, 5e3, 36e5),
      everyMs: asNumber(progress.everyMs, 6e4, 1e4, 36e5)
    },
    context: {
      autoCompactPercent: asNumber(contextCfg.autoCompactPercent, 0, 0, 95)
    },
    github: {
      repo: githubString("repo") || void 0,
      token: githubString("token") || expandEnv("${GITHUB_TOKEN}", env).trim() || void 0
    },
    transcription: {
      enabled: asBool(transcription.enabled, true),
      endpoint: transString("endpoint") || void 0,
      apiKey: transString("apiKey") || void 0,
      endpointModel: transString("endpointModel", "whisper-1"),
      command: transString("command") || void 0,
      model: transString("model", "small"),
      // The chat language is a good default; `auto` lets whisper detect it.
      language: transString("language", language),
      device: transString("device", "cpu"),
      computeType: transString("computeType", "int8"),
      uvxPath: transString("uvxPath") || void 0,
      cacheDir: transString("cacheDir") || void 0,
      hfHome: transString("hfHome") || void 0,
      timeoutMs: asNumber(transcription.timeoutMs, 18e4, 1e4, 9e5)
    },
    tts: {
      enabled: asBool(tts.enabled, false),
      auto: asBool(tts.auto, false),
      digest: asBool(tts.digest, false),
      voice: ttsString("voice"),
      command: ttsString("command") || void 0,
      maxChars: asNumber(tts.maxChars, 1200, 100, 5e3),
      uvxPath: ttsString("uvxPath") || void 0,
      cacheDir: ttsString("cacheDir") || void 0,
      timeoutMs: asNumber(tts.timeoutMs, 12e4, 1e4, 6e5)
    },
    artifacts: asBool(root.artifacts, true),
    privateOnly: asBool(root.privateOnly, true),
    idleDebounceMs: asNumber(root.idleDebounceMs, 2e3, 0, 6e5),
    idleCooldownMs: asNumber(root.idleCooldownMs, 12e4, 0, 36e5),
    delivery: root.delivery === "queue" ? "queue" : "steer",
    maxMessageChars: asNumber(root.maxMessageChars, 3800, 500, 3900),
    hideCommands: asBool(root.hideCommands, false),
    logFile: resolveLogFile(root, env),
    lockDir
  };
}

// src2/context.ts
import fs from "node:fs";

// src2/telegram.ts
var API_BASE = "https://api.telegram.org/bot";
var DEFAULT_TIMEOUT_MS = 1e4;
var MAX_RETRIES = 3;
var DEFAULT_MAX_RETRY_AFTER_MS = 3e4;
function boundedRetryAfter(seconds, maxMs = DEFAULT_MAX_RETRY_AFTER_MS) {
  return Math.min(Math.max((seconds ?? 3) * 1e3, 1e3), maxMs);
}
function redactToken(text2, token) {
  if (!token) return text2;
  const head = token.split(":")[0] ?? token;
  return text2.split(token).join("<redacted-token>").split(head).join("<redacted-id>");
}
var TelegramError = class extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
    this.name = "TelegramError";
  }
};
var TelegramClient = class {
  constructor(options) {
    this.options = options;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetryAfterMs = options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS;
  }
  fetchImpl;
  timeoutMs;
  maxRetryAfterMs;
  queue = Promise.resolve();
  /** Internal: one API call with timeout + bounded retries on 429/5xx/network. */
  async request(method, payload, opts = {}) {
    const url = `${API_BASE}${this.options.token}/${method}`;
    const JJ = Math.max(0, opts.retries ?? MAX_RETRIES);
    const idempotent = opts.idempotent === true;
    let lastError;
    for (let attempt = 0; attempt <= JJ; attempt++) {
      const controller = new AbortController();
      const timer2 = setTimeout(() => controller.abort(), opts.timeoutMs ?? this.timeoutMs);
      const onOuterAbort = () => controller.abort();
      if (opts.signal) {
        if (opts.signal.aborted) controller.abort();
        else opts.signal.addEventListener("abort", onOuterAbort, { once: true });
      }
      try {
        const res = await this.fetchImpl(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.ok && body.result !== void 0) {
          return body.result;
        }
        const code = res.status;
        const description = redactToken(
          String(body.description ?? `HTTP ${code}`),
          this.options.token
        );
        if (code === 429) {
          lastError = new TelegramError(description, code);
          if (attempt < JJ) {
            await sleep(boundedRetryAfter(body.parameters?.retry_after, this.maxRetryAfterMs));
          }
          continue;
        }
        if (code >= 500) {
          lastError = new TelegramError(description, code);
          if (idempotent && attempt < JJ) {
            await sleep(500 * 2 ** attempt);
            continue;
          }
          throw new TelegramError(description, code);
        }
        throw new TelegramError(description, code);
      } catch (error) {
        lastError = error;
        if (error instanceof TelegramError) throw error;
        if (opts.signal?.aborted || attempt === JJ) break;
        if (!idempotent && !preSendFailure(error)) break;
        await sleep(500 * 2 ** attempt);
      } finally {
        clearTimeout(timer2);
        opts.signal?.removeEventListener("abort", onOuterAbort);
      }
    }
    throw new TelegramError(
      redactToken(`telegram ${method} failed: ${String(lastError)}`, this.options.token)
    );
  }
  /** Queue a task so concurrent notifications never collide. */
  enqueue(task) {
    const run2 = this.queue.then(task, task);
    this.queue = run2.then(
      () => void 0,
      () => void 0
    );
    return run2;
  }
  /** Send a message; returns the created message id (for later edits). */
  sendMessage(text2, options = {}) {
    return this.enqueue(async () => {
      const payload = {
        chat_id: this.options.chatId,
        text: text2,
        ...options.plain ? {} : { parse_mode: "HTML" },
        disable_web_page_preview: true,
        disable_notification: options.silent === true
      };
      if (options.keyboard?.length) {
        payload.reply_markup = {
          keyboard: options.keyboard.map((row) => row.map((label) => ({ text: label }))),
          resize_keyboard: true,
          is_persistent: true
        };
      } else if (options.buttons?.length) {
        payload.reply_markup = { inline_keyboard: options.buttons };
      }
      const result = await this.request("sendMessage", payload);
      return result?.message_id;
    });
  }
  /**
   * Telegram "typing…" hint. Deliberately bypasses the serialized send queue:
   * a burst of messages must not delay it, and a failed hint is harmless.
   */
  sendChatAction(action = "typing") {
    return this.request(
      "sendChatAction",
      {
        chat_id: this.options.chatId,
        action
      },
      { idempotent: true }
    ).then(() => void 0);
  }
  /** Edit a previously sent message (also replaces inline buttons). */
  editMessageText(messageId, text2, options = {}) {
    return this.enqueue(async () => {
      const payload = {
        chat_id: this.options.chatId,
        message_id: messageId,
        text: text2,
        ...options.plain ? {} : { parse_mode: "HTML" },
        disable_web_page_preview: true
      };
      payload.reply_markup = options.buttons?.length ? { inline_keyboard: options.buttons } : { inline_keyboard: [] };
      try {
        await this.request("editMessageText", payload, { idempotent: true });
      } catch (error) {
        if (error instanceof TelegramError && /message is not modified/i.test(error.message)) {
          return;
        }
        throw error;
      }
    });
  }
  /** Acknowledge a button press (hides the spinner, shows the toast). */
  answerCallbackQuery(callbackQueryId, text2) {
    return this.enqueue(async () => {
      await this.request(
        "answerCallbackQuery",
        {
          callback_query_id: callbackQueryId,
          text: text2,
          show_alert: false
        },
        { idempotent: true }
      );
    });
  }
  /** Bot identity; also a cheap latency probe for /diag. */
  getMe() {
    return this.enqueue(() => this.request("getMe", {}, { idempotent: true }));
  }
  /** Long-poll updates. One consumer per bot token; conflict handling is upstream. */
  getUpdates(offset, longPollSeconds = 25, signal) {
    return this.request(
      "getUpdates",
      { offset, timeout: longPollSeconds, allowed_updates: ["callback_query", "message"] },
      { timeoutMs: (longPollSeconds + 5) * 1e3, retries: 0, signal, idempotent: true }
    );
  }
  /** Send a photo by URL or file_id; returns the created message id. */
  sendPhoto(photo, caption, options = {}) {
    return this.enqueue(async () => {
      const payload = {
        chat_id: this.options.chatId,
        photo,
        caption,
        parse_mode: "HTML",
        disable_notification: options.silent === true
      };
      if (options.buttons?.length) payload.reply_markup = { inline_keyboard: options.buttons };
      const result = await this.request("sendPhoto", payload);
      return result?.message_id;
    });
  }
  /** Upload raw photo bytes (multipart/form-data). */
  sendPhotoUpload(data, filename, mime, caption, options = {}) {
    return this.enqueue(async () => {
      const result = await this.requestMultipart(
        "sendPhoto",
        { caption, silent: options.silent, buttons: options.buttons },
        "photo",
        data,
        filename,
        mime
      );
      return result?.message_id;
    });
  }
  /** Send a document by URL or file_id; returns the created message id. */
  sendDocument(document, caption, options = {}) {
    return this.enqueue(async () => {
      const payload = {
        chat_id: this.options.chatId,
        document,
        caption,
        parse_mode: "HTML",
        disable_notification: options.silent === true
      };
      if (options.buttons?.length) payload.reply_markup = { inline_keyboard: options.buttons };
      const result = await this.request("sendDocument", payload);
      return result?.message_id;
    });
  }
  /** Upload raw document bytes (multipart/form-data). */
  sendDocumentUpload(data, filename, mime, caption, options = {}) {
    return this.enqueue(async () => {
      const result = await this.requestMultipart(
        "sendDocument",
        { caption, silent: options.silent, buttons: options.buttons },
        "document",
        data,
        filename,
        mime
      );
      return result?.message_id;
    });
  }
  /**
   * Upload a playable audio file. TTS backends produce MP3, so no ffmpeg or
   * voice-note conversion is involved.
   */
  sendAudioUpload(data, filename, mime, caption, options = {}) {
    return this.enqueue(async () => {
      const result = await this.requestMultipart(
        "sendAudio",
        { caption, silent: options.silent, buttons: options.buttons },
        "audio",
        data,
        filename,
        mime
      );
      return result?.message_id;
    });
  }
  /** One multipart upload (Telegram requires form-data for raw files). */
  async requestMultipart(method, fields, fileField, data, filename, mime) {
    const url = `${API_BASE}${this.options.token}/${method}`;
    const form = new FormData();
    form.set("chat_id", this.options.chatId);
    if (fields.caption !== void 0) {
      form.set("caption", fields.caption);
      form.set("parse_mode", "HTML");
    }
    form.set("disable_notification", fields.silent === true ? "true" : "false");
    if (fields.buttons?.length) {
      form.set("reply_markup", JSON.stringify({ inline_keyboard: fields.buttons }));
    }
    form.set(fileField, new Blob([data], { type: mime || "application/octet-stream" }), filename);
    const controller = new AbortController();
    const timer2 = setTimeout(() => controller.abort(), 6e4);
    try {
      const res = await this.fetchImpl(url, {
        method: "POST",
        body: form,
        signal: controller.signal
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok && body.result !== void 0) return body.result;
      throw new TelegramError(
        redactToken(String(body.description ?? `HTTP ${res.status}`), this.options.token),
        res.status
      );
    } finally {
      clearTimeout(timer2);
    }
  }
  /** Best-effort delete (used to clear progress messages). */
  deleteMessage(messageId) {
    return this.enqueue(async () => {
      try {
        await this.request(
          "deleteMessage",
          {
            chat_id: this.options.chatId,
            message_id: messageId
          },
          { idempotent: true }
        );
        return true;
      } catch {
        return false;
      }
    });
  }
  /** Pin one message silently (private chats allow bots to pin). */
  pinChatMessage(messageId) {
    return this.enqueue(async () => {
      await this.request(
        "pinChatMessage",
        {
          chat_id: this.options.chatId,
          message_id: messageId,
          disable_notification: true
        },
        { idempotent: true }
      );
    });
  }
  /** Unpin one message; harmless when it was already unpinned or deleted. */
  unpinChatMessage(messageId) {
    return this.enqueue(async () => {
      try {
        await this.request(
          "unpinChatMessage",
          {
            chat_id: this.options.chatId,
            message_id: messageId
          },
          { idempotent: true }
        );
        return true;
      } catch {
        return false;
      }
    });
  }
  /** Resolve a Telegram file_id to a download path. */
  async getFile(fileId) {
    const result = await this.request(
      "getFile",
      { file_id: fileId },
      { idempotent: true }
    );
    return typeof result?.file_path === "string" ? result.file_path : void 0;
  }
  /** Download a file previously resolved with {@link getFile}. */
  async downloadFile(filePath3) {
    const url = `https://api.telegram.org/file/bot${this.options.token}/${filePath3}`;
    const controller = new AbortController();
    const timer2 = setTimeout(() => controller.abort(), 6e4);
    try {
      const res = await this.fetchImpl(url, { signal: controller.signal });
      if (!res.ok) {
        throw new TelegramError(
          redactToken(`telegram file download failed: HTTP ${res.status}`, this.options.token),
          res.status
        );
      }
      return Buffer.from(await res.arrayBuffer());
    } finally {
      clearTimeout(timer2);
    }
  }
  /** Register the bot command menu (the ☰ menu button in Telegram). */
  setMyCommands(commands, scope) {
    return this.enqueue(async () => {
      await this.request(
        "setMyCommands",
        scope ? { commands, scope } : { commands },
        { idempotent: true }
      );
      return true;
    });
  }
};
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function preSendFailure(error) {
  const cause = error ?? {};
  const code = cause.cause?.code ?? cause.code;
  return typeof code === "string" && ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH"].includes(code);
}

// src2/context.ts
var CACHE_MAX = 500;
var RECOVERY_SESSION_LIMIT = 50;
function trimMap(map, max = CACHE_MAX) {
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === void 0) return;
    map.delete(oldest);
  }
}
function trimSet(set, max = CACHE_MAX) {
  while (set.size > max) {
    const oldest = set.values().next().value;
    if (oldest === void 0) return;
    set.delete(oldest);
  }
}
function createLogger(token, logFile) {
  let write2 = (line) => console.log(line);
  if (logFile) {
    write2 = (line) => {
      try {
        fs.appendFileSync(logFile, `${(/* @__PURE__ */ new Date()).toISOString()} ${line}
`);
      } catch {
      }
    };
  }
  const safe = (m) => redactToken(String(m), token);
  return {
    log: (m) => write2(`[opencode-telegram-notify] ${safe(m)}`),
    logError: (m) => write2(`[opencode-telegram-notify][error] ${safe(m)}`)
  };
}
async function replyPermission(ctx, sessionID, requestID, decision, message) {
  const perm = ctx.client.permission;
  if (!perm) throw new Error("permission client not available");
  const preferred = ctx.permissionReplyField ?? ctx.client.permissionReplyField;
  const order = preferred === "reply" ? ["reply", "decision"] : ["decision", "reply"];
  let firstError;
  for (const field of order) {
    try {
      if (field === "decision") {
        await perm.reply({ sessionID, requestID, decision, message });
      } else {
        await perm.reply({ sessionID, requestID, reply: decision, message });
      }
      if (ctx.permissionReplyField !== field) {
        ctx.permissionReplyField = field;
        if (field === "reply") ctx.log("permission.reply uses the legacy `reply` field");
      }
      return;
    } catch (error) {
      firstError ??= error;
    }
  }
  throw firstError instanceof Error ? firstError : new Error(String(firstError));
}
function isSettledError(error) {
  const err = error;
  const code = Number(err?.code ?? err?.status);
  if (code === 404 || code === 409 || code === 410) return true;
  const message = String(err?.message ?? error).toLowerCase();
  return /already (answered|replied|resolved|settled)|not found|no pending|does not exist|unknown (request|permission|form)|\bsettled\b|expired/.test(
    message
  );
}
function isInvalidAnswerError(error) {
  const err = error;
  const kind = String(err?.name ?? err?._tag ?? "");
  if (/InvalidAnswer/i.test(kind)) return true;
  return /too few selections|too many selections|invalid option|does not match pattern|has invalid pattern|missing required form field|form field is too (short|long|small|large)|form field is not active|unknown form field|expected .* for form field/i.test(
    String(err?.message ?? error)
  );
}
function isSessionOwnedID(sessionID) {
  return sessionID.startsWith("ses");
}
function hasQuestionReplySurface(ctx) {
  return !!(ctx.client.session?.form?.reply || ctx.client.question?.reply || ctx.client.session?.question?.reply);
}
function hasQuestionSkipSurface(ctx) {
  return !!(ctx.client.session?.form?.cancel || ctx.client.question?.reject || ctx.client.session?.question?.reject);
}
function logReplyError(ctx, label, error) {
  const err = error;
  const details = {
    code: err?.code ?? err?.status,
    message: err?.message,
    cause: err?.cause ? String(err.cause).slice(0, 200) : void 0,
    response: err?.response ? String(err.response).slice(0, 200) : void 0
  };
  ctx.logError(`${label} failed: ${JSON.stringify(details)}`);
}
function questionSurface(ctx, scoped) {
  if (scoped) return ctx.client.session?.question;
  return ctx.client.question;
}
async function replyWithQuestionSurface(ctx, formID, sessionID, choices) {
  const answers = [choices.map((choice) => choice.label)];
  const surface = questionSurface(ctx);
  if (surface?.reply) {
    await surface.reply({ requestID: formID, answers });
    return;
  }
  const scoped = questionSurface(ctx, true);
  if (scoped?.reply) {
    await scoped.reply({
      requestID: formID,
      sessionID,
      questionV2Reply: { answers }
    });
    return;
  }
  throw new Error("question reply surface not available");
}
async function replyQuestion(ctx, formID, sessionID, fieldKey, fieldType, choice) {
  if (choice === null) {
    const form2 = ctx.client.session?.form;
    if (form2?.cancel) {
      await form2.cancel({ sessionID, formID });
      return;
    }
    const surface = [questionSurface(ctx), questionSurface(ctx, true)].find((s) => s?.reject);
    if (!surface?.reject) throw new Error("question reject surface not available");
    await surface.reject({ requestID: formID, sessionID });
    return;
  }
  const choices = Array.isArray(choice) ? choice : [choice];
  const form = ctx.client.session?.form;
  if (form?.reply) {
    const answer = fieldType === "multiselect" ? { [fieldKey]: choices.map((item) => item.value) } : { [fieldKey]: choices[0].value };
    try {
      await form.reply({ sessionID, formID, answer });
      return;
    } catch (error) {
      if (!ctx.client.question?.reply && !ctx.client.session?.question?.reply) throw error;
      ctx.log(`session.form.reply failed, trying question.reply: ${String(error)}`);
    }
  }
  await replyWithQuestionSurface(ctx, formID, sessionID, choices);
}
async function sessionInfo(ctx, sessionID) {
  const get = ctx.client.session?.get;
  if (!get) return void 0;
  try {
    const info = await get({ sessionID });
    const title = typeof info?.title === "string" && info.title !== "" ? info.title : void 0;
    if (title && !ctx.sessionTitles.has(sessionID)) ctx.sessionTitles.set(sessionID, title);
    const agent = typeof info?.agent === "string" && info.agent !== "" ? info.agent : void 0;
    if (agent && !ctx.sessionAgents.has(sessionID)) ctx.sessionAgents.set(sessionID, agent);
    const parentID = typeof info?.parentID === "string" && info.parentID !== "" ? info.parentID : void 0;
    if (!ctx.sessionParents.has(sessionID)) {
      ctx.sessionParents.set(sessionID, parentID ?? null);
      trimMap(ctx.sessionParents);
    }
    ctx.sessionLookups.add(sessionID);
    trimSet(ctx.sessionLookups);
    const tokens = info?.tokens;
    return {
      title,
      cost: typeof info?.cost === "number" && Number.isFinite(info.cost) ? info.cost : void 0,
      tokens: tokens && typeof tokens.input === "number" && typeof tokens.output === "number" ? tokens : void 0
    };
  } catch (error) {
    ctx.logError(`session.get failed: ${String(error)}`);
    return void 0;
  }
}
async function listPendingQuestions(ctx) {
  const out = [];
  const list = questionSurface(ctx)?.list;
  if (list) {
    try {
      const result = await list({ directory: ctx.root });
      if (Array.isArray(result)) out.push(...result);
      else if (Array.isArray(result?.items))
        out.push(...result.items);
    } catch (error) {
      ctx.logError(`question.list failed: ${String(error)}`);
    }
  }
  const formList = ctx.client.session?.form?.list;
  const sessionList = ctx.client.session?.list;
  if (formList && sessionList) {
    try {
      const page = await sessionList({
        limit: RECOVERY_SESSION_LIMIT,
        archived: false,
        directory: ctx.root
      });
      const sessions = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
      for (const session of sessions) {
        if (typeof session?.id !== "string") continue;
        try {
          const forms = await formList({ sessionID: session.id });
          if (Array.isArray(forms)) out.push(...forms);
          else if (Array.isArray(forms?.data)) out.push(...forms.data);
        } catch (error) {
          ctx.logError(`session.form.list failed for ${session.id}: ${String(error)}`);
        }
      }
    } catch (error) {
      ctx.logError(`session.list failed: ${String(error)}`);
    }
  }
  return out;
}

// src2/events.ts
import { resolve as resolvePath } from "node:path";

// src2/artifacts.ts
import { readFileSync, statSync } from "node:fs";
import path4 from "node:path";
import { fileURLToPath } from "node:url";

// src2/i18n/en.ts
var en = {
  // Headers and labels
  permission: "\u{1F510} Permission request",
  question: "\u2753 Question",
  completed: "\u2705 Task completed",
  failed: "\u274C Task failed",
  cancelled: "\u23F9 Task cancelled",
  project: "Project",
  session: "Session",
  eventsLabel: "Events",
  ignoreLabel: "Ignored",
  ignoreTitles: "titles",
  ignoreAgents: "agents",
  ignoreNone: "none",
  empty: "(no details)",
  // Permission buttons and outcomes
  answerOnce: "Allow once",
  answerAlways: "Always allow",
  answerReject: "Reject",
  doneAllowed: "\u2705 Allowed ({decision})",
  doneRejected: "\u{1F6AB} Rejected",
  doneCancelled: "\u23F9 Cancelled",
  decisionOnce: "once",
  decisionAlways: "always",
  decisionReject: "rejected",
  // Question buttons and outcomes
  doneAnswered: "\u2705 Answered via Telegram",
  doneAnsweredElsewhere: "\u2705 Answered in OpenCode",
  doneSkipped: "\u23F9 Skipped via Telegram",
  questionSkip: "\u23F9 Skip",
  answeredInTerminal: "Already answered (terminal)",
  expiredOrStale: "Outdated or answered elsewhere",
  // Terminal fallbacks
  answerInTerminal: "\u2328\uFE0F Answer in your terminal \u2014 this question type is not tap-answerable.",
  permissionAnswerInTerminal: "\u2328\uFE0F Answer in your terminal \u2014 tap-to-answer is unavailable for this notification.",
  replyFailedRetry: "Could not send the reply \u2014 tap again or answer in the terminal.",
  answerNotTappable: "\u2328\uFE0F This answer cannot be sent by tap \u2014 answer in the terminal.",
  answerWithButtons: "\u{1F446} Answer below \u2014 a single tap sends it to the agent. Nothing is ever auto-submitted.",
  // Bot commands
  start: [
    "\u{1F916} <b>opencode-telegram-notify</b> is online.",
    "Chat ID: <code>{chatId}</code>",
    "You will get notifications for permission requests, questions and task lifecycle.",
    "Permission buttons are tap-only: nothing is ever auto-approved."
  ].join("\n"),
  help: [
    "\u{1F916} <b>What this bot can do</b>",
    "It brings permission requests, questions and task events to Telegram, and takes tasks, replies and files back to the agent.",
    "",
    "<b>Notifications</b>",
    "/start \u2014 connect + chat id",
    "/stop \u2014 silence this chat",
    "/status \u2014 plugin state and limits",
    "/settings \u2014 notifications, budget, digest, language",
    "/diag \u2014 why notifications may not arrive",
    "",
    "<b>Menu</b>",
    "The \u2630 Menu button opens every screen; the command list offers the same actions."
  ].join("\n"),
  shuttingDone: "\u{1F515} Chat silenced. Press /start to re-enable.",
  statusOnline: "\u{1F7E2} Plugin running",
  statusInteractive: "\u{1F518} Tap buttons: active",
  statusStandby: "\u{1F4A4} Tap buttons: standby (another instance is polling)",
  statusActive: "\u{1F514} Notifications active",
  statusSilenced: "\u{1F515} Silenced (use /start)",
  statusTitle: "\u{1FA7A} <b>Bot status</b>",
  statusUpdated: "\u{1F552} Updated: {time}",
  statusRefreshed: "Status refreshed",
  liveTitle: "\u{1F4CC} <b>Live status</b>",
  liveRunning: "\u{1F7E2} Running: {count}{subs}",
  liveIdle: "\u{1F634} All quiet right now",
  liveMore: "\u2026 and {count} more",
  liveWaiting: "\u23F8 Awaiting reply: \u{1F510} {permissions} \xB7 \u2753 {questions}",
  liveToday: "\u{1F4B8} Today: {cost} \xB7 {sessions} sessions",
  liveLastOk: "\u2705 Last: {title} \xB7 {time}",
  liveLastFail: "\u274C Last: {title} \xB7 {time}",
  liveUpdated: "\u{1F552} Updated: {time}",
  liveButtonPin: "\u{1F4CC} Pin status",
  liveButtonUnpin: "\u{1F4CD} Unpin",
  liveEnabled: "\u{1F4CC} Live status is pinned and updates itself.",
  liveDisabled: "\u{1F4CD} Live status unpinned and removed.",
  liveFailed: "Could not pin the live status: {error}",
  commandLive: "Pinned live status",
  commandStart: "Connect + chat id",
  commandStatus: "Plugin status",
  commandSetup: "Copy-paste config",
  commandStop: "Silence until /start",
  commandHelp: "What this bot does",
  commandMenu: "Control buttons",
  envVars: "Env vars:",
  // Usage and failure labels
  usageLabel: "\u26A1",
  usageIn: "in",
  usageOut: "out",
  limitFree: "\u26D4 Free usage limit reached",
  limitQuota: "\u26D4 Provider quota reached",
  limitRate: "\u26D4 Rate limit reached",
  limitBudget: "\u26D4 Workspace budget reached",
  limitModelBudget: "\u26D4 Model budget reached",
  // Tasks, transcripts and stats
  commandTask: "Task to a project",
  commandSessions: "Sessions list",
  commandReply: "Reply to a session",
  commandLast: "Last reply",
  commandAbort: "Interrupt task",
  commandRunning: "Running tasks and subagents",
  commandStats: "Usage stats",
  commandFind: "Search inside messages",
  commandAgain: "Repeat the last task",
  commandCost: "Spend and limits",
  commandScheduled: "Scheduled tasks",
  commandAttach: "How to send photos, videos and voice",
  commandDiag: "Diagnostics",
  commandSettings: "Settings",
  commandCommands: "Project commands",
  commandSkills: "Project skills",
  commandGithub: "GitHub issues and PRs",
  commandWorktrees: "Git worktrees",
  commandsButton: "\u26A1 Commands",
  skillsButton: "\u{1F9E9} Skills",
  githubButton: "\u{1F419} GitHub",
  commandsTitle: "\u26A1 Commands \xB7 {session}",
  commandsHint: "Tap a command to run it in this session; \u2328\uFE0F passes arguments.",
  commandsEmpty: "No custom commands in this project.",
  commandsAskArgs: "Send the arguments for {name} as one message.",
  commandsStarted: "\u26A1 Command {name} started in {session}.",
  commandsTabSkills: "\u{1F9E9} Skills",
  commandsTabCommands: "\u26A1 Commands",
  commandsNoSession: "No session to run a command in. Create a task or pick a session first.",
  skillsTitle: "\u{1F9E9} Skills \xB7 {session}",
  skillsHint: "Tap a skill to run it in this session; \u2328\uFE0F passes arguments.",
  skillsEmpty: "No skills in this project.",
  skillsStarted: "\u{1F9E9} Skill {name} started in {session}.",
  githubTitle: "\u{1F419} <b>{repo}</b>",
  githubStats: "\u2B50 {stars} \xB7 \u{1F41B} {issues} open{lock}",
  githubOpenLink: "Open on GitHub",
  githubIssuesTitle: "\u{1F41B} Open issues",
  githubPullsTitle: "\u{1F500} Open pull requests",
  githubNoIssues: "No open issues.",
  githubNoPulls: "No open pull requests.",
  githubIssueButton: "\u{1F41B} Issues",
  githubPullsButton: "\u{1F500} PR",
  githubRefreshButton: "\u{1F504} Refresh",
  githubNoRepo: "This project has no GitHub origin. Set options.github.repo in the plugin config.",
  githubFailed: "GitHub is unavailable: {error}",
  githubTakeButton: "\u25B6\uFE0F Take into work",
  githubTakeAsk: "Taking issue #{number}\u2026",
  githubTakePrompt: "Take GitHub issue #{number}: {title}\n{url}\n\n{body}\n\nStudy the project first, then propose a plan and make the changes.",
  helpTasks: [
    "<b>Tasks and sessions</b>",
    "/task &lt;project&gt; &lt;text&gt; \u2014 send a task to a project",
    "/sessions [project] \u2014 pick a session to answer",
    "/reply &lt;text&gt; \u2014 answer the selected/last session",
    "/last [project] \u2014 last reply of a session",
    "/again \u2014 repeat the last task",
    "/templates \u2014 saved task templates: run, schedule, edit, delete",
    "/abort [project] \u2014 stop the running task",
    "/running \u2014 live tasks and their subagents",
    "/scheduled \u2014 scheduled tasks and cancellation",
    "",
    "<b>Stats and search</b>",
    "/stats [today|24h|week|month|all] \u2014 cost and tokens",
    "/cost \u2014 spend and limits",
    "/digest [week|yesterday] \u2014 spend digest for today, yesterday or the week",
    "/find &lt;text&gt; \u2014 search inside messages",
    "",
    "<b>Files</b>",
    "/attach \u2014 how to send photos, videos, voice and documents",
    "Pick a session first, then send a photo/video/voice/document (up to 20 MB); its caption becomes the prompt text.",
    "Several photos/videos at once arrive as one album task; voice messages are transcribed to text.",
    "Video needs a model that can understand it; otherwise the host will reject the file.",
    "",
    "<b>Project tools</b>",
    "/commands \u2014 custom commands of the project",
    "/skills \u2014 skills of the project",
    "/github \u2014 issues and pull requests from GitHub",
    "/worktrees \u2014 git worktrees: list, create, remove, start a task",
    "/live \u2014 pin a live status card that updates itself",
    "",
    "<b>Service</b>",
    "/menu \u2014 all actions as buttons",
    "/setup \u2014 copy-paste config",
    "/help \u2014 this reference"
  ].join("\n"),
  lastHeader: "\u{1F4C4} Last reply \xB7 {session}",
  lastPick: "\u{1F4C4} Last reply of which session?",
  backToSessions: "\u{1F519} Sessions",
  lastEmpty: "No assistant replies in this session yet.",
  lastNoSession: "No session found for this project.",
  aborted: "\u23F9 Interrupted \xB7 {session}",
  abortNothing: "Nothing to interrupt \u2014 no active task.",
  statsHeader: "\u{1F4CA} Usage \xB7 {period}",
  statsEmpty: "No data for this period.",
  statsTotals: "\u{1F4AC} {sessions} sessions \xB7 \u{1F4B5} ${cost} \xB7 \u23F1 ${avg} per session",
  statsTokens: "\u2B06\uFE0F {input} in \xB7 \u2B07\uFE0F {output} out",
  statsCache: "\u267B\uFE0F {cache} read from cache",
  statsTrendMore: "\u{1F4C8} {percent}% more than the previous period",
  statsTrendLess: "\u{1F4C9} {percent}% less than the previous period",
  statsTrendFlat: "\u2796 about the same as the previous period",
  statsNoPrev: "First period \u2014 nothing to compare with",
  statsBudgetLeft: "\u{1F4B0} Budget: ${spent} spent of ${limit} \xB7 {percent}%",
  statsProjectsHeader: "\u{1F4C1} Projects",
  statsProjectLine: "{bar} {project} \u2014 ${cost} \xB7 {sessions} sessions{trend}",
  statsModelsHeader: "\u{1F9E0} Models",
  statsModelLine: "{bar} {model} \u2014 ${cost}",
  statsTopHeader: "\u{1F4B8} Most expensive sessions",
  statsTopLine: "{project}: {title} \u2014 ${cost}",
  statsDurations: "\u23F1 Average session {avg} \xB7 median {median}",
  statsLong: "\u{1F422} Sessions longer than 1 h: {count}",
  statsSpark: "\u{1F4C5} By day: {bars} \xB7 peak ${peak}",
  statsHeat: "\u{1F552} By hour: {bars} \xB7 peak {hour} \xB7 ${cost} \xB7 {sessions} sess.",
  statsHeatHeader: "\u{1F552} Activity by hour \xB7 {period}",
  statsHeatRow: "{range} {bars}",
  statsHeatPeak: "Peak: {hour} \xB7 ${cost} \xB7 {sessions} sess.",
  statsForecast: "\u{1F52E} Heading for about ${cost} today",
  statsForecastBudget: "\u{1F52E} Heading for about ${cost} \u2014 {percent}% of the daily budget",
  statsLifetime: "\u{1F5C3} All time: ${cost} \xB7 {sessions} sessions",
  statsAgentsHeader: "\u{1F916} Agents",
  statsAgentLine: "{bar} {agent} \u2014 ${cost}",
  statsCsvButton: "\u{1F4C4} CSV",
  statsCsvCaption: "\u{1F4C4} Stats for {period}",
  statsChartButton: "\u{1F4C8} Chart",
  statsChartCaption: "\u{1F4C8} Daily spend for {period} \xB7 peak ${peak}",
  statsHeatButton: "\u{1F552} By hour",
  statsOtherPeriod: "\u{1F4C5} Another period",
  digestHeader: "\u{1F4C5} Daily digest",
  digestLine: "\u2022 {project}: ${cost} \xB7 {sessions} sess.",
  taskSent: "\u{1F4E8} Sent to \u201C{project}\u201D \xB7 {session}",
  taskCreated: "\u{1F195} New session in \u201C{project}\u201D \xB7 {session}",
  taskUnknown: "Unknown project \u201C{project}\u201D. Available: {list}",
  taskNoText: "Usage: /task &lt;project&gt; &lt;text&gt;",
  taskNoProjects: "No projects configured (options.projects).",
  projectsList: "Projects: {list}",
  periodToday: "today",
  periodDay: "24h",
  periodWeek: "7 days",
  periodMonth: "30 days",
  periodAll: "all time",
  // Control panel: persistent keyboard + inline pickers
  menuTitle: "\u2630 <b>Menu</b>",
  menuSummary: "Project: {project} \xB7 Running: {running}\nPick an action below.",
  menuHint: "Control buttons are at the bottom of the chat.",
  menuButton: "\u2630 Menu",
  refreshButton: "\u{1F504} Refresh",
  menuSessions: "\u{1F5C2} Sessions",
  menuReply: "\u270D\uFE0F Reply",
  menuTask: "\u{1F3AF} Task",
  menuNewSession: "\u2795 New session",
  menuLast: "\u{1F4C4} Last reply",
  menuAbort: "\u23F9 Interrupt",
  menuStats: "\u{1F4CA} Stats",
  menuStatus: "\u2139\uFE0F Status",
  menuSettings: "\u2699\uFE0F Settings",
  menuHelp: "\u2753 Help",
  taskPickProject: "\u{1F3AF} Choose a project for the new task:",
  newSessionPickProject: "\u2795 Choose a project for the new session:",
  taskAskText: "Project: {project}\nSend the task text in one message.",
  statsPickPeriod: "\u{1F4CA} Which period?",
  abortConfirm: "\u23F9 Interrupt the running task?\n{session}",
  abortYes: "\u23F9 Interrupt",
  abortedToast: "Interrupted",
  replyAskText: "\u270D\uFE0F {session}\nSend the reply text \u2014 it goes to this session.",
  replyToButton: "\u270D\uFE0F Reply",
  cancelButton: "\u274C Cancel",
  cancelledToast: "Cancelled",
  menuProcessing: "Working\u2026",
  draftExpired: "The selection expired \u2014 open the menu again.",
  sessionsHeader: "\u{1F5C2} Recent sessions",
  sessionsHint: "Tap a session to open its actions: reply or view the last answer.",
  sessionsEmpty: "No sessions yet.",
  sessionsSelected: "\u2705 Selected: {session}\nSend the reply text \u2014 it goes to this session.",
  sessionSelectedToast: "Session selected",
  replySent: "\u{1F4E8} Sent to {session}",
  replyUsage: "Usage: /reply &lt;text&gt;\nTarget: {target}",
  replyTargetLatest: "most recent session",
  replyNoSession: "No sessions found to reply to.",
  commandFailed: "\u26A0\uFE0F Command failed: {error}",
  // Project context
  menuProject: "\u{1F4C1} Project",
  menuSearch: "\u{1F50E} Sessions by name",
  projectPick: "\u{1F4C1} Which project should the menu work with?",
  projectAll: "\u{1F30D} All projects",
  projectSelected: "\u{1F4C1} Project: {project}",
  projectAllSelected: "\u{1F30D} All projects",
  projectHint: "Sessions, stats and last reply now use this project.",
  // Search
  searchAsk: "\u{1F50E} Send part of a session title.",
  searchEmpty: "Nothing found.",
  searchHeader: "\u{1F50E} Search results",
  // Notification settings
  settingsTitle: "\u2699\uFE0F Settings\nNotifications, budget, digest, language and interface.",
  settingsButton: "\u2699\uFE0F Notifications",
  eventPermission: "Permissions",
  eventQuestion: "Questions",
  eventIdle: "Completion",
  eventError: "Errors",
  eventUsage: "Usage",
  toggleOn: "\u2705 {label}",
  toggleOff: "\u2B1C {label}",
  settingsSaved: "Saved",
  budgetLabel: "Budget",
  budgetNone: "off",
  budgetStatus: "{session} per session \xB7 {daily} per day",
  budgetSessionAlert: "\u26A0\uFE0F Session cost ${cost} \u2014 above the ${limit} limit.\n{session}",
  budgetDailyAlert: "\u26A0\uFE0F Today ${cost} \u2014 above the ${limit} daily limit.",
  budgetThresholdAlert: "\u26A0\uFE0F Daily budget is {percent}% used (${cost} of ${limit}).",
  budgetForecastAlert: "\u{1F52E} At the current pace the daily budget will be exceeded: about ${cost} against a ${limit} limit.",
  // Scheduled tasks
  menuScheduled: "\u23F0 Scheduled",
  menuAttach: "\u{1F4CE} Attachments",
  scheduledTitle: "\u23F0 Scheduled tasks",
  scheduledEmpty: "No scheduled tasks.",
  scheduledLine: "\u2022 {when} \u2014 {project}: {text}",
  scheduledCancel: "\u274C Cancel",
  scheduledCancelled: "Scheduled task cancelled.",
  scheduleAsk: "\u23F0 When should this task start?",
  schedule1h: "In 1 hour",
  schedule3h: "In 3 hours",
  scheduleTomorrow: "Tomorrow 9:00",
  scheduleNow: "Now",
  scheduleButton: "\u23F0 Later",
  scheduledAdded: "\u23F0 Scheduled for {when}.",
  scheduledFired: "\u23F0 Starting the scheduled task in {project}\u2026",
  schedulePast: "That time has already passed.",
  scheduleFileNotSupported: "Scheduled tasks run text only \u2014 attachments are not kept.",
  // Task setup (agent/model)
  taskAgent: "Agent: {agent}",
  taskModel: "Model: {model}",
  taskAgentDefault: "default",
  taskAgentPick: "\u{1F916} Agent for the task:",
  taskModelPick: "\u{1F9E0} Model for the task:",
  taskSetupHint: "Send the task text. The buttons change the agent, model or start time.",
  taskAgentNone: "The host reports no agents; the default will be used.",
  taskModelNone: "The host reports no models; the default will be used.",
  taskModelPage: "Page {page}/{pages}",
  modelSearchButton: "\u{1F50D} Search",
  modelSearchAsk: "\u{1F50D} Type part of the model or provider name:",
  modelSearchActive: "Search: {query}",
  modelSearchEmpty: "No models match your search.",
  modelSearchClear: "\u2716 Reset search",
  taskEffort: "Effort: {effort}",
  taskEffortButton: "\u{1F39A} Effort",
  effortPick: "\u{1F39A} Choose the effort level:",
  effortUnavailable: "This model has no effort levels.",
  effortDefault: "default",
  effortOff: "off",
  effortMinimal: "minimal",
  effortLow: "low",
  effortMedium: "medium",
  effortHigh: "high",
  effortXhigh: "extra high",
  effortMax: "max",
  // Completion actions
  viewAnswerButton: "\u{1F4C4} View answer",
  continueButton: "\u25B6\uFE0F Continue",
  doItButton: "\u2705 Do it",
  retryButton: "\u{1F501} Retry",
  diffButton: "\u{1F4C4} Diff",
  patchButton: "\u{1F4E5} .patch",
  patchCaption: "Patch \xB7 {session}",
  fileButton: "\u{1F4CE} File",
  fileCaption: "\u{1F4CE} {name}",
  fileMissing: "This file no longer exists.",
  answerPageLabel: "Page {page}/{total}",
  answerPrev: "\u2B06\uFE0F Older",
  answerNext: "\u2B07\uFE0F Newer",
  answerFileButton: "\u{1F4C4} File",
  answerFileCaption: "\u{1F4C4} Full answer \xB7 {session}",
  answerFileSent: "\u{1F4C4} Answer sent as a file",
  answerCodeCut: "\u2026 {count} more lines \xB7 full answer via \u201C\u{1F4C4} File\u201D",
  diffHeader: "\u{1F4DD} {files} file(s), +{additions} \u2212{deletions}",
  diffEmpty: "No file changes in the last turn.",
  diffPageNote: "Files {from}\u2013{to} of {total}.",
  continuePrompt: "continue",
  doItPrompt: "do it",
  retryEmpty: "No previous prompt found.",
  quickTests: "\u{1F9EA} Tests",
  quickCommit: "\u{1F4E6} Commit",
  quickReview: "\u{1F50D} Review",
  quickTestsPrompt: "Run the project tests, fix any failures you find and report the result briefly.",
  quickCommitPrompt: "Review the current diff and commit the changes with a clear message. Do not push.",
  quickReviewPrompt: "Review the current uncommitted diff. List problems by severity and suggest concrete fixes.",
  // Running tasks and subagents
  runningTitle: "\u{1F3C3} Running now",
  runningEmpty: "Nothing is running right now.",
  runningLine: "\u25B6 {session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  runningChildLine: "\u2514 \u{1F33F} {title} \xB7 {agent} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphanLine: "\u{1F33F} {title} \xB7 {project} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphansHeader: "\u{1F33F} Subagents without a listed parent",
  runningHint: "Tap \u23F9 to stop a task or \u{1F33F} to watch a subagent.",
  subagentsHeader: "\u{1F33F} Subagents",
  subagentsButton: "\u{1F33F} Subagents ({count})",
  subagentsEmpty: "This session has no subagents.",
  subagentCardTitle: "\u{1F33F} Subagent",
  subagentParent: "Parent: {parent}",
  subagentAgent: "Agent: {agent}",
  subagentModel: "Model: {model}",
  subagentStatus: "Status: {status}",
  subagentRunning: "\u25B6 working \xB7 {elapsed}",
  subagentDone: "\u2705 finished",
  subagentStopped: "\u23F9 stopped",
  subagentCost: "\u{1F4B5} ${cost} \xB7 \u2B06\uFE0F {input} \xB7 \u2B07\uFE0F {output}",
  subagentAnswer: "\u{1F4C4} Last answer",
  subagentAbort: "\u23F9 Stop",
  subagentBack: "\u{1F519} To parent",
  subagentBackList: "\u{1F519} To running list",
  subagentGone: "This subagent is no longer available.",
  // Session management
  manageButton: "\u2699\uFE0F More",
  sessionManageTitle: "\u2699\uFE0F {session}\nChoose an action.",
  renameButton: "\u270F\uFE0F Rename",
  renameAsk: "\u270F\uFE0F New title for {session}:",
  renamedToast: "Renamed",
  archiveButton: "\u{1F4E6} Archive",
  unarchiveButton: "\u{1F4C2} Restore",
  archivedToast: "Session archived",
  unarchivedToast: "Session restored",
  compactButton: "\u{1F9F9} Compact",
  compactQueued: "Compaction queued",
  forkButton: "\u{1F33F} Fork",
  forkCreated: "\u{1F33F} Fork created: {session}",
  undoButton: "\u21A9\uFE0F Undo last turn",
  undoConfirm: "\u21A9\uFE0F Undo the last user turn?\n{session}",
  undoDone: "Last turn undone",
  deleteButton: "\u{1F5D1} Delete",
  deleteConfirm: "\u{1F5D1} Delete this session and its sub-sessions?\n{session}",
  deleteDone: "Session deleted",
  confirmYes: "\u2705 Yes",
  mute1h: "\u{1F515} 1 hour",
  mute3h: "\u{1F515} 3 hours",
  muteMorning: "\u{1F515} Until morning",
  unmuteButton: "\u{1F514} Unmute",
  muteToast: "Muted until {until}",
  unmuteToast: "Notifications restored",
  // Menu settings
  settingsBudget: "\u{1F4B0} Budget",
  settingsDigest: "\u{1F558} Digest",
  settingsProgress: "\u23F3 Progress",
  settingsLanguage: "\u{1F310} Language",
  settingsIdle: "\u23F1 Pause",
  settingsTts: "\u{1F50A} Speech",
  settingsTtsTitle: "\u{1F50A} Speech settings",
  settingsBudgetTitle: "\u{1F4B0} Budget limits",
  budgetOff: "Off",
  budgetApplied: "Budget: {session} per session \xB7 {daily} per day",
  digestSettingsTitle: "\u{1F558} Digest time",
  digestApplied: "Digest at {time}",
  progressEnabledToast: "Progress messages on",
  progressDisabledToast: "Progress messages off",
  languageTitle: "\u{1F310} Interface language",
  languageApplied: "Language: {language}",
  idleTitle: "\u23F1 Minimum pause between completion notices",
  idle2m: "2 minutes",
  idle5m: "5 minutes",
  idle15m: "15 minutes",
  idleOff: "No pause",
  idleApplied: "Pause: {value}",
  // Transcript search
  findAsk: "\u{1F50E} Send the text to look for in messages.",
  findHeader: "\u{1F50E} Search results for \u201C{query}\u201D",
  findTranscriptHeader: "\u{1F4AC} Found in messages",
  findButton: "\u{1F4AC} Find in messages",
  // Repeat task
  againButton: "\u{1F501} Repeat last task",
  againEmpty: "No previous task yet.",
  againHeader: "\u{1F501} Repeat this task?",
  againNow: "\u25B6\uFE0F Start now",
  againIn1h: "\u23F0 In an hour",
  // Diagnostics and cost
  diagTitle: "\u{1FA7A} Diagnostics",
  diagButton: "\u{1FA7A} Diagnostics",
  costButton: "\u{1F4B3} Limits",
  diagVersion: "Version: {version}",
  diagPoller: "Poller: pid {pid} \xB7 {state}",
  diagOnline: "owner",
  diagStandby: "standby",
  diagHeartbeat: "Heartbeat: {age} ago",
  diagNoHeartbeat: "Heartbeat: missing",
  diagPoll: "Last poll: {age} ago",
  diagUpdates: "Last update: {age} ago",
  diagTelegram: "Telegram API: {ms} ms",
  diagPending: "Pending: {perms} permissions \xB7 {forms} questions",
  diagEvents: "Events: {list}",
  diagMutes: "Active mutes: {count}",
  diagState: "State: {dir}",
  costTitle: "\u{1F4B5} Cost",
  costToday: "Today: ${cost} \xB7 {sessions} sessions",
  costWeek: "7 days: ${cost} \xB7 {sessions} sessions",
  costBudget: "Limit: ${session} per session \xB7 ${daily} per day",
  costLeft: "Left today: ${left} ({percent}%)",
  costNoBudget: "No budget limit set.",
  // Session card and chat settings
  sessionCard: "\u{1F916} {session}\n{project} \xB7 {cost}\n{id}",
  archivedLabel: "\u{1F4E6} Archived",
  cardMuted: "\u{1F515} Muted until {until}",
  muteProjectButton: "\u{1F515} Project 3h",
  settingsNotify: "\u{1F514} Notifications",
  backButton: "\u{1F519} Back",
  budgetCurrent: "Now: ${session} per session \xB7 ${daily} per day",
  // Session controls: model, agent, context, export, git, files
  sessionControls: "\u{1F6E0} Controls",
  controlsTitle: "\u{1F6E0} {session}",
  controlsModelLine: "\u{1F9E0} Model: {model}",
  controlsEffortLine: "\u{1F39A} Effort: {effort}",
  controlsAgentLine: "\u{1F916} Agent: {agent}",
  controlsContextLine: "\u{1F4CA} Context: ~{used} / {limit} tokens ({percent}%)",
  controlsContextOnly: "\u{1F4CA} Context: ~{used} tokens \xB7 {messages} messages",
  controlsContextNone: "\u{1F4CA} Context: no data",
  controlsAutoHint: "Auto-compact: {value}",
  controlsModelButton: "\u{1F9E0} Model",
  controlsEffortButton: "\u{1F39A} Effort",
  controlsAgentButton: "\u{1F916} Agent",
  controlsExportButton: "\u{1F4C4} Transcript",
  controlsGitButton: "\u{1F33F} Git",
  controlsFilesButton: "\u{1F4C2} Files",
  modelPickerTitle: "\u{1F9E0} Model \xB7 {session}",
  modelPickerHint: "The new model applies from the next message.",
  modelNone: "The host reports no models.",
  modelApplied: "Model: {name}",
  modelFailed: "Could not switch the model: {error}",
  agentPickerTitle: "\u{1F916} Agent \xB7 {session}",
  agentNone: "The host reports no agents.",
  agentApplied: "Agent: {name}",
  agentFailed: "Could not switch the agent: {error}",
  exportCaption: "\u{1F4C4} Transcript \xB7 {session}",
  exportEmpty: "The transcript is empty.",
  exportFailed: "Could not build the transcript.",
  exportLinkCaption: "\u{1F4C4} {name}",
  gitTitle: "\u{1F33F} Git \xB7 {project}",
  gitBranchLine: "Branch: {branch}",
  gitTrackingAhead: "\u2191{ahead}",
  gitTrackingBehind: "\u2193{behind}",
  gitLastCommit: "Last commit: {commit}",
  gitClean: "Working tree is clean.",
  gitChanged: "Changed files: {count}",
  gitMoreFiles: "\u2026and {count} more",
  gitDiffStat: "\u0394 {stat}",
  gitCommitButton: "\u2705 Commit",
  gitPushButton: "\u2B06\uFE0F Push",
  gitAskMessage: "\u270D\uFE0F Send the commit message for {project}.",
  gitCommitted: "\u2705 Committed",
  gitCommitFailed: "Commit failed: {error}",
  gitNothing: "Nothing to commit.",
  gitPushConfirm: "\u2B06\uFE0F Push to the remote?",
  gitPushed: "\u2B06\uFE0F Pushed",
  gitPushFailed: "Push failed: {error}",
  gitNoRepo: "This project is not a git repository.",
  worktreesButton: "\u{1F333} Worktrees",
  worktreesTitle: "\u{1F333} <b>Worktrees \xB7 {project}</b>",
  worktreesMain: "\u{1F332} main",
  worktreesCurrent: "\u{1F4CD} current",
  worktreesDirty: "\u270F\uFE0F {count}",
  worktreesLocked: "\u{1F512} locked",
  worktreesPrunable: "\u26A0\uFE0F missing",
  worktreesHint: "Tap a worktree to open it or start a task there.",
  worktreesMore: "\u2026 and {count} more",
  worktreeDetached: "detached {head}",
  worktreeCardTitle: "\u{1F333} <b>{branch}</b>",
  worktreePathLine: "\u{1F4C1} <code>{path}</code>",
  worktreeHeadLine: "\u{1F516} HEAD: <code>{head}</code>",
  worktreeMainBadge: "\u{1F332} Main worktree",
  worktreeCurrentBadge: "\u{1F4CD} Current project",
  worktreeLockedLine: "\u{1F512} Locked{reason}",
  worktreePrunableLine: "\u26A0\uFE0F Folder is missing \u2014 prune the record",
  worktreeTaskButton: "\u{1F195} Task here",
  worktreeRemoveButton: "\u{1F5D1} Remove",
  worktreeRemoveConfirm: "\u{1F5D1} Remove worktree <b>{name}</b>? Uncommitted changes will prevent removal.",
  worktreeRemoved: "\u{1F5D1} Worktree removed.",
  worktreeRemoveFailed: "Could not remove worktree: {error}",
  worktreeNewButton: "\u2795 New worktree",
  worktreeAskBranch: "\u{1F33F} Send a branch name for the new worktree of <b>{project}</b> \u2014 it will be created next to the project.",
  worktreeBadBranch: "{name} is not a valid branch name.",
  worktreePathExists: "A folder already exists at <code>{path}</code>.",
  worktreeCreated: "\u{1F333} Worktree created: <b>{branch}</b> \xB7 <code>{path}</code>",
  worktreeCreateFailed: "Could not create worktree: {error}",
  worktreeTaskAsk: "\u270D\uFE0F Send the task for <b>{project}</b> \xB7 <code>{branch}</code>.",
  worktreePruneButton: "\u{1F9F9} Prune missing",
  worktreePruned: "\u{1F9F9} Stale worktree records removed.",
  worktreePruneFailed: "Prune failed: {error}",
  filesTitle: "\u{1F4C2} {project}",
  filesHint: "Tap a folder to open it, or a file to download it (up to 20 MB).",
  filesEmpty: "The folder is empty.",
  filesUpButton: "\u2B06\uFE0F Up",
  filesTooBig: "File is too large (max 20 MB).",
  filesGone: "The file is no longer there.",
  filesUnsafe: "Path is outside the project folder.",
  settingsQuiet: "\u{1F319} Quiet hours",
  quietTitle: "\u{1F319} Quiet hours",
  quietHint: "Lifecycle notices stay silent inside the window. Permissions and questions always come through.",
  quietOff: "Off",
  quietPresetNight: "22:00\u201308:00",
  quietPresetLate: "23:00\u201307:00",
  quietPresetMidnight: "00:00\u201307:00",
  quietApplied: "Quiet hours: {range}",
  quietOffToast: "Quiet hours off",
  settingsContext: "\u{1F9E0} Context",
  contextTitle: "\u{1F9E0} Auto-compaction",
  contextHint: "Compact the history automatically before a message when the estimated context load crosses the threshold.",
  contextOff: "Off",
  contextApplied: "Auto-compact at {percent}%",
  ttsDigestToggle: "\u{1F50A} Speak the digest",
  ttsDigestEnabled: "Digest speech on",
  ttsDigestDisabled: "Digest speech off",
  scheduleRepeatButton: "\u{1F501} Repeat",
  scheduleRepeatTitle: "\u{1F501} Repeat \xB7 {text}",
  scheduleRepeatHint: "The task re-queues itself after every run.",
  scheduleRepeatOffLabel: "\u26D4 No repeat",
  scheduleRepeatHourlyLabel: "\u{1F501} Every hour",
  scheduleRepeatDailyLabel: "\u{1F305} Daily 09:00",
  scheduleRepeatOffToast: "Repeat off",
  scheduleRepeatHourlyToast: "Repeats every hour",
  scheduleRepeatDailyToast: "Repeats daily at 09:00",
  scheduleRepeatLine: "\u{1F501} {value}",
  scheduleRepeatsHourly: "every hour",
  scheduleRepeatsDaily: "daily 09:00",
  // Attachments
  attachHint: "To send a file, pick a session first (\u270D\uFE0F Reply) or reply to a notification.",
  attachOnlyPrompt: "\u{1F4CE} Attached file",
  attachTooBig: "File is too large (Telegram bots can download up to 20 MB).",
  attachFailed: "Could not download the file from Telegram.",
  voiceUnsupported: "Voice messages are not supported \u2014 send text or a file.",
  attachSent: "\u{1F4CE} File sent to {session}",
  attachHelp: [
    "\u{1F4CE} <b>Photos, videos, voice and files for the agent</b>",
    "1. Just send a photo, video, voice message or document \u2014 it goes to the selected or latest active session.",
    "2. If there are no sessions yet, the bot starts a new task in the selected project and attaches the file to it.",
    "3. Reply to a notification or tap \u270D\uFE0F Reply on a session to target that exact session.",
    "4. Several photos/videos at once come as one album task; a caption becomes the prompt.",
    "5. Voice messages are transcribed to text before they reach the agent.",
    "Limits: up to 20 MB. Audio/video understanding depends on the model; if the host rejects the file, send text or a photo instead."
  ].join("\n"),
  attachVoicePrompt: "\u{1F3A4} Voice message attached. If you can read audio, transcribe it and answer; otherwise tell me you cannot hear it and ask for text.",
  attachVideoPrompt: "\u{1F3AC} Video attached. If you can watch video, describe what matters and answer; otherwise tell me you cannot view it and ask for text.",
  attachRejected: "\u26A0\uFE0F The host did not accept this attachment \u2014 the selected model probably cannot read audio/video. Send the content as text or a photo.",
  artifactsCaption: "\u{1F4CE} {name}",
  filesButton: "\u{1F4CE} Files",
  artifactsEmpty: "The last answer has no files.",
  attachAlbumPrompt: "\u{1F4CE} Album: {count} files",
  transcriptLabel: "\u{1F3A4} Transcript:",
  speakButton: "\u{1F50A} Speak",
  ttsCaption: "\u{1F50A} Spoken answer",
  ttsPreparing: "Synthesizing speech\u2026",
  ttsEmpty: "The last answer has no text to speak.",
  ttsFailed: "Could not synthesize speech. Check the voice settings.",
  ttsDisabled: "Speech is off \u2014 enable it in Settings \u2192 Speech.",
  ttsEnabledToast: "Speech enabled",
  ttsDisabledToast: "Speech disabled",
  ttsAutoOn: "Auto-speech on",
  ttsAutoOff: "Auto-speech off",
  ttsVoiceApplied: "Voice: {voice}",
  ttsHint: "Tap \u201C\u{1F50A} Speak\u201D under an answer, or enable auto-speech. Backend: neural Piper (offline, MP3), Edge TTS as fallback; no ffmpeg.",
  // Live progress
  progressTitle: "\u23F3 Working\u2026",
  progressLine: "{session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  progressSubagents: "\u{1F33F} Subagents: {count} \xB7 ${cost}",
  // Rich digest
  digestWeeklyHeader: "\u{1F4C5} Weekly summary",
  digestComparedMore: "\u25B2 {percent}% vs the previous period",
  digestComparedLess: "\u25BC {percent}% vs the previous period",
  digestNoPrev: "no previous data",
  digestTopHeader: "Top sessions:",
  digestTopLine: "\u2022 {project}: {title} \u2014 ${cost}",
  // Multi-select questions
  questionDone: "\u2705 Done",
  questionSelected: "{count} selected",
  questionNeedOne: "Select at least one option.",
  questionTooMany: "Too many options selected.",
  questionToggleHint: "Tap options to toggle, then Done.",
  // Delivery mode to a running session
  settingsDelivery: "\u{1F4E8} Send mode",
  deliveryTitle: "\u{1F4E8} Sending to a running session",
  deliverySteer: "\u26A1 Steer (interrupt now)",
  deliveryQueue: "\u{1F550} Queue (after current turn)",
  deliverySteerShort: "Steer",
  deliveryQueueShort: "Queue",
  deliveryHint: "Applies to messages sent to an already-running session. Steer delivers at the next model call; queue waits for the current turn to finish.",
  deliverySteerSaved: "Mode: steer",
  deliveryQueueSaved: "Mode: queue",
  // Saved task templates
  menuTemplates: "\u{1F4CB} Templates",
  commandTemplates: "Saved task templates",
  templateSaveButton: "\u{1F4BE} Save as template",
  templateAskName: "Send a name for this template.",
  templateSaved: "Template saved: {name}",
  templatesTitle: "\u{1F4CB} Saved templates",
  templatesEmpty: "No saved templates yet. Create a task and tap \u201CSave as template\u201D on its confirmation.",
  templateCardTitle: "\u{1F4CB} {name}",
  templateRunNow: "\u25B6\uFE0F Run now",
  templateIn1h: "\u23F0 In an hour",
  templateDelete: "\u{1F5D1} Delete",
  templateDeleted: "Template deleted",
  templateListButton: "\u{1F4CB} All templates",
  scheduledPage: "Page {page}/{pages}",
  scheduleRunNow: "\u25B6\uFE0F Run now",
  scheduleSnooze1h: "\u23F0 +1 hour",
  scheduleSnoozed: "Postponed by 1 hour",
  templateRenameButton: "\u270F\uFE0F Rename",
  templateAskRename: "Send a new name for {name}.",
  templateRenamed: "Template renamed: {name}",
  menuDigest: "\u{1F4CA} Digest",
  commandDigest: "Cost digest (day or week)",
  digestDayButton: "\u{1F4C5} Today",
  digestWeekButton: "\u{1F5D3} Week",
  scheduleSnooze3h: "\u23F0 +3 hours",
  scheduleSnoozeTomorrow: "\u{1F305} Tomorrow 09:00",
  scheduleSnoozed3h: "Postponed by 3 hours",
  scheduleSnoozedTomorrow: "Postponed until tomorrow 09:00",
  scheduleEditButton: "\u270F\uFE0F Edit text",
  scheduleEditAsk: "\u270F\uFE0F Send the new task text.",
  templateEditButton: "\u270F\uFE0F Edit text",
  templateAskEdit: "Send new text for template {name}.",
  digestYesterdayHeader: "\u{1F4C5} Yesterday's digest",
  digestYesterdayButton: "\u23EA Yesterday",
  templateTomorrow: "\u{1F305} Tomorrow 09:00"
};

// src2/i18n/it.ts
var it = {
  // Intestazioni ed etichette
  permission: "\u{1F510} Richiesta di permesso",
  question: "\u2753 Domanda",
  completed: "\u2705 Task completato",
  failed: "\u274C Task fallito",
  cancelled: "\u23F9 Task annullato",
  project: "Progetto",
  session: "Sessione",
  eventsLabel: "Eventi",
  ignoreLabel: "Ignorati",
  ignoreTitles: "titoli",
  ignoreAgents: "agenti",
  ignoreNone: "nessuno",
  empty: "(nessun dettaglio)",
  // Bottoni ed esiti dei permessi
  answerOnce: "Consenti una volta",
  answerAlways: "Consenti sempre",
  answerReject: "Rifiuta",
  doneAllowed: "\u2705 Consentito ({decision})",
  doneRejected: "\u{1F6AB} Rifiutato",
  doneCancelled: "\u23F9 Annullato",
  decisionOnce: "una volta",
  decisionAlways: "sempre",
  decisionReject: "rifiutato",
  // Bottoni ed esiti delle domande
  doneAnswered: "\u2705 Risposto da Telegram",
  doneAnsweredElsewhere: "\u2705 Risposto in OpenCode",
  doneSkipped: "\u23F9 Saltato da Telegram",
  questionSkip: "\u23F9 Salta",
  answeredInTerminal: "Gi\xE0 risposto (terminale)",
  expiredOrStale: "Scaduto o gi\xE0 risposto altrove",
  // Fallback nel terminale
  answerInTerminal: "\u2328\uFE0F Rispondi nel terminale \u2014 questo tipo di domanda non ha bottoni.",
  permissionAnswerInTerminal: "\u2328\uFE0F Rispondi nel terminale \u2014 la risposta con tap non \xE8 disponibile per questa notifica.",
  replyFailedRetry: "Invio non riuscito \u2014 tocca di nuovo o rispondi nel terminale.",
  answerNotTappable: "\u2328\uFE0F Questa risposta non pu\xF2 essere inviata con un tap \u2014 rispondi nel terminale.",
  answerWithButtons: "\u{1F446} Rispondi qui sotto \u2014 un tap lo invia all'agente. Niente viene mai inviato da solo.",
  // Comandi del bot
  start: [
    "\u{1F916} <b>opencode-telegram-notify</b> \xE8 online.",
    "Chat ID: <code>{chatId}</code>",
    "Riceverai notifiche per permessi, domande e ciclo di vita dei task.",
    "I bottoni dei permessi sono tap-only: nessuna approvazione automatica."
  ].join("\n"),
  help: [
    "\u{1F916} <b>Cosa sa fare questo bot</b>",
    "Porta in Telegram richieste di permesso, domande e eventi dei task, e rimanda all'agente task, risposte e file.",
    "",
    "<b>Notifiche</b>",
    "/start \u2014 connessione + chat id",
    "/stop \u2014 silenzia questa chat",
    "/status \u2014 stato del plugin e limiti",
    "/settings \u2014 notifiche, budget, digest, lingua",
    "/diag \u2014 perch\xE9 le notifiche non arrivano",
    "",
    "<b>Menu</b>",
    "Il pulsante \xAB\u2630 Menu\xBB apre tutte le schermate; l'elenco comandi offre le stesse azioni."
  ].join("\n"),
  shuttingDone: "\u{1F515} Chat silenziata. Premi /start per riattivare.",
  statusOnline: "\u{1F7E2} Plugin attivo",
  statusInteractive: "\u{1F518} Bottoni: attivi",
  statusStandby: "\u{1F4A4} Bottoni: standby (un'altra istanza sta facendo polling)",
  statusActive: "\u{1F514} Notifiche attive",
  statusSilenced: "\u{1F515} Silenziato (usa /start)",
  statusTitle: "\u{1FA7A} <b>Stato del bot</b>",
  statusUpdated: "\u{1F552} Aggiornato: {time}",
  statusRefreshed: "Stato aggiornato",
  liveTitle: "\u{1F4CC} <b>Stato live</b>",
  liveRunning: "\u{1F7E2} In corso: {count}{subs}",
  liveIdle: "\u{1F634} Tutto tranquillo",
  liveMore: "\u2026 e altri {count}",
  liveWaiting: "\u23F8 In attesa: \u{1F510} {permissions} \xB7 \u2753 {questions}",
  liveToday: "\u{1F4B8} Oggi: {cost} \xB7 {sessions} sessioni",
  liveLastOk: "\u2705 Ultima: {title} \xB7 {time}",
  liveLastFail: "\u274C Ultima: {title} \xB7 {time}",
  liveUpdated: "\u{1F552} Aggiornato: {time}",
  liveButtonPin: "\u{1F4CC} Fissa stato",
  liveButtonUnpin: "\u{1F4CD} Rimuovi",
  liveEnabled: "\u{1F4CC} Lo stato live \xE8 fissato e si aggiorna da solo.",
  liveDisabled: "\u{1F4CD} Stato live rimosso.",
  liveFailed: "Impossibile fissare lo stato live: {error}",
  commandLive: "Stato live fissato",
  commandStart: "Connetti + chat id",
  commandStatus: "Stato del plugin",
  commandSetup: "Config da copiare",
  commandStop: "Silenzia fino a /start",
  commandHelp: "Cosa fa questo bot",
  commandMenu: "Pulsanti di controllo",
  envVars: "Variabili d'ambiente:",
  // Etichette di utilizzo e errore
  usageLabel: "\u26A1",
  usageIn: "in",
  usageOut: "out",
  limitFree: "\u26D4 Limite utilizzo gratuito raggiunto",
  limitQuota: "\u26D4 Quota provider raggiunta",
  limitRate: "\u26D4 Rate limit raggiunto",
  limitBudget: "\u26D4 Budget del workspace raggiunto",
  limitModelBudget: "\u26D4 Budget del modello raggiunto",
  // Tasks, transcripts and stats (English fallback)
  commandTask: "Task to a project",
  commandSessions: "Sessions list",
  commandReply: "Reply to a session",
  commandLast: "Last reply",
  commandAbort: "Interrupt task",
  commandRunning: "Running tasks and subagents",
  commandStats: "Usage stats",
  commandFind: "Search inside messages",
  commandAgain: "Repeat the last task",
  commandCost: "Spend and limits",
  commandScheduled: "Attivit\xE0 programmate",
  commandAttach: "Come inviare foto, video e vocali",
  commandDiag: "Diagnostics",
  commandSettings: "Settings",
  commandCommands: "Comandi del progetto",
  commandSkills: "Skill del progetto",
  commandGithub: "Issue e PR di GitHub",
  commandWorktrees: "Worktree git",
  commandsButton: "\u26A1 Comandi",
  skillsButton: "\u{1F9E9} Skill",
  githubButton: "\u{1F419} GitHub",
  commandsTitle: "\u26A1 Comandi \xB7 {session}",
  commandsHint: "Tocca un comando per eseguirlo in questa sessione; \u2328\uFE0F passa gli argomenti.",
  commandsEmpty: "Nessun comando personalizzato in questo progetto.",
  commandsAskArgs: "Invia gli argomenti per {name} in un unico messaggio.",
  commandsStarted: "\u26A1 Comando {name} avviato in {session}.",
  commandsTabSkills: "\u{1F9E9} Skill",
  commandsTabCommands: "\u26A1 Comandi",
  commandsNoSession: "Nessuna sessione per eseguire il comando. Crea un task o scegli una sessione.",
  skillsTitle: "\u{1F9E9} Skill \xB7 {session}",
  skillsHint: "Tocca una skill per eseguirla in questa sessione; \u2328\uFE0F passa gli argomenti.",
  skillsEmpty: "Nessuna skill in questo progetto.",
  skillsStarted: "\u{1F9E9} Skill {name} avviata in {session}.",
  githubTitle: "\u{1F419} <b>{repo}</b>",
  githubStats: "\u2B50 {stars} \xB7 \u{1F41B} aperte: {issues}{lock}",
  githubOpenLink: "Apri su GitHub",
  githubIssuesTitle: "\u{1F41B} Issue aperte",
  githubPullsTitle: "\u{1F500} Pull request aperte",
  githubNoIssues: "Nessuna issue aperta.",
  githubNoPulls: "Nessuna pull request aperta.",
  githubIssueButton: "\u{1F41B} Issue",
  githubPullsButton: "\u{1F500} PR",
  githubRefreshButton: "\u{1F504} Aggiorna",
  githubNoRepo: "Il progetto non ha un origin GitHub. Imposta options.github.repo nella configurazione del plugin.",
  githubFailed: "GitHub non disponibile: {error}",
  githubTakeButton: "\u25B6\uFE0F Prendi in carico",
  githubTakeAsk: "Prendo in carico l'issue #{number}\u2026",
  githubTakePrompt: "Prendi in carico la GitHub issue #{number}: {title}\n{url}\n\n{body}\n\nStudia prima il progetto, poi proponi un piano e applica le modifiche.",
  helpTasks: [
    "<b>Task e sessioni</b>",
    "/task &lt;project&gt; &lt;text&gt; \u2014 invia un task a un progetto",
    "/sessions [project] \u2014 scegli una sessione a cui rispondere",
    "/reply &lt;text&gt; \u2014 rispondi alla sessione scelta/ultima",
    "/last [project] \u2014 ultima risposta di una sessione",
    "/again \u2014 ripeti l'ultimo task",
    "/templates \u2014 template di task salvati: esegui, pianifica, modifica, elimina",
    "/abort [project] \u2014 interrompi il task in corso",
    "/running \u2014 task attivi e relativi subagent",
    "/scheduled \u2014 attivit\xE0 programmate e annullamento",
    "",
    "<b>Statistiche e ricerca</b>",
    "/stats [today|24h|week|month|all] \u2014 costo e token",
    "/cost \u2014 spesa e limiti",
    "/digest [week|ieri] \u2014 digest di spesa per oggi, ieri o la settimana",
    "/find &lt;text&gt; \u2014 cerca nei messaggi",
    "",
    "<b>File</b>",
    "/attach \u2014 come inviare foto, video, vocali e documenti",
    "Scegli prima una sessione, poi invia foto/video/vocale/documento (max 20 MB): la didascalia diventa il testo del prompt.",
    "Pi\xF9 foto o video insieme arrivano come un'unica attivit\xE0 album; i vocali vengono trascritti in testo.",
    "I video richiedono un modello che li comprenda; altrimenti l'host rifiuta il file.",
    "",
    "<b>Strumenti del progetto</b>",
    "/commands \u2014 comandi personalizzati del progetto",
    "/skills \u2014 skill del progetto",
    "/github \u2014 issue e pull request da GitHub",
    "/worktrees \u2014 worktree git: elenco, creazione, rimozione, attivit\xE0",
    "/live \u2014 fissa uno stato live che si aggiorna da solo",
    "",
    "<b>Servizio</b>",
    "/menu \u2014 tutte le azioni come pulsanti",
    "/setup \u2014 config pronta da copiare",
    "/help \u2014 questo riferimento"
  ].join("\n"),
  lastHeader: "\u{1F4C4} Last reply \xB7 {session}",
  lastPick: "\u{1F4C4} Ultima risposta di quale sessione?",
  backToSessions: "\u{1F519} Sessioni",
  lastEmpty: "No assistant replies in this session yet.",
  lastNoSession: "No session found for this project.",
  aborted: "\u23F9 Interrupted \xB7 {session}",
  abortNothing: "Nothing to interrupt \u2014 no active task.",
  statsHeader: "\u{1F4CA} Usage \xB7 {period}",
  statsEmpty: "No data for this period.",
  statsTotals: "\u{1F4AC} {sessions} sessions \xB7 \u{1F4B5} ${cost} \xB7 \u23F1 ${avg} per session",
  statsTokens: "\u2B06\uFE0F {input} in \xB7 \u2B07\uFE0F {output} out",
  statsCache: "\u267B\uFE0F {cache} read from cache",
  statsTrendMore: "\u{1F4C8} {percent}% more than the previous period",
  statsTrendLess: "\u{1F4C9} {percent}% less than the previous period",
  statsTrendFlat: "\u2796 about the same as the previous period",
  statsNoPrev: "First period \u2014 nothing to compare with",
  statsBudgetLeft: "\u{1F4B0} Budget: ${spent} spent of ${limit} \xB7 {percent}%",
  statsProjectsHeader: "\u{1F4C1} Projects",
  statsProjectLine: "{bar} {project} \u2014 ${cost} \xB7 {sessions} sessions{trend}",
  statsModelsHeader: "\u{1F9E0} Models",
  statsModelLine: "{bar} {model} \u2014 ${cost}",
  statsTopHeader: "\u{1F4B8} Most expensive sessions",
  statsTopLine: "{project}: {title} \u2014 ${cost}",
  statsDurations: "\u23F1 Average session {avg} \xB7 median {median}",
  statsLong: "\u{1F422} Sessions longer than 1 h: {count}",
  statsSpark: "\u{1F4C5} By day: {bars} \xB7 peak ${peak}",
  statsHeat: "\u{1F552} By hour: {bars} \xB7 peak {hour} \xB7 ${cost} \xB7 {sessions} sess.",
  statsHeatHeader: "\u{1F552} Activity by hour \xB7 {period}",
  statsHeatRow: "{range} {bars}",
  statsHeatPeak: "Peak: {hour} \xB7 ${cost} \xB7 {sessions} sess.",
  statsForecast: "\u{1F52E} Heading for about ${cost} today",
  statsForecastBudget: "\u{1F52E} Heading for about ${cost} \u2014 {percent}% of the daily budget",
  statsLifetime: "\u{1F5C3} All time: ${cost} \xB7 {sessions} sessions",
  statsAgentsHeader: "\u{1F916} Agents",
  statsAgentLine: "{bar} {agent} \u2014 ${cost}",
  statsCsvButton: "\u{1F4C4} CSV",
  statsCsvCaption: "\u{1F4C4} Stats for {period}",
  statsChartButton: "\u{1F4C8} Chart",
  statsChartCaption: "\u{1F4C8} Daily spend for {period} \xB7 peak ${peak}",
  statsHeatButton: "\u{1F552} By hour",
  statsOtherPeriod: "\u{1F4C5} Altro periodo",
  digestHeader: "\u{1F4C5} Daily digest",
  digestLine: "\u2022 {project}: ${cost} \xB7 {sessions} sess.",
  taskSent: "\u{1F4E8} Sent to \u201C{project}\u201D \xB7 {session}",
  taskCreated: "\u{1F195} New session \xB7 {session}",
  taskUnknown: "Unknown project \u201C{project}\u201D. Available: {list}",
  taskNoText: "Usage: /task &lt;project&gt; &lt;text&gt;",
  taskNoProjects: "No projects configured (options.projects).",
  projectsList: "Progetti: {list}",
  periodToday: "today",
  periodDay: "24h",
  periodWeek: "7 days",
  periodMonth: "30 days",
  periodAll: "all time",
  menuTitle: "\u2630 <b>Menu</b>",
  menuSummary: "Progetto: {project} \xB7 In corso: {running}\nScegli un'azione.",
  menuHint: "Control buttons are at the bottom of the chat.",
  menuButton: "\u2630 Menu",
  refreshButton: "\u{1F504} Aggiorna",
  menuSessions: "\u{1F5C2} Sessions",
  menuReply: "\u270D\uFE0F Reply",
  menuTask: "\u{1F3AF} Task",
  menuNewSession: "\u2795 Nuova sessione",
  menuLast: "\u{1F4C4} Last reply",
  menuAbort: "\u23F9 Interrupt",
  menuStats: "\u{1F4CA} Stats",
  menuStatus: "\u2139\uFE0F Stato",
  menuSettings: "\u2699\uFE0F Impostazioni",
  menuHelp: "\u2753 Help",
  taskPickProject: "\u{1F3AF} Choose a project for the new task:",
  newSessionPickProject: "\u2795 Scegli un progetto per la nuova sessione:",
  taskAskText: "Project: {project}\nSend the task text in one message.",
  statsPickPeriod: "\u{1F4CA} Which period?",
  abortConfirm: "\u23F9 Interrupt the running task?\n{session}",
  abortYes: "\u23F9 Interrupt",
  abortedToast: "Interrupted",
  replyAskText: "\u270D\uFE0F {session}\nSend the reply text \u2014 it goes to this session.",
  replyToButton: "\u270D\uFE0F Reply",
  cancelButton: "\u274C Cancel",
  cancelledToast: "Cancelled",
  menuProcessing: "Working\u2026",
  draftExpired: "The selection expired \u2014 open the menu again.",
  sessionsHeader: "\u{1F5C2} Recent sessions",
  sessionsHint: "Tocca una sessione per aprire le azioni: rispondi o vedi l'ultima risposta.",
  sessionsEmpty: "No sessions yet.",
  sessionsSelected: "\u2705 Selected: {session}\nSend the reply text \u2014 it goes to this session.",
  sessionSelectedToast: "Session selected",
  replySent: "\u{1F4E8} Sent to {session}",
  replyUsage: "Usage: /reply &lt;text&gt;\nTarget: {target}",
  replyTargetLatest: "most recent session",
  replyNoSession: "No sessions found to reply to.",
  commandFailed: "\u26A0\uFE0F Command failed: {error}",
  // Contesto del progetto
  menuProject: "\u{1F4C1} Progetto",
  menuSearch: "\u{1F50E} Sessioni per nome",
  projectPick: "\u{1F4C1} Con quale progetto deve lavorare il menu?",
  projectAll: "\u{1F30D} Tutti i progetti",
  projectSelected: "\u{1F4C1} Progetto: {project}",
  projectAllSelected: "\u{1F30D} Tutti i progetti",
  projectHint: "Sessioni, statistiche e ultima risposta ora usano questo progetto.",
  // Ricerca
  searchAsk: "\u{1F50E} Invia una parte del titolo della sessione.",
  searchEmpty: "Nessun risultato.",
  searchHeader: "\u{1F50E} Risultati",
  // Impostazioni notifiche
  settingsTitle: "\u2699\uFE0F Impostazioni\nNotifiche, budget, riepilogo, lingua e interfaccia.",
  settingsButton: "\u2699\uFE0F Notifiche",
  eventPermission: "Permessi",
  eventQuestion: "Domande",
  eventIdle: "Completamento",
  eventError: "Errori",
  eventUsage: "Consumo",
  toggleOn: "\u2705 {label}",
  toggleOff: "\u2B1C {label}",
  settingsSaved: "Salvato",
  budgetLabel: "Budget",
  budgetNone: "off",
  budgetStatus: "{session} per sessione \xB7 {daily} al giorno",
  budgetSessionAlert: "\u26A0\uFE0F La sessione \xE8 costata ${cost} \u2014 sopra il limite di ${limit}.\n{session}",
  budgetDailyAlert: "\u26A0\uFE0F Oggi ${cost} \u2014 sopra il limite giornaliero di ${limit}.",
  budgetThresholdAlert: "\u26A0\uFE0F Daily budget is {percent}% used (${cost} of ${limit}).",
  budgetForecastAlert: "\u{1F52E} At the current pace the daily budget will be exceeded: about ${cost} against a ${limit} limit.",
  // Attività programmate
  menuScheduled: "\u23F0 Programmate",
  menuAttach: "\u{1F4CE} Allegati",
  scheduledTitle: "\u23F0 Attivit\xE0 programmate",
  scheduledEmpty: "Nessuna attivit\xE0 programmata.",
  scheduledLine: "\u2022 {when} \u2014 {project}: {text}",
  scheduledCancel: "\u274C Annulla",
  scheduledCancelled: "Attivit\xE0 programmata annullata.",
  scheduleAsk: "\u23F0 Quando deve partire l'attivit\xE0?",
  schedule1h: "Tra 1 ora",
  schedule3h: "Tra 3 ore",
  scheduleTomorrow: "Domani alle 9:00",
  scheduleNow: "Adesso",
  scheduleButton: "\u23F0 Pi\xF9 tardi",
  scheduledAdded: "\u23F0 Programmata per {when}.",
  scheduledFired: "\u23F0 Avvio l'attivit\xE0 programmata in \xAB{project}\xBB\u2026",
  schedulePast: "Quell'orario \xE8 gi\xE0 passato.",
  scheduleFileNotSupported: "Le attivit\xE0 programmate eseguono solo testo \u2014 gli allegati non vengono conservati.",
  // Impostazione attività (agente/modello)
  taskAgent: "Agente: {agent}",
  taskModel: "Modello: {model}",
  taskAgentDefault: "predefinito",
  taskAgentPick: "\u{1F916} Agente per l'attivit\xE0:",
  taskModelPick: "\u{1F9E0} Modello per l'attivit\xE0:",
  taskSetupHint: "Invia il testo dell'attivit\xE0. I pulsanti cambiano agente, modello o orario.",
  taskAgentNone: "L'host non riporta agenti; verr\xE0 usato quello predefinito.",
  taskModelNone: "L'host non riporta modelli; verr\xE0 usato quello predefinito.",
  taskModelPage: "Pagina {page}/{pages}",
  modelSearchButton: "\u{1F50D} Cerca",
  modelSearchAsk: "\u{1F50D} Scrivi parte del nome del modello o del provider:",
  modelSearchActive: "Ricerca: {query}",
  modelSearchEmpty: "Nessun modello corrisponde alla ricerca.",
  modelSearchClear: "\u2716 Azzera ricerca",
  taskEffort: "Impegno: {effort}",
  taskEffortButton: "\u{1F39A} Impegno",
  effortPick: "\u{1F39A} Scegli il livello di impegno:",
  effortUnavailable: "Questo modello non ha livelli di impegno.",
  effortDefault: "predefinito",
  effortOff: "disattivato",
  effortMinimal: "minimo",
  effortLow: "basso",
  effortMedium: "medio",
  effortHigh: "alto",
  effortXhigh: "molto alto",
  effortMax: "massimo",
  // Azioni sul completamento
  viewAnswerButton: "\u{1F4C4} View answer",
  continueButton: "\u25B6\uFE0F Continua",
  doItButton: "\u2705 Fallo",
  retryButton: "\u{1F501} Ripeti",
  diffButton: "\u{1F4C4} Diff",
  patchButton: "\u{1F4E5} .patch",
  patchCaption: "Patch \xB7 {session}",
  fileButton: "\u{1F4CE} File",
  fileCaption: "\u{1F4CE} {name}",
  fileMissing: "This file no longer exists.",
  answerPageLabel: "Page {page}/{total}",
  answerPrev: "\u2B06\uFE0F Older",
  answerNext: "\u2B07\uFE0F Newer",
  answerFileButton: "\u{1F4C4} File",
  answerFileCaption: "\u{1F4C4} Full answer \xB7 {session}",
  answerFileSent: "\u{1F4C4} Answer sent as a file",
  answerCodeCut: "\u2026 {count} more lines \xB7 full answer via \u201C\u{1F4C4} File\u201D",
  diffHeader: "\u{1F4DD} {files} file, +{additions} \u2212{deletions}",
  diffEmpty: "Nessuna modifica ai file nell'ultimo turno.",
  diffPageNote: "File {from}\u2013{to} di {total}.",
  continuePrompt: "continua",
  doItPrompt: "fallo",
  retryEmpty: "Nessun prompt precedente.",
  quickTests: "\u{1F9EA} Test",
  quickCommit: "\u{1F4E6} Commit",
  quickReview: "\u{1F50D} Review",
  quickTestsPrompt: "Esegui i test del progetto, correggi i fallimenti e riporta il risultato in breve.",
  quickCommitPrompt: "Controlla il diff attuale e committa le modifiche con un messaggio chiaro. Non fare push.",
  quickReviewPrompt: "Rivedi il diff non committato. Elenca i problemi per gravit\xE0 e proponi correzioni concrete.",
  // Running tasks
  runningTitle: "\u{1F3C3} Running now",
  runningEmpty: "Nothing is running right now.",
  runningLine: "\u25B6 {session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  runningChildLine: "\u2514 \u{1F33F} {title} \xB7 {agent} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphanLine: "\u{1F33F} {title} \xB7 {project} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphansHeader: "\u{1F33F} Subagents without a listed parent",
  runningHint: "Tap \u23F9 to stop a task or \u{1F33F} to watch a subagent.",
  subagentsHeader: "\u{1F33F} Subagents",
  subagentsButton: "\u{1F33F} Subagents ({count})",
  subagentsEmpty: "This session has no subagents.",
  subagentCardTitle: "\u{1F33F} Subagent",
  subagentParent: "Parent: {parent}",
  subagentAgent: "Agent: {agent}",
  subagentModel: "Model: {model}",
  subagentStatus: "Status: {status}",
  subagentRunning: "\u25B6 working \xB7 {elapsed}",
  subagentDone: "\u2705 finished",
  subagentStopped: "\u23F9 stopped",
  subagentCost: "\u{1F4B5} ${cost} \xB7 \u2B06\uFE0F {input} \xB7 \u2B07\uFE0F {output}",
  subagentAnswer: "\u{1F4C4} Last answer",
  subagentAbort: "\u23F9 Stop",
  subagentBack: "\u{1F519} To parent",
  subagentBackList: "\u{1F519} To running list",
  subagentGone: "This subagent is no longer available.",
  // Session management
  manageButton: "\u2699\uFE0F More",
  sessionManageTitle: "\u2699\uFE0F {session}\nChoose an action.",
  renameButton: "\u270F\uFE0F Rename",
  renameAsk: "\u270F\uFE0F New title for {session}:",
  renamedToast: "Renamed",
  archiveButton: "\u{1F4E6} Archive",
  unarchiveButton: "\u{1F4C2} Restore",
  archivedToast: "Session archived",
  unarchivedToast: "Session restored",
  compactButton: "\u{1F9F9} Compact",
  compactQueued: "Compaction queued",
  forkButton: "\u{1F33F} Fork",
  forkCreated: "\u{1F33F} Fork created: {session}",
  undoButton: "\u21A9\uFE0F Undo last turn",
  undoConfirm: "\u21A9\uFE0F Undo the last user turn?\n{session}",
  undoDone: "Last turn undone",
  deleteButton: "\u{1F5D1} Delete",
  deleteConfirm: "\u{1F5D1} Delete this session and its sub-sessions?\n{session}",
  deleteDone: "Session deleted",
  confirmYes: "\u2705 Yes",
  mute1h: "\u{1F515} 1 hour",
  mute3h: "\u{1F515} 3 hours",
  muteMorning: "\u{1F515} Until morning",
  unmuteButton: "\u{1F514} Unmute",
  muteToast: "Muted until {until}",
  unmuteToast: "Notifications restored",
  // Menu settings
  settingsBudget: "\u{1F4B0} Budget",
  settingsDigest: "\u{1F558} Digest",
  settingsProgress: "\u23F3 Progress",
  settingsLanguage: "\u{1F310} Language",
  settingsIdle: "\u23F1 Pausa",
  settingsTts: "\u{1F50A} Voce",
  settingsTtsTitle: "\u{1F50A} Impostazioni voce",
  settingsBudgetTitle: "\u{1F4B0} Budget limits",
  budgetOff: "Off",
  budgetApplied: "Budget: {session} per session \xB7 {daily} per day",
  digestSettingsTitle: "\u{1F558} Digest time",
  digestApplied: "Digest at {time}",
  progressEnabledToast: "Progress messages on",
  progressDisabledToast: "Progress messages off",
  languageTitle: "\u{1F310} Interface language",
  languageApplied: "Language: {language}",
  idleTitle: "\u23F1 Minimum pause between completion notices",
  idle2m: "2 minutes",
  idle5m: "5 minutes",
  idle15m: "15 minutes",
  idleOff: "No pause",
  idleApplied: "Pause: {value}",
  // Transcript search
  findAsk: "\u{1F50E} Send the text to look for in messages.",
  findHeader: "\u{1F50E} Search results for \u201C{query}\u201D",
  findTranscriptHeader: "\u{1F4AC} Found in messages",
  findButton: "\u{1F4AC} Find in messages",
  // Repeat task
  againButton: "\u{1F501} Repeat last task",
  againEmpty: "No previous task yet.",
  againHeader: "\u{1F501} Repeat this task?",
  againNow: "\u25B6\uFE0F Start now",
  againIn1h: "\u23F0 In an hour",
  // Diagnostics and cost
  diagTitle: "\u{1FA7A} Diagnostics",
  diagButton: "\u{1FA7A} Diagnostics",
  costButton: "\u{1F4B3} Limiti",
  diagVersion: "Version: {version}",
  diagPoller: "Poller: pid {pid} \xB7 {state}",
  diagOnline: "owner",
  diagStandby: "standby",
  diagHeartbeat: "Heartbeat: {age} ago",
  diagNoHeartbeat: "Heartbeat: missing",
  diagPoll: "Last poll: {age} ago",
  diagUpdates: "Last update: {age} ago",
  diagTelegram: "Telegram API: {ms} ms",
  diagPending: "Pending: {perms} permissions \xB7 {forms} questions",
  diagEvents: "Events: {list}",
  diagMutes: "Active mutes: {count}",
  diagState: "State: {dir}",
  costTitle: "\u{1F4B5} Cost",
  costToday: "Today: ${cost} \xB7 {sessions} sessions",
  costWeek: "7 days: ${cost} \xB7 {sessions} sessions",
  costBudget: "Limit: ${session} per session \xB7 ${daily} per day",
  costLeft: "Left today: ${left} ({percent}%)",
  costNoBudget: "No budget limit set.",
  // Session card and chat settings
  sessionCard: "\u{1F916} {session}\n{project} \xB7 {cost}\n{id}",
  archivedLabel: "\u{1F4E6} Archived",
  cardMuted: "\u{1F515} Muted until {until}",
  muteProjectButton: "\u{1F515} Project 3h",
  settingsNotify: "\u{1F514} Notifications",
  backButton: "\u{1F519} Back",
  budgetCurrent: "Now: ${session} per session \xB7 ${daily} per day",
  // Controlli sessione: modello, agente, contesto, export, git, file
  sessionControls: "\u{1F6E0} Controlli",
  controlsTitle: "\u{1F6E0} {session}",
  controlsModelLine: "\u{1F9E0} Modello: {model}",
  controlsEffortLine: "\u{1F39A} Impegno: {effort}",
  controlsAgentLine: "\u{1F916} Agente: {agent}",
  controlsContextLine: "\u{1F4CA} Contesto: ~{used} / {limit} token ({percent}%)",
  controlsContextOnly: "\u{1F4CA} Contesto: ~{used} token \xB7 {messages} messaggi",
  controlsContextNone: "\u{1F4CA} Contesto: nessun dato",
  controlsAutoHint: "Compattazione automatica: {value}",
  controlsModelButton: "\u{1F9E0} Modello",
  controlsEffortButton: "\u{1F39A} Impegno",
  controlsAgentButton: "\u{1F916} Agente",
  controlsExportButton: "\u{1F4C4} Trascrizione",
  controlsGitButton: "\u{1F33F} Git",
  controlsFilesButton: "\u{1F4C2} File",
  modelPickerTitle: "\u{1F9E0} Modello \xB7 {session}",
  modelPickerHint: "Il nuovo modello si applica dal prossimo messaggio.",
  modelNone: "L'host non riporta modelli.",
  modelApplied: "Modello: {name}",
  modelFailed: "Impossibile cambiare il modello: {error}",
  agentPickerTitle: "\u{1F916} Agente \xB7 {session}",
  agentNone: "L'host non riporta agenti.",
  agentApplied: "Agente: {name}",
  agentFailed: "Impossibile cambiare l'agente: {error}",
  exportCaption: "\u{1F4C4} Trascrizione \xB7 {session}",
  exportEmpty: "La trascrizione \xE8 vuota.",
  exportFailed: "Impossibile creare la trascrizione.",
  exportLinkCaption: "\u{1F4C4} {name}",
  gitTitle: "\u{1F33F} Git \xB7 {project}",
  gitBranchLine: "Ramo: {branch}",
  gitTrackingAhead: "\u2191{ahead}",
  gitTrackingBehind: "\u2193{behind}",
  gitLastCommit: "Ultimo commit: {commit}",
  gitClean: "L'albero di lavoro \xE8 pulito.",
  gitChanged: "File modificati: {count}",
  gitMoreFiles: "\u2026e altri {count}",
  gitDiffStat: "\u0394 {stat}",
  gitCommitButton: "\u2705 Commit",
  gitPushButton: "\u2B06\uFE0F Push",
  gitAskMessage: "\u270D\uFE0F Invia il messaggio di commit per {project}.",
  gitCommitted: "\u2705 Committato",
  gitCommitFailed: "Commit non riuscito: {error}",
  gitNothing: "Niente da committare.",
  gitPushConfirm: "\u2B06\uFE0F Inviare al remoto?",
  gitPushed: "\u2B06\uFE0F Inviato",
  gitPushFailed: "Push non riuscito: {error}",
  gitNoRepo: "Questa cartella non \xE8 un repository git.",
  worktreesButton: "\u{1F333} Worktree",
  worktreesTitle: "\u{1F333} <b>Worktree \xB7 {project}</b>",
  worktreesMain: "\u{1F332} principale",
  worktreesCurrent: "\u{1F4CD} attuale",
  worktreesDirty: "\u270F\uFE0F {count}",
  worktreesLocked: "\u{1F512} bloccato",
  worktreesPrunable: "\u26A0\uFE0F mancante",
  worktreesHint: "Tocca un worktree per aprirlo o avviare l\xEC un'attivit\xE0.",
  worktreesMore: "\u2026 e altri {count}",
  worktreeDetached: "separato {head}",
  worktreeCardTitle: "\u{1F333} <b>{branch}</b>",
  worktreePathLine: "\u{1F4C1} <code>{path}</code>",
  worktreeHeadLine: "\u{1F516} HEAD: <code>{head}</code>",
  worktreeMainBadge: "\u{1F332} Worktree principale",
  worktreeCurrentBadge: "\u{1F4CD} Progetto attuale",
  worktreeLockedLine: "\u{1F512} Bloccato{reason}",
  worktreePrunableLine: "\u26A0\uFE0F Cartella mancante \u2014 il record pu\xF2 essere rimosso",
  worktreeTaskButton: "\u{1F195} Attivit\xE0 qui",
  worktreeRemoveButton: "\u{1F5D1} Rimuovi",
  worktreeRemoveConfirm: "\u{1F5D1} Rimuovere il worktree <b>{name}</b>? Le modifiche non salvate impediranno la rimozione.",
  worktreeRemoved: "\u{1F5D1} Worktree rimosso.",
  worktreeRemoveFailed: "Impossibile rimuovere il worktree: {error}",
  worktreeNewButton: "\u2795 Nuovo worktree",
  worktreeAskBranch: "\u{1F33F} Invia il nome del ramo per il nuovo worktree di <b>{project}</b> \u2014 verr\xE0 creato accanto al progetto.",
  worktreeBadBranch: "{name} non \xE8 un nome di ramo valido.",
  worktreePathExists: "Esiste gi\xE0 una cartella in <code>{path}</code>.",
  worktreeCreated: "\u{1F333} Worktree creato: <b>{branch}</b> \xB7 <code>{path}</code>",
  worktreeCreateFailed: "Impossibile creare il worktree: {error}",
  worktreeTaskAsk: "\u270D\uFE0F Invia l'attivit\xE0 per <b>{project}</b> \xB7 <code>{branch}</code>.",
  worktreePruneButton: "\u{1F9F9} Pulisci mancanti",
  worktreePruned: "\u{1F9F9} Record worktree obsoleti rimossi.",
  worktreePruneFailed: "Pulizia non riuscita: {error}",
  filesTitle: "\u{1F4C2} {project}",
  filesHint: "Tocca una cartella per aprirla o un file per scaricarlo (fino a 20 MB).",
  filesEmpty: "La cartella \xE8 vuota.",
  filesUpButton: "\u2B06\uFE0F Su",
  filesTooBig: "File troppo grande (max 20 MB).",
  filesGone: "Il file non c'\xE8 pi\xF9.",
  filesUnsafe: "Percorso fuori dalla cartella del progetto.",
  settingsQuiet: "\u{1F319} Ore silenziose",
  quietTitle: "\u{1F319} Ore silenziose",
  quietHint: "Dentro la finestra le notifiche di avanzamento restano mute. Permessi e domande arrivano sempre.",
  quietOff: "Spento",
  quietPresetNight: "22:00\u201308:00",
  quietPresetLate: "23:00\u201307:00",
  quietPresetMidnight: "00:00\u201307:00",
  quietApplied: "Ore silenziose: {range}",
  quietOffToast: "Ore silenziose disattivate",
  settingsContext: "\u{1F9E0} Contesto",
  contextTitle: "\u{1F9E0} Compattazione automatica",
  contextHint: "La cronologia viene compattata automaticamente prima di un messaggio quando il carico stimato supera la soglia.",
  contextOff: "Spento",
  contextApplied: "Compattazione automatica al {percent}%",
  ttsDigestToggle: "\u{1F50A} Leggi il digest",
  ttsDigestEnabled: "Voce del digest attiva",
  ttsDigestDisabled: "Voce del digest disattivata",
  scheduleRepeatButton: "\u{1F501} Ripeti",
  scheduleRepeatTitle: "\u{1F501} Ripeti \xB7 {text}",
  scheduleRepeatHint: "L'attivit\xE0 si rimette in coda dopo ogni esecuzione.",
  scheduleRepeatOffLabel: "\u26D4 Nessuna ripetizione",
  scheduleRepeatHourlyLabel: "\u{1F501} Ogni ora",
  scheduleRepeatDailyLabel: "\u{1F305} Ogni giorno alle 09:00",
  scheduleRepeatOffToast: "Ripetizione disattivata",
  scheduleRepeatHourlyToast: "Ripete ogni ora",
  scheduleRepeatDailyToast: "Ripete ogni giorno alle 09:00",
  scheduleRepeatLine: "\u{1F501} {value}",
  scheduleRepeatsHourly: "ogni ora",
  scheduleRepeatsDaily: "ogni giorno alle 09:00",
  // Allegati
  attachHint: "Per inviare un file, scegli prima una sessione (\u270D\uFE0F Rispondi) o rispondi a una notifica.",
  attachOnlyPrompt: "\u{1F4CE} File allegato",
  attachTooBig: "File troppo grande (i bot Telegram scaricano fino a 20 MB).",
  attachFailed: "Impossibile scaricare il file da Telegram.",
  voiceUnsupported: "I messaggi vocali non sono supportati \u2014 invia testo o un file.",
  attachSent: "\u{1F4CE} File inviato a {session}",
  attachHelp: [
    "\u{1F4CE} <b>Foto, video, vocali e file per l'agente</b>",
    "1. Invia una foto, un video, un vocale o un documento: va nella sessione scelta o nell'ultima attiva.",
    "2. Se non ci sono ancora sessioni, il bot crea una nuova attivit\xE0 nel progetto scelto e vi allega il file.",
    "3. Rispondi a una notifica o tocca \xAB\u270D\uFE0F Rispondi\xBB su una sessione per inviarlo proprio l\xEC.",
    "4. Pi\xF9 foto o video insieme arrivano come un'unica attivit\xE0 album; la didascalia diventa il prompt.",
    "5. I messaggi vocali vengono trascritti in testo prima di arrivare all'agente.",
    "Limiti: fino a 20 MB. La comprensione di audio/video dipende dal modello; se l'host rifiuta il file, invia testo o una foto."
  ].join("\n"),
  attachVoicePrompt: "\u{1F3A4} Messaggio vocale in allegato. Se sai leggere l'audio, trascrivilo e rispondi; altrimenti dillo e chiedi il testo.",
  attachVideoPrompt: "\u{1F3AC} Video in allegato. Se sai guardare i video, descrivi ci\xF2 che conta e rispondi; altrimenti dillo e chiedi il testo.",
  attachRejected: "\u26A0\uFE0F L'host non ha accettato l'allegato: probabilmente il modello scelto non legge audio/video. Invia il contenuto come testo o foto.",
  artifactsCaption: "\u{1F4CE} {name}",
  filesButton: "\u{1F4CE} File",
  artifactsEmpty: "L'ultima risposta non contiene file.",
  attachAlbumPrompt: "\u{1F4CE} Album: {count} file",
  transcriptLabel: "\u{1F3A4} Trascrizione:",
  speakButton: "\u{1F50A} Ascolta",
  ttsCaption: "\u{1F50A} Risposta parlata",
  ttsPreparing: "Sintetizzo la voce\u2026",
  ttsEmpty: "L'ultima risposta non ha testo da leggere.",
  ttsFailed: "Non riesco a sintetizzare la voce. Controlla le impostazioni.",
  ttsDisabled: "Voce disattivata \u2014 attivala in Impostazioni \u2192 Voce.",
  ttsEnabledToast: "Voce attivata",
  ttsDisabledToast: "Voce disattivata",
  ttsAutoOn: "Voce automatica attiva",
  ttsAutoOff: "Voce automatica disattivata",
  ttsVoiceApplied: "Voce: {voice}",
  ttsHint: "Tocca \u201C\u{1F50A} Ascolta\u201D sotto una risposta o attiva la voce automatica. Backend: Piper neurale (offline, MP3), edge-tts di riserva; senza ffmpeg.",
  // Avanzamento
  progressTitle: "\u23F3 In corso\u2026",
  progressLine: "{session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  progressSubagents: "\u{1F33F} Subagents: {count} \xB7 ${cost}",
  // Riepilogo dettagliato
  digestWeeklyHeader: "\u{1F4C5} Riepilogo settimanale",
  digestComparedMore: "\u25B2 {percent}% rispetto al periodo precedente",
  digestComparedLess: "\u25BC {percent}% rispetto al periodo precedente",
  digestNoPrev: "nessun dato precedente",
  digestTopHeader: "Sessioni pi\xF9 costose:",
  digestTopLine: "\u2022 {project}: {title} \u2014 ${cost}",
  // Domande a selezione multipla
  questionDone: "\u2705 Fatto",
  questionSelected: "{count} selezionati",
  questionNeedOne: "Seleziona almeno un'opzione.",
  questionTooMany: "Troppe opzioni selezionate.",
  questionToggleHint: "Tocca le opzioni, poi Fatto.",
  // Modalità di invio a una sessione in corso
  settingsDelivery: "\u{1F4E8} Modalit\xE0 invio",
  deliveryTitle: "\u{1F4E8} Invio a una sessione in corso",
  deliverySteer: "\u26A1 Subito (interrompi ora)",
  deliveryQueue: "\u{1F550} In coda (dopo il turno attuale)",
  deliverySteerShort: "Subito",
  deliveryQueueShort: "In coda",
  deliveryHint: "Vale per i messaggi inviati a una sessione gi\xE0 in esecuzione. \xABSubito\xBB consegna alla prossima chiamata del modello; \xABIn coda\xBB aspetta la fine del turno attuale.",
  deliverySteerSaved: "Modalit\xE0: subito",
  deliveryQueueSaved: "Modalit\xE0: in coda",
  // Modelli di task salvati
  menuTemplates: "\u{1F4CB} Template",
  commandTemplates: "Template di task salvati",
  templateSaveButton: "\u{1F4BE} Salva come template",
  templateAskName: "Invia un nome per questo template.",
  templateSaved: "Template salvato: {name}",
  templatesTitle: "\u{1F4CB} Template salvati",
  templatesEmpty: "Nessun template salvato. Crea un task e tocca \xABSalva come template\xBB sulla conferma.",
  templateCardTitle: "\u{1F4CB} {name}",
  templateRunNow: "\u25B6\uFE0F Esegui ora",
  templateIn1h: "\u23F0 Tra un'ora",
  templateDelete: "\u{1F5D1} Elimina",
  templateDeleted: "Template eliminato",
  templateListButton: "\u{1F4CB} Tutti i template",
  scheduledPage: "Pagina {page}/{pages}",
  scheduleRunNow: "\u25B6\uFE0F Esegui ora",
  scheduleSnooze1h: "\u23F0 +1 ora",
  scheduleSnoozed: "Rinviato di 1 ora",
  templateRenameButton: "\u270F\uFE0F Rinomina",
  templateAskRename: "Invia un nuovo nome per {name}.",
  templateRenamed: "Template rinominato: {name}",
  menuDigest: "\u{1F4CA} Digest",
  commandDigest: "Digest dei costi (giorno o settimana)",
  digestDayButton: "\u{1F4C5} Oggi",
  digestWeekButton: "\u{1F5D3} Settimana",
  scheduleSnooze3h: "\u23F0 +3 ore",
  scheduleSnoozeTomorrow: "\u{1F305} Domani 09:00",
  scheduleSnoozed3h: "Rinviato di 3 ore",
  scheduleSnoozedTomorrow: "Rinviato a domani 09:00",
  scheduleEditButton: "\u270F\uFE0F Modifica testo",
  scheduleEditAsk: "\u270F\uFE0F Invia il nuovo testo dell'attivit\xE0.",
  templateEditButton: "\u270F\uFE0F Modifica testo",
  templateAskEdit: "Invia il nuovo testo per il template {name}.",
  digestYesterdayHeader: "\u{1F4C5} Digest di ieri",
  digestYesterdayButton: "\u23EA Ieri",
  templateTomorrow: "\u{1F305} Domani 09:00"
};

// src2/i18n/ru.ts
var ru = {
  // Заголовки и подписи
  permission: "\u{1F510} \u0417\u0430\u043F\u0440\u043E\u0441 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u044F",
  question: "\u2753 \u0412\u043E\u043F\u0440\u043E\u0441",
  completed: "\u2705 \u0417\u0430\u0434\u0430\u0447\u0430 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0430",
  failed: "\u274C \u0417\u0430\u0434\u0430\u0447\u0430 \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u043B\u0430\u0441\u044C \u0441 \u043E\u0448\u0438\u0431\u043A\u043E\u0439",
  cancelled: "\u23F9 \u0417\u0430\u0434\u0430\u0447\u0430 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u0430",
  project: "\u041F\u0440\u043E\u0435\u043A\u0442",
  session: "\u0421\u0435\u0441\u0441\u0438\u044F",
  eventsLabel: "\u0421\u043E\u0431\u044B\u0442\u0438\u044F",
  ignoreLabel: "\u0418\u0433\u043D\u043E\u0440\u0438\u0440\u0443\u044E\u0442\u0441\u044F",
  ignoreTitles: "\u0437\u0430\u0433\u043E\u043B\u043E\u0432\u043A\u0438",
  ignoreAgents: "\u0430\u0433\u0435\u043D\u0442\u044B",
  ignoreNone: "\u043D\u0435\u0442",
  empty: "(\u043D\u0435\u0442 \u0434\u0435\u0442\u0430\u043B\u0435\u0439)",
  // Кнопки разрешений и результаты
  answerOnce: "\u0420\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C",
  answerAlways: "\u0412\u0441\u0435\u0433\u0434\u0430 \u0440\u0430\u0437\u0440\u0435\u0448\u0430\u0442\u044C",
  answerReject: "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C",
  doneAllowed: "\u2705 \u0420\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u043E ({decision})",
  doneRejected: "\u{1F6AB} \u041E\u0442\u043A\u043B\u043E\u043D\u0435\u043D\u043E",
  doneCancelled: "\u23F9 \u041E\u0442\u043C\u0435\u043D\u0435\u043D\u043E",
  decisionOnce: "\u043E\u0434\u043D\u043E\u043A\u0440\u0430\u0442\u043D\u043E",
  decisionAlways: "\u0432\u0441\u0435\u0433\u0434\u0430",
  decisionReject: "\u043E\u0442\u043A\u043B\u043E\u043D\u0435\u043D\u043E",
  // Кнопки вопросов и результаты
  doneAnswered: "\u2705 \u041E\u0442\u0432\u0435\u0442 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D \u0447\u0435\u0440\u0435\u0437 Telegram",
  doneAnsweredElsewhere: "\u2705 \u041E\u0442\u0432\u0435\u0447\u0435\u043D\u043E \u0432 OpenCode",
  doneSkipped: "\u23F9 \u0412\u043E\u043F\u0440\u043E\u0441 \u043F\u0440\u043E\u043F\u0443\u0449\u0435\u043D",
  questionSkip: "\u23F9 \u041F\u0440\u043E\u043F\u0443\u0441\u0442\u0438\u0442\u044C",
  answeredInTerminal: "\u041E\u0442\u0432\u0435\u0442 \u0443\u0436\u0435 \u0434\u0430\u043D \u0432 \u0442\u0435\u0440\u043C\u0438\u043D\u0430\u043B\u0435",
  expiredOrStale: "\u0423\u0441\u0442\u0430\u0440\u0435\u043B\u043E \u0438\u043B\u0438 \u0443\u0436\u0435 \u043E\u0442\u0432\u0435\u0447\u0435\u043D\u043E \u0432 \u0434\u0440\u0443\u0433\u043E\u043C \u043C\u0435\u0441\u0442\u0435",
  // Подсказки про терминал
  answerInTerminal: "\u2328\uFE0F \u041E\u0442\u0432\u0435\u0442\u044C\u0442\u0435 \u0432 \u0442\u0435\u0440\u043C\u0438\u043D\u0430\u043B\u0435 \u2014 \u043D\u0430 \u044D\u0442\u043E\u0442 \u0432\u043E\u043F\u0440\u043E\u0441 \u043D\u0435\u043B\u044C\u0437\u044F \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \u043A\u043D\u043E\u043F\u043A\u043E\u0439.",
  permissionAnswerInTerminal: "\u2328\uFE0F \u041E\u0442\u0432\u0435\u0442\u044C\u0442\u0435 \u0432 \u0442\u0435\u0440\u043C\u0438\u043D\u0430\u043B\u0435 \u2014 \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u043E\u0442\u0432\u0435\u0442 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D.",
  replyFailedRetry: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043E\u0442\u0432\u0435\u0442 \u2014 \u043D\u0430\u0436\u043C\u0438\u0442\u0435 \u0435\u0449\u0451 \u0440\u0430\u0437 \u0438\u043B\u0438 \u043E\u0442\u0432\u0435\u0442\u044C\u0442\u0435 \u0432 \u0442\u0435\u0440\u043C\u0438\u043D\u0430\u043B\u0435.",
  answerNotTappable: "\u2328\uFE0F \u042D\u0442\u043E\u0442 \u043E\u0442\u0432\u0435\u0442 \u043D\u0435\u043B\u044C\u0437\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u2014 \u043E\u0442\u0432\u0435\u0442\u044C\u0442\u0435 \u0432 \u0442\u0435\u0440\u043C\u0438\u043D\u0430\u043B\u0435.",
  answerWithButtons: "\u{1F446} \u041E\u0442\u0432\u0435\u0442\u044C\u0442\u0435 \u043D\u0438\u0436\u0435 \u2014 \u043E\u0434\u043D\u043E \u043D\u0430\u0436\u0430\u0442\u0438\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442 \u043E\u0442\u0432\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u0443. \u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438.",
  // Команды бота
  start: [
    "\u{1F916} <b>opencode-telegram-notify</b> \u043D\u0430 \u0441\u0432\u044F\u0437\u0438.",
    "ID \u0447\u0430\u0442\u0430: <code>{chatId}</code>",
    "\u0411\u043E\u0442 \u043F\u0440\u0438\u0441\u044B\u043B\u0430\u0435\u0442 \u0437\u0430\u043F\u0440\u043E\u0441\u044B \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0439, \u0432\u043E\u043F\u0440\u043E\u0441\u044B \u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u0437\u0430\u0434\u0430\u0447.",
    "\u041A\u043D\u043E\u043F\u043A\u0438 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0439 \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E \u043D\u0430\u0436\u0430\u0442\u0438\u044E: \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0430\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438."
  ].join("\n"),
  help: [
    "\u{1F916} <b>\u0427\u0442\u043E \u0443\u043C\u0435\u0435\u0442 \u0431\u043E\u0442</b>",
    "\u041F\u0440\u0438\u0441\u044B\u043B\u0430\u0435\u0442 \u0437\u0430\u043F\u0440\u043E\u0441\u044B \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0439, \u0432\u043E\u043F\u0440\u043E\u0441\u044B \u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u0437\u0430\u0434\u0430\u0447, \u0430 \u043E\u0431\u0440\u0430\u0442\u043D\u043E \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u0435\u0442 \u0437\u0430\u0434\u0430\u0447\u0438, \u043E\u0442\u0432\u0435\u0442\u044B \u0438 \u0444\u0430\u0439\u043B\u044B.",
    "",
    "<b>\u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F</b>",
    "/start \u2014 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u0438 ID \u0447\u0430\u0442\u0430",
    "/stop \u2014 \u043E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u0432 \u044D\u0442\u043E\u043C \u0447\u0430\u0442\u0435",
    "/status \u2014 \u0441\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u043F\u043B\u0430\u0433\u0438\u043D\u0430 \u0438 \u043B\u0438\u043C\u0438\u0442\u044B",
    "/settings \u2014 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F, \u0431\u044E\u0434\u0436\u0435\u0442, \u0434\u0430\u0439\u0434\u0436\u0435\u0441\u0442, \u044F\u0437\u044B\u043A",
    "/diag \u2014 \u043F\u043E\u0447\u0435\u043C\u0443 \u043D\u0435 \u043F\u0440\u0438\u0445\u043E\u0434\u044F\u0442 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F",
    "",
    "<b>\u041C\u0435\u043D\u044E</b>",
    "\u041A\u043D\u043E\u043F\u043A\u0430 \xAB\u2630 \u041C\u0435\u043D\u044E\xBB \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442 \u0432\u0441\u0435 \u044D\u043A\u0440\u0430\u043D\u044B; \u0441\u043F\u0438\u0441\u043E\u043A \u043A\u043E\u043C\u0430\u043D\u0434 \u2014 \u0442\u0435 \u0436\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F."
  ].join("\n"),
  shuttingDone: "\u{1F515} \u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u044B. /start \u2014 \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0441\u043D\u043E\u0432\u0430.",
  statusOnline: "\u{1F7E2} \u041F\u043B\u0430\u0433\u0438\u043D \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442",
  statusInteractive: "\u{1F518} \u041A\u043D\u043E\u043F\u043A\u0438: \u0430\u043A\u0442\u0438\u0432\u043D\u044B",
  statusStandby: "\u{1F4A4} \u041A\u043D\u043E\u043F\u043A\u0438: \u0432 \u0440\u0435\u0437\u0435\u0440\u0432\u0435 (\u043E\u043F\u0440\u043E\u0441 \u0432\u0435\u0434\u0451\u0442 \u0434\u0440\u0443\u0433\u043E\u0439 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440)",
  statusActive: "\u{1F514} \u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u044B",
  statusSilenced: "\u{1F515} \u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u044B (\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u2014 /start)",
  statusTitle: "\u{1FA7A} <b>\u0421\u0442\u0430\u0442\u0443\u0441 \u0431\u043E\u0442\u0430</b>",
  statusUpdated: "\u{1F552} \u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u043E: {time}",
  statusRefreshed: "\u0421\u0442\u0430\u0442\u0443\u0441 \u043E\u0431\u043D\u043E\u0432\u043B\u0451\u043D",
  liveTitle: "\u{1F4CC} <b>\u0416\u0438\u0432\u043E\u0439 \u0441\u0442\u0430\u0442\u0443\u0441</b>",
  liveRunning: "\u{1F7E2} \u0412 \u0440\u0430\u0431\u043E\u0442\u0435: {count}{subs}",
  liveIdle: "\u{1F634} \u0421\u0435\u0439\u0447\u0430\u0441 \u0432\u0441\u0451 \u0441\u043F\u043E\u043A\u043E\u0439\u043D\u043E",
  liveMore: "\u2026 \u0438 \u0435\u0449\u0451 {count}",
  liveWaiting: "\u23F8 \u0416\u0434\u0443\u0442 \u043E\u0442\u0432\u0435\u0442\u0430: \u{1F510} {permissions} \xB7 \u2753 {questions}",
  liveToday: "\u{1F4B8} \u0421\u0435\u0433\u043E\u0434\u043D\u044F: {cost} \xB7 \u0441\u0435\u0441\u0441\u0438\u0439: {sessions}",
  liveLastOk: "\u2705 \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F: {title} \xB7 {time}",
  liveLastFail: "\u274C \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F: {title} \xB7 {time}",
  liveUpdated: "\u{1F552} \u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u043E: {time}",
  liveButtonPin: "\u{1F4CC} \u0417\u0430\u043A\u0440\u0435\u043F\u0438\u0442\u044C",
  liveButtonUnpin: "\u{1F4CD} \u041E\u0442\u043A\u0440\u0435\u043F\u0438\u0442\u044C",
  liveEnabled: "\u{1F4CC} \u0416\u0438\u0432\u043E\u0439 \u0441\u0442\u0430\u0442\u0443\u0441 \u0437\u0430\u043A\u0440\u0435\u043F\u043B\u0451\u043D \u0432 \u0447\u0430\u0442\u0435 \u0438 \u043E\u0431\u043D\u043E\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u0441\u0430\u043C.",
  liveDisabled: "\u{1F4CD} \u0416\u0438\u0432\u043E\u0439 \u0441\u0442\u0430\u0442\u0443\u0441 \u043E\u0442\u043A\u0440\u0435\u043F\u043B\u0451\u043D \u0438 \u0443\u0434\u0430\u043B\u0451\u043D.",
  liveFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u0436\u0438\u0432\u043E\u0439 \u0441\u0442\u0430\u0442\u0443\u0441: {error}",
  commandLive: "\u0416\u0438\u0432\u043E\u0439 \u0441\u0442\u0430\u0442\u0443\u0441 \u0432 \u0437\u0430\u043A\u0440\u0435\u043F\u0435",
  commandStart: "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u0438 ID \u0447\u0430\u0442\u0430",
  commandStatus: "\u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u043F\u043B\u0430\u0433\u0438\u043D\u0430",
  commandSetup: "\u041A\u043E\u043D\u0444\u0438\u0433 \u0434\u043B\u044F \u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u044F",
  commandStop: "\u0412\u044B\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0434\u043E /start",
  commandHelp: "\u0427\u0442\u043E \u0443\u043C\u0435\u0435\u0442 \u044D\u0442\u043E\u0442 \u0431\u043E\u0442",
  commandMenu: "\u041A\u043D\u043E\u043F\u043A\u0438 \u0443\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u044F",
  envVars: "\u041F\u0435\u0440\u0435\u043C\u0435\u043D\u043D\u044B\u0435 \u043E\u043A\u0440\u0443\u0436\u0435\u043D\u0438\u044F:",
  // Метрики и ошибки лимитов
  usageLabel: "\u26A1",
  usageIn: "\u0432\u0445.",
  usageOut: "\u0438\u0441\u0445.",
  limitFree: "\u26D4 \u0414\u043E\u0441\u0442\u0438\u0433\u043D\u0443\u0442 \u043B\u0438\u043C\u0438\u0442 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E\u0433\u043E \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0438\u044F",
  limitQuota: "\u26D4 \u0414\u043E\u0441\u0442\u0438\u0433\u043D\u0443\u0442\u0430 \u043A\u0432\u043E\u0442\u0430 \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430",
  limitRate: "\u26D4 \u0414\u043E\u0441\u0442\u0438\u0433\u043D\u0443\u0442 \u043B\u0438\u043C\u0438\u0442 \u0437\u0430\u043F\u0440\u043E\u0441\u043E\u0432",
  limitBudget: "\u26D4 \u0414\u043E\u0441\u0442\u0438\u0433\u043D\u0443\u0442 \u0431\u044E\u0434\u0436\u0435\u0442 \u0440\u0430\u0431\u043E\u0447\u0435\u0439 \u043E\u0431\u043B\u0430\u0441\u0442\u0438",
  limitModelBudget: "\u26D4 \u0414\u043E\u0441\u0442\u0438\u0433\u043D\u0443\u0442 \u0431\u044E\u0434\u0436\u0435\u0442 \u043C\u043E\u0434\u0435\u043B\u0438",
  // Задачи, транскрипт и статистика
  commandTask: "\u0417\u0430\u0434\u0430\u0447\u0430 \u0432 \u043F\u0440\u043E\u0435\u043A\u0442",
  commandSessions: "\u0421\u043F\u0438\u0441\u043E\u043A \u0441\u0435\u0441\u0441\u0438\u0439",
  commandReply: "\u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \u0432 \u0441\u0435\u0441\u0441\u0438\u044E",
  commandLast: "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442",
  commandAbort: "\u041F\u0440\u0435\u0440\u0432\u0430\u0442\u044C \u0437\u0430\u0434\u0430\u0447\u0443",
  commandRunning: "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0435 \u0437\u0430\u0434\u0430\u0447\u0438 \u0438 \u0441\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u044B",
  commandStats: "\u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430",
  commandFind: "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u043C",
  commandAgain: "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u0437\u0430\u0434\u0430\u0447\u0443",
  commandCost: "\u0420\u0430\u0441\u0445\u043E\u0434 \u0438 \u043B\u0438\u043C\u0438\u0442\u044B",
  commandScheduled: "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435 \u0437\u0430\u0434\u0430\u0447\u0438",
  commandAttach: "\u041A\u0430\u043A \u043F\u0440\u0438\u0441\u043B\u0430\u0442\u044C \u0444\u043E\u0442\u043E, \u0432\u0438\u0434\u0435\u043E \u0438 \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435",
  commandDiag: "\u0414\u0438\u0430\u0433\u043D\u043E\u0441\u0442\u0438\u043A\u0430",
  commandSettings: "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438",
  commandCommands: "\u041A\u043E\u043C\u0430\u043D\u0434\u044B \u043F\u0440\u043E\u0435\u043A\u0442\u0430",
  commandSkills: "\u041D\u0430\u0432\u044B\u043A\u0438 \u043F\u0440\u043E\u0435\u043A\u0442\u0430",
  commandGithub: "\u0417\u0430\u0434\u0430\u0447\u0438 \u0438 PR \u0441 GitHub",
  commandWorktrees: "\u0420\u0430\u0431\u043E\u0447\u0438\u0435 \u0434\u0435\u0440\u0435\u0432\u044C\u044F Git",
  commandsButton: "\u26A1 \u041A\u043E\u043C\u0430\u043D\u0434\u044B",
  skillsButton: "\u{1F9E9} \u041D\u0430\u0432\u044B\u043A\u0438",
  githubButton: "\u{1F419} GitHub",
  commandsTitle: "\u26A1 \u041A\u043E\u043C\u0430\u043D\u0434\u044B \xB7 {session}",
  commandsHint: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043A\u043E\u043C\u0430\u043D\u0434\u0443, \u0447\u0442\u043E\u0431\u044B \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u0442\u044C \u0435\u0451 \u0432 \u044D\u0442\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438; \u2328\uFE0F \u2014 \u0441 \u0430\u0440\u0433\u0443\u043C\u0435\u043D\u0442\u0430\u043C\u0438.",
  commandsEmpty: "\u0412 \u043F\u0440\u043E\u0435\u043A\u0442\u0435 \u043D\u0435\u0442 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u0438\u0445 \u043A\u043E\u043C\u0430\u043D\u0434.",
  commandsAskArgs: "\u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0430\u0440\u0433\u0443\u043C\u0435\u043D\u0442\u044B \u0434\u043B\u044F {name} \u043E\u0434\u043D\u0438\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C.",
  commandsStarted: "\u26A1 \u041A\u043E\u043C\u0430\u043D\u0434\u0430 {name} \u0437\u0430\u043F\u0443\u0449\u0435\u043D\u0430 \u0432 {session}.",
  commandsTabSkills: "\u{1F9E9} \u041D\u0430\u0432\u044B\u043A\u0438",
  commandsTabCommands: "\u26A1 \u041A\u043E\u043C\u0430\u043D\u0434\u044B",
  commandsNoSession: "\u041D\u0435\u0442 \u0441\u0435\u0441\u0441\u0438\u0438 \u0434\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u043A\u043E\u043C\u0430\u043D\u0434\u044B. \u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u0437\u0430\u0434\u0430\u0447\u0443 \u0438\u043B\u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u0435\u0441\u0441\u0438\u044E.",
  skillsTitle: "\u{1F9E9} \u041D\u0430\u0432\u044B\u043A\u0438 \xB7 {session}",
  skillsHint: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043D\u0430\u0432\u044B\u043A, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0435\u0433\u043E \u0432 \u044D\u0442\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438; \u2328\uFE0F \u2014 \u0441 \u0430\u0440\u0433\u0443\u043C\u0435\u043D\u0442\u0430\u043C\u0438.",
  skillsEmpty: "\u0412 \u043F\u0440\u043E\u0435\u043A\u0442\u0435 \u043D\u0435\u0442 \u043D\u0430\u0432\u044B\u043A\u043E\u0432.",
  skillsStarted: "\u{1F9E9} \u041D\u0430\u0432\u044B\u043A {name} \u0437\u0430\u043F\u0443\u0449\u0435\u043D \u0432 {session}.",
  githubTitle: "\u{1F419} <b>{repo}</b>",
  githubStats: "\u2B50 {stars} \xB7 \u{1F41B} \u043E\u0442\u043A\u0440\u044B\u0442\u043E: {issues}{lock}",
  githubOpenLink: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043D\u0430 GitHub",
  githubIssuesTitle: "\u{1F41B} \u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0437\u0430\u0434\u0430\u0447\u0438",
  githubPullsTitle: "\u{1F500} \u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 PR",
  githubNoIssues: "\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 \u0437\u0430\u0434\u0430\u0447 \u043D\u0435\u0442.",
  githubNoPulls: "\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 PR \u043D\u0435\u0442.",
  githubIssueButton: "\u{1F41B} \u0417\u0430\u0434\u0430\u0447\u0438",
  githubPullsButton: "\u{1F500} PR",
  githubRefreshButton: "\u{1F504} \u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C",
  githubNoRepo: "\u0412 \u043F\u0440\u043E\u0435\u043A\u0442\u0435 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D \u0440\u0435\u043F\u043E\u0437\u0438\u0442\u043E\u0440\u0438\u0439 GitHub (origin). \u0423\u043A\u0430\u0436\u0438\u0442\u0435 options.github.repo \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445 \u043F\u043B\u0430\u0433\u0438\u043D\u0430.",
  githubFailed: "GitHub \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D: {error}",
  githubTakeButton: "\u25B6\uFE0F \u0412\u0437\u044F\u0442\u044C \u0432 \u0440\u0430\u0431\u043E\u0442\u0443",
  githubTakeAsk: "\u0411\u0435\u0440\u0443 \u0437\u0430\u0434\u0430\u0447\u0443 #{number} \u0432 \u0440\u0430\u0431\u043E\u0442\u0443\u2026",
  githubTakePrompt: "\u0412\u043E\u0437\u044C\u043C\u0438\u0441\u044C \u0437\u0430 \u0437\u0430\u0434\u0430\u0447\u0443 GitHub #{number}: {title}\n{url}\n\n{body}\n\n\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0438\u0437\u0443\u0447\u0438 \u043F\u0440\u043E\u0435\u043A\u0442, \u0437\u0430\u0442\u0435\u043C \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0438 \u043F\u043B\u0430\u043D \u0438 \u0432\u043D\u0435\u0441\u0438 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F.",
  helpTasks: [
    "<b>\u0417\u0430\u0434\u0430\u0447\u0438 \u0438 \u0441\u0435\u0441\u0441\u0438\u0438</b>",
    "/task &lt;\u043F\u0440\u043E\u0435\u043A\u0442&gt; &lt;\u0442\u0435\u043A\u0441\u0442&gt; \u2014 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0437\u0430\u0434\u0430\u0447\u0443 \u043F\u0440\u043E\u0435\u043A\u0442\u0443",
    "/sessions [\u043F\u0440\u043E\u0435\u043A\u0442] \u2014 \u0432\u044B\u0431\u0440\u0430\u0442\u044C \u0441\u0435\u0441\u0441\u0438\u044E \u0434\u043B\u044F \u043E\u0442\u0432\u0435\u0442\u0430",
    "/reply &lt;\u0442\u0435\u043A\u0441\u0442&gt; \u2014 \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0439 \u0438\u043B\u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0439 \u0441\u0435\u0441\u0441\u0438\u0438",
    "/last [\u043F\u0440\u043E\u0435\u043A\u0442] \u2014 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442 \u0441\u0435\u0441\u0441\u0438\u0438",
    "/again \u2014 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u0437\u0430\u0434\u0430\u0447\u0443",
    "/templates \u2014 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0448\u0430\u0431\u043B\u043E\u043D\u044B \u0437\u0430\u0434\u0430\u0447: \u0437\u0430\u043F\u0443\u0441\u043A, \u043E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0439 \u0437\u0430\u043F\u0443\u0441\u043A, \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0435, \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435",
    "/abort [\u043F\u0440\u043E\u0435\u043A\u0442] \u2014 \u043F\u0440\u0435\u0440\u0432\u0430\u0442\u044C \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u044E\u0449\u0443\u044E\u0441\u044F \u0437\u0430\u0434\u0430\u0447\u0443",
    "/running \u2014 \u0447\u0442\u043E \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F \u0438 \u043A\u0430\u043A\u0438\u0435 \u0441\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u044B \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0442",
    "/scheduled \u2014 \u043E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435 \u0437\u0430\u0434\u0430\u0447\u0438 \u0438 \u0438\u0445 \u043E\u0442\u043C\u0435\u043D\u0430",
    "",
    "<b>\u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430 \u0438 \u043F\u043E\u0438\u0441\u043A</b>",
    "/stats [\u0441\u0443\u0442\u043A\u0438|\u043D\u0435\u0434\u0435\u043B\u044F|\u043C\u0435\u0441\u044F\u0446|\u0432\u0441\u0451] \u2014 \u0440\u0430\u0441\u0445\u043E\u0434 \u0438 \u0442\u043E\u043A\u0435\u043D\u044B",
    "/cost \u2014 \u0440\u0430\u0441\u0445\u043E\u0434 \u0438 \u043B\u0438\u043C\u0438\u0442\u044B",
    "/digest [\u043D\u0435\u0434\u0435\u043B\u044F|\u0432\u0447\u0435\u0440\u0430] \u2014 \u0434\u0430\u0439\u0434\u0436\u0435\u0441\u0442 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430 \u0441\u0435\u0433\u043E\u0434\u043D\u044F, \u0432\u0447\u0435\u0440\u0430 \u0438\u043B\u0438 \u043D\u0435\u0434\u0435\u043B\u044E",
    "/find &lt;\u0442\u0435\u043A\u0441\u0442&gt; \u2014 \u043F\u043E\u0438\u0441\u043A \u043F\u043E \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u043C",
    "",
    "<b>\u0424\u0430\u0439\u043B\u044B</b>",
    "/attach \u2014 \u043A\u0430\u043A \u043F\u0440\u0438\u0441\u043B\u0430\u0442\u044C \u0444\u043E\u0442\u043E, \u0432\u0438\u0434\u0435\u043E, \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0438\u043B\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442",
    "\u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u0444\u043E\u0442\u043E, \u0432\u0438\u0434\u0435\u043E, \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0438\u043B\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u0434\u043E 20 \u041C\u0411 \u2014 \u0444\u0430\u0439\u043B \u0443\u0439\u0434\u0451\u0442 \u0432 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u0443\u044E \u0438\u043B\u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u0430\u043A\u0442\u0438\u0432\u043D\u0443\u044E \u0441\u0435\u0441\u0441\u0438\u044E, \u0430 \u0435\u0441\u043B\u0438 \u0441\u0435\u0441\u0441\u0438\u0439 \u043D\u0435\u0442, \u0431\u043E\u0442 \u0441\u043E\u0437\u0434\u0430\u0441\u0442 \u043D\u043E\u0432\u0443\u044E \u0437\u0430\u0434\u0430\u0447\u0443.",
    "\u041D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0444\u043E\u0442\u043E \u0438\u043B\u0438 \u0432\u0438\u0434\u0435\u043E, \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0445 \u0432\u043C\u0435\u0441\u0442\u0435, \u043F\u0440\u0438\u0434\u0443\u0442 \u043A\u0430\u043A \u043E\u0434\u043D\u0430 \u0437\u0430\u0434\u0430\u0447\u0430-\u0430\u043B\u044C\u0431\u043E\u043C; \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0431\u043E\u0442 \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0451\u0442 \u0438 \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0438\u0442 \u0432 \u0442\u0435\u043A\u0441\u0442.",
    "\u0427\u0442\u043E\u0431\u044B \u0430\u0433\u0435\u043D\u0442 \u043F\u043E\u043D\u044F\u043B \u0432\u0438\u0434\u0435\u043E, \u043D\u0443\u0436\u043D\u0430 \u043C\u043E\u0434\u0435\u043B\u044C \u0441 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u043E\u0439 \u0432\u0438\u0434\u0435\u043E; \u0438\u043D\u0430\u0447\u0435 \u0445\u043E\u0441\u0442 \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u0442 \u0444\u0430\u0439\u043B.",
    "",
    "<b>\u0418\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u044B \u043F\u0440\u043E\u0435\u043A\u0442\u0430</b>",
    "/commands \u2014 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u0438\u0435 \u043A\u043E\u043C\u0430\u043D\u0434\u044B \u043F\u0440\u043E\u0435\u043A\u0442\u0430",
    "/skills \u2014 \u043D\u0430\u0432\u044B\u043A\u0438 \u043F\u0440\u043E\u0435\u043A\u0442\u0430",
    "/github \u2014 \u0437\u0430\u0434\u0430\u0447\u0438 \u0438 PR \u0438\u0437 GitHub",
    "/worktrees \u2014 \u0440\u0430\u0431\u043E\u0447\u0438\u0435 \u0434\u0435\u0440\u0435\u0432\u044C\u044F Git: \u0441\u043F\u0438\u0441\u043E\u043A, \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u0435, \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435, \u0437\u0430\u0434\u0430\u0447\u0430",
    "/live \u2014 \u0437\u0430\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u0436\u0438\u0432\u043E\u0439 \u0441\u0442\u0430\u0442\u0443\u0441, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u043E\u0431\u043D\u043E\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u0441\u0430\u043C",
    "",
    "<b>\u0421\u0435\u0440\u0432\u0438\u0441</b>",
    "/menu \u2014 \u0432\u0441\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u043A\u043D\u043E\u043F\u043A\u0430\u043C\u0438",
    "/setup \u2014 \u0433\u043E\u0442\u043E\u0432\u044B\u0439 \u043A\u043E\u043D\u0444\u0438\u0433",
    "/help \u2014 \u044D\u0442\u0430 \u0441\u043F\u0440\u0430\u0432\u043A\u0430"
  ].join("\n"),
  lastHeader: "\u{1F4C4} \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442 \xB7 {session}",
  lastPick: "\u{1F4C4} \u0414\u043B\u044F \u043A\u0430\u043A\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438 \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442?",
  backToSessions: "\u{1F519} \u041A \u0441\u0435\u0441\u0441\u0438\u044F\u043C",
  lastEmpty: "\u0412 \u044D\u0442\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438 \u0435\u0449\u0451 \u043D\u0435\u0442 \u043E\u0442\u0432\u0435\u0442\u043E\u0432 \u0430\u0433\u0435\u043D\u0442\u0430.",
  lastNoSession: "\u0412 \u044D\u0442\u043E\u043C \u043F\u0440\u043E\u0435\u043A\u0442\u0435 \u043D\u0435\u0442 \u0441\u0435\u0441\u0441\u0438\u0439.",
  aborted: "\u23F9 \u041F\u0440\u0435\u0440\u0432\u0430\u043D\u043E \xB7 {session}",
  abortNothing: "\u041D\u0435\u0447\u0435\u0433\u043E \u043F\u0440\u0435\u0440\u044B\u0432\u0430\u0442\u044C \u2014 \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u0445 \u0437\u0430\u0434\u0430\u0447 \u043D\u0435\u0442.",
  statsHeader: "\u{1F4CA} \u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430 \xB7 {period}",
  statsEmpty: "\u0417\u0430 \u044D\u0442\u043E\u0442 \u043F\u0435\u0440\u0438\u043E\u0434 \u0434\u0430\u043D\u043D\u044B\u0445 \u043D\u0435\u0442.",
  statsTotals: "\u{1F4AC} \u0421\u0435\u0441\u0441\u0438\u0439: {sessions} \xB7 \u{1F4B5} ${cost} \xB7 \u23F1 ${avg} \u0437\u0430 \u0441\u0435\u0441\u0441\u0438\u044E",
  statsTokens: "\u2B06\uFE0F {input} \u043D\u0430 \u0432\u0445\u043E\u0434 \xB7 \u2B07\uFE0F {output} \u043D\u0430 \u0432\u044B\u0445\u043E\u0434",
  statsCache: "\u267B\uFE0F {cache} \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u043D\u043E \u0438\u0437 \u043A\u044D\u0448\u0430",
  statsTrendMore: "\u{1F4C8} \u043D\u0430 {percent}% \u0431\u043E\u043B\u044C\u0448\u0435, \u0447\u0435\u043C \u0432 \u043F\u0440\u043E\u0448\u043B\u043E\u043C \u043F\u0435\u0440\u0438\u043E\u0434\u0435",
  statsTrendLess: "\u{1F4C9} \u043D\u0430 {percent}% \u043C\u0435\u043D\u044C\u0448\u0435, \u0447\u0435\u043C \u0432 \u043F\u0440\u043E\u0448\u043B\u043E\u043C \u043F\u0435\u0440\u0438\u043E\u0434\u0435",
  statsTrendFlat: "\u2796 \u043F\u0440\u0438\u043C\u0435\u0440\u043D\u043E \u043A\u0430\u043A \u0432 \u043F\u0440\u043E\u0448\u043B\u043E\u043C \u043F\u0435\u0440\u0438\u043E\u0434\u0435",
  statsNoPrev: "\u0417\u0430 \u043F\u0440\u043E\u0448\u043B\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434 \u0434\u0430\u043D\u043D\u044B\u0445 \u043D\u0435\u0442",
  statsBudgetLeft: "\u{1F4B0} \u0411\u044E\u0434\u0436\u0435\u0442: \u043F\u043E\u0442\u0440\u0430\u0447\u0435\u043D\u043E ${spent} \u0438\u0437 ${limit} \xB7 {percent}%",
  statsProjectsHeader: "\u{1F4C1} \u041F\u0440\u043E\u0435\u043A\u0442\u044B",
  statsProjectLine: "{bar} {project} \u2014 ${cost} \xB7 {sessions} \u0441\u0435\u0441\u0441.{trend}",
  statsModelsHeader: "\u{1F9E0} \u041C\u043E\u0434\u0435\u043B\u0438",
  statsModelLine: "{bar} {model} \u2014 ${cost}",
  statsTopHeader: "\u{1F4B8} \u0421\u0430\u043C\u044B\u0435 \u0434\u043E\u0440\u043E\u0433\u0438\u0435 \u0441\u0435\u0441\u0441\u0438\u0438",
  statsTopLine: "{project}: {title} \u2014 ${cost}",
  statsDurations: "\u23F1 \u0421\u0440\u0435\u0434\u043D\u044F\u044F \u0441\u0435\u0441\u0441\u0438\u044F {avg} \xB7 \u043C\u0435\u0434\u0438\u0430\u043D\u0430 {median}",
  statsLong: "\u{1F422} \u0421\u0435\u0441\u0441\u0438\u0439 \u0434\u043E\u043B\u044C\u0448\u0435 \u0447\u0430\u0441\u0430: {count}",
  statsSpark: "\u{1F4C5} \u041F\u043E \u0434\u043D\u044F\u043C: {bars} \xB7 \u043F\u0438\u043A ${peak}",
  statsHeat: "\u{1F552} \u041F\u043E \u0447\u0430\u0441\u0430\u043C: {bars} \xB7 \u043F\u0438\u043A {hour} \xB7 ${cost} \xB7 {sessions} \u0441\u0435\u0441\u0441.",
  statsHeatHeader: "\u{1F552} \u0410\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C \u043F\u043E \u0447\u0430\u0441\u0430\u043C \xB7 {period}",
  statsHeatRow: "{range} {bars}",
  statsHeatPeak: "\u041F\u0438\u043A: {hour} \xB7 ${cost} \xB7 {sessions} \u0441\u0435\u0441\u0441.",
  statsForecast: "\u{1F52E} \u041F\u0440\u043E\u0433\u043D\u043E\u0437 \u043D\u0430 \u0434\u0435\u043D\u044C: \u043E\u043A\u043E\u043B\u043E ${cost}",
  statsForecastBudget: "\u{1F52E} \u041F\u0440\u043E\u0433\u043D\u043E\u0437 \u043D\u0430 \u0434\u0435\u043D\u044C: \u043E\u043A\u043E\u043B\u043E ${cost} \u2014 \u044D\u0442\u043E {percent}% \u0434\u043D\u0435\u0432\u043D\u043E\u0433\u043E \u0431\u044E\u0434\u0436\u0435\u0442\u0430",
  statsLifetime: "\u{1F5C3} \u0417\u0430 \u0432\u0441\u0451 \u0432\u0440\u0435\u043C\u044F: ${cost} \xB7 {sessions} \u0441\u0435\u0441\u0441.",
  statsAgentsHeader: "\u{1F916} \u0410\u0433\u0435\u043D\u0442\u044B",
  statsAgentLine: "{bar} {agent} \u2014 ${cost}",
  statsCsvButton: "\u{1F4C4} CSV",
  statsCsvCaption: "\u{1F4C4} \u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430 \u0437\u0430 {period}",
  statsChartButton: "\u{1F4C8} \u0413\u0440\u0430\u0444\u0438\u043A",
  statsChartCaption: "\u{1F4C8} \u0420\u0430\u0441\u0445\u043E\u0434 \u043F\u043E \u0434\u043D\u044F\u043C \xB7 {period} \xB7 \u043F\u0438\u043A ${peak}",
  statsHeatButton: "\u{1F552} \u041F\u043E \u0447\u0430\u0441\u0430\u043C",
  statsOtherPeriod: "\u{1F4C5} \u0414\u0440\u0443\u0433\u043E\u0439 \u043F\u0435\u0440\u0438\u043E\u0434",
  digestHeader: "\u{1F4C5} \u0421\u0432\u043E\u0434\u043A\u0430 \u0437\u0430 \u0434\u0435\u043D\u044C",
  digestLine: "\u2022 {project}: ${cost} \xB7 {sessions} \u0441\u0435\u0441\u0441.",
  taskSent: "\u{1F4E8} \u041E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043E \u0432 \xAB{project}\xBB \xB7 {session}",
  taskCreated: "\u{1F195} \u041D\u043E\u0432\u0430\u044F \u0441\u0435\u0441\u0441\u0438\u044F \u0432 \xAB{project}\xBB \xB7 {session}",
  taskUnknown: "\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0439 \u043F\u0440\u043E\u0435\u043A\u0442 \xAB{project}\xBB. \u0414\u043E\u0441\u0442\u0443\u043F\u043D\u044B: {list}",
  taskNoText: "\u0424\u043E\u0440\u043C\u0430\u0442: /task &lt;\u043F\u0440\u043E\u0435\u043A\u0442&gt; &lt;\u0442\u0435\u043A\u0441\u0442&gt;",
  taskNoProjects: "\u041F\u0440\u043E\u0435\u043A\u0442\u044B \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u044B (options.projects).",
  projectsList: "\u041F\u0440\u043E\u0435\u043A\u0442\u044B: {list}",
  periodToday: "\u0441\u0435\u0433\u043E\u0434\u043D\u044F",
  periodDay: "\u0441\u0443\u0442\u043A\u0438",
  periodWeek: "7 \u0434\u043D\u0435\u0439",
  periodMonth: "30 \u0434\u043D\u0435\u0439",
  periodAll: "\u0432\u0441\u0451 \u0432\u0440\u0435\u043C\u044F",
  // Панель управления: нижняя клавиатура и встроенные списки
  menuTitle: "\u2630 <b>\u041C\u0435\u043D\u044E</b>",
  menuSummary: "\u041F\u0440\u043E\u0435\u043A\u0442: {project} \xB7 \u0412 \u0440\u0430\u0431\u043E\u0442\u0435: {running}\n\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435.",
  menuHint: "\u041A\u043D\u043E\u043F\u043A\u0438 \u0443\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u044F \u2014 \u0432\u043D\u0438\u0437\u0443 \u044D\u043A\u0440\u0430\u043D\u0430.",
  menuButton: "\u2630 \u041C\u0435\u043D\u044E",
  refreshButton: "\u{1F504} \u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C",
  menuSessions: "\u{1F5C2} \u0421\u0435\u0441\u0441\u0438\u0438",
  menuReply: "\u270D\uFE0F \u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C",
  menuTask: "\u{1F3AF} \u0417\u0430\u0434\u0430\u0447\u0430",
  menuNewSession: "\u2795 \u041D\u043E\u0432\u0430\u044F \u0441\u0435\u0441\u0441\u0438\u044F",
  menuLast: "\u{1F4C4} \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442",
  menuAbort: "\u23F9 \u041F\u0440\u0435\u0440\u0432\u0430\u0442\u044C",
  menuStats: "\u{1F4CA} \u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430",
  menuStatus: "\u2139\uFE0F \u0421\u0442\u0430\u0442\u0443\u0441",
  menuSettings: "\u2699\uFE0F \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438",
  menuHelp: "\u2753 \u041F\u043E\u043C\u043E\u0449\u044C",
  taskPickProject: "\u{1F3AF} \u041A\u0443\u0434\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0437\u0430\u0434\u0430\u0447\u0443?",
  newSessionPickProject: "\u2795 \u0412 \u043A\u0430\u043A\u043E\u043C \u043F\u0440\u043E\u0435\u043A\u0442\u0435 \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u043D\u043E\u0432\u0443\u044E \u0441\u0435\u0441\u0441\u0438\u044E?",
  taskAskText: "\u041F\u0440\u043E\u0435\u043A\u0442: {project}\n\u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0442\u0435\u043A\u0441\u0442 \u0437\u0430\u0434\u0430\u0447\u0438 \u043E\u0434\u043D\u0438\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C.",
  statsPickPeriod: "\u{1F4CA} \u0417\u0430 \u043A\u0430\u043A\u043E\u0439 \u043F\u0435\u0440\u0438\u043E\u0434?",
  abortConfirm: "\u23F9 \u041F\u0440\u0435\u0440\u0432\u0430\u0442\u044C \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u044E\u0449\u0443\u044E\u0441\u044F \u0437\u0430\u0434\u0430\u0447\u0443?\n{session}",
  abortYes: "\u23F9 \u041F\u0440\u0435\u0440\u0432\u0430\u0442\u044C",
  abortedToast: "\u041F\u0440\u0435\u0440\u0432\u0430\u043D\u043E",
  replyAskText: "\u270D\uFE0F {session}\n\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0442\u0435\u043A\u0441\u0442 \u043E\u0442\u0432\u0435\u0442\u0430 \u2014 \u043E\u043D \u0443\u0439\u0434\u0451\u0442 \u0432 \u044D\u0442\u0443 \u0441\u0435\u0441\u0441\u0438\u044E.",
  replyToButton: "\u270D\uFE0F \u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C",
  cancelButton: "\u274C \u041E\u0442\u043C\u0435\u043D\u0430",
  cancelledToast: "\u041E\u0442\u043C\u0435\u043D\u0435\u043D\u043E",
  menuProcessing: "\u0412\u044B\u043F\u043E\u043B\u043D\u044F\u044E\u2026",
  draftExpired: "\u0412\u044B\u0431\u043E\u0440 \u0438\u0441\u0442\u0451\u043A \u2014 \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u043C\u0435\u043D\u044E \u0435\u0449\u0451 \u0440\u0430\u0437.",
  sessionsHeader: "\u{1F5C2} \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u0441\u0435\u0441\u0441\u0438\u0438",
  sessionsHint: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043D\u0430 \u0441\u0435\u0441\u0441\u0438\u044E \u2014 \u043E\u0442\u043A\u0440\u043E\u044E\u0442\u0441\u044F \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F: \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \u0438\u043B\u0438 \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442.",
  sessionsEmpty: "\u0421\u0435\u0441\u0441\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.",
  sessionsSelected: "\u2705 \u0412\u044B\u0431\u0440\u0430\u043D\u0430: {session}\n\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0442\u0435\u043A\u0441\u0442 \u043E\u0442\u0432\u0435\u0442\u0430 \u2014 \u043E\u043D \u0443\u0439\u0434\u0451\u0442 \u0432 \u044D\u0442\u0443 \u0441\u0435\u0441\u0441\u0438\u044E.",
  sessionSelectedToast: "\u0421\u0435\u0441\u0441\u0438\u044F \u0432\u044B\u0431\u0440\u0430\u043D\u0430",
  replySent: "\u{1F4E8} \u041E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043E \u0432 {session}",
  replyUsage: "\u0424\u043E\u0440\u043C\u0430\u0442: /reply &lt;\u0442\u0435\u043A\u0441\u0442&gt;\n\u0426\u0435\u043B\u044C: {target}",
  replyTargetLatest: "\u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0441\u0435\u0441\u0441\u0438\u044F",
  replyNoSession: "\u041D\u0435 \u043D\u0430\u0448\u0451\u043B \u0441\u0435\u0441\u0441\u0438\u044E \u0434\u043B\u044F \u043E\u0442\u0432\u0435\u0442\u0430.",
  commandFailed: "\u26A0\uFE0F \u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u0442\u044C: {error}",
  // Контекст проекта
  menuProject: "\u{1F4C1} \u041F\u0440\u043E\u0435\u043A\u0442",
  menuSearch: "\u{1F50E} \u0421\u0435\u0441\u0441\u0438\u0438 \u043F\u043E \u0438\u043C\u0435\u043D\u0438",
  projectPick: "\u{1F4C1} \u0421 \u043A\u0430\u043A\u0438\u043C \u043F\u0440\u043E\u0435\u043A\u0442\u043E\u043C \u0440\u0430\u0431\u043E\u0442\u0430\u0442\u044C \u0432 \u043C\u0435\u043D\u044E?",
  projectAll: "\u{1F30D} \u0412\u0441\u0435 \u043F\u0440\u043E\u0435\u043A\u0442\u044B",
  projectSelected: "\u{1F4C1} \u041F\u0440\u043E\u0435\u043A\u0442: {project}",
  projectAllSelected: "\u{1F30D} \u0412\u0441\u0435 \u043F\u0440\u043E\u0435\u043A\u0442\u044B",
  projectHint: "\u0421\u0435\u0441\u0441\u0438\u0438, \u0441\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430 \u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442 \u0442\u0435\u043F\u0435\u0440\u044C \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u044B \u044D\u0442\u0438\u043C \u043F\u0440\u043E\u0435\u043A\u0442\u043E\u043C.",
  // Поиск
  searchAsk: "\u{1F50E} \u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u0447\u0430\u0441\u0442\u044C \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F \u0441\u0435\u0441\u0441\u0438\u0438.",
  searchEmpty: "\u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043D\u0430\u0448\u0451\u043B.",
  searchHeader: "\u{1F50E} \u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u043F\u043E\u0438\u0441\u043A\u0430",
  // Настройки уведомлений
  settingsTitle: "\u2699\uFE0F \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438\n\u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F, \u0431\u044E\u0434\u0436\u0435\u0442, \u0434\u0430\u0439\u0434\u0436\u0435\u0441\u0442, \u044F\u0437\u044B\u043A \u0438 \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441.",
  settingsButton: "\u2699\uFE0F \u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F",
  eventPermission: "\u0420\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u044F",
  eventQuestion: "\u0412\u043E\u043F\u0440\u043E\u0441\u044B",
  eventIdle: "\u0417\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0438\u0435",
  eventError: "\u041E\u0448\u0438\u0431\u043A\u0438",
  eventUsage: "\u0420\u0430\u0441\u0445\u043E\u0434",
  toggleOn: "\u2705 {label}",
  toggleOff: "\u2B1C {label}",
  settingsSaved: "\u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E",
  budgetLabel: "\u0411\u044E\u0434\u0436\u0435\u0442",
  budgetNone: "\u0432\u044B\u043A\u043B",
  budgetStatus: "{session} \u043D\u0430 \u0441\u0435\u0441\u0441\u0438\u044E \xB7 {daily} \u0432 \u0434\u0435\u043D\u044C",
  budgetSessionAlert: "\u26A0\uFE0F \u0421\u0435\u0441\u0441\u0438\u044F \u043F\u043E\u0442\u0440\u0430\u0442\u0438\u043B\u0430 ${cost} \u2014 \u0431\u043E\u043B\u044C\u0448\u0435 \u043B\u0438\u043C\u0438\u0442\u0430 ${limit}.\n{session}",
  budgetDailyAlert: "\u26A0\uFE0F \u0417\u0430 \u0441\u0435\u0433\u043E\u0434\u043D\u044F ${cost} \u2014 \u0431\u043E\u043B\u044C\u0448\u0435 \u0434\u043D\u0435\u0432\u043D\u043E\u0433\u043E \u043B\u0438\u043C\u0438\u0442\u0430 ${limit}.",
  budgetThresholdAlert: "\u26A0\uFE0F \u0414\u043D\u0435\u0432\u043D\u043E\u0439 \u0431\u044E\u0434\u0436\u0435\u0442 \u0438\u0437\u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432\u0430\u043D \u043D\u0430 {percent}% (${cost} \u0438\u0437 ${limit}).",
  budgetForecastAlert: "\u{1F52E} \u041F\u043E \u0442\u0435\u043A\u0443\u0449\u0435\u043C\u0443 \u0442\u0435\u043C\u043F\u0443 \u0434\u043D\u0435\u0432\u043D\u043E\u0439 \u0431\u044E\u0434\u0436\u0435\u0442 \u0431\u0443\u0434\u0435\u0442 \u043F\u0440\u0435\u0432\u044B\u0448\u0435\u043D: \u043E\u043A\u043E\u043B\u043E ${cost} \u043F\u0440\u0438 \u043B\u0438\u043C\u0438\u0442\u0435 ${limit}.",
  // Отложенные задачи
  menuScheduled: "\u23F0 \u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435",
  menuAttach: "\u{1F4CE} \u0412\u043B\u043E\u0436\u0435\u043D\u0438\u044F",
  scheduledTitle: "\u23F0 \u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435 \u0437\u0430\u0434\u0430\u0447\u0438",
  scheduledEmpty: "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0445 \u0437\u0430\u0434\u0430\u0447 \u043D\u0435\u0442.",
  scheduledLine: "\u2022 {when} \u2014 {project}: {text}",
  scheduledCancel: "\u274C \u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C",
  scheduledCancelled: "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u0430\u044F \u0437\u0430\u0434\u0430\u0447\u0430 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u0430.",
  scheduleAsk: "\u23F0 \u041A\u043E\u0433\u0434\u0430 \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0437\u0430\u0434\u0430\u0447\u0443?",
  schedule1h: "\u0427\u0435\u0440\u0435\u0437 \u0447\u0430\u0441",
  schedule3h: "\u0427\u0435\u0440\u0435\u0437 3 \u0447\u0430\u0441\u0430",
  scheduleTomorrow: "\u0417\u0430\u0432\u0442\u0440\u0430 \u0432 09:00",
  scheduleNow: "\u0421\u0435\u0439\u0447\u0430\u0441",
  scheduleButton: "\u23F0 \u041F\u043E\u0437\u0436\u0435",
  scheduledAdded: "\u23F0 \u0417\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u043E \u043D\u0430 {when}.",
  scheduledFired: "\u23F0 \u0417\u0430\u043F\u0443\u0441\u043A\u0430\u044E \u043E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u0443\u044E \u0437\u0430\u0434\u0430\u0447\u0443 \u0432 \xAB{project}\xBB\u2026",
  schedulePast: "\u042D\u0442\u043E \u0432\u0440\u0435\u043C\u044F \u0443\u0436\u0435 \u043F\u0440\u043E\u0448\u043B\u043E.",
  scheduleFileNotSupported: "\u0412 \u043E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0445 \u0437\u0430\u0434\u0430\u0447\u0430\u0445 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u0442\u0435\u043A\u0441\u0442 \u2014 \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u044E\u0442\u0441\u044F.",
  // Настройка задачи (агент/модель)
  taskAgent: "\u0410\u0433\u0435\u043D\u0442: {agent}",
  taskModel: "\u041C\u043E\u0434\u0435\u043B\u044C: {model}",
  taskAgentDefault: "\u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E",
  taskAgentPick: "\u{1F916} \u041A\u0430\u043A\u043E\u0439 \u0430\u0433\u0435\u043D\u0442 \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u0442 \u0437\u0430\u0434\u0430\u0447\u0443?",
  taskModelPick: "\u{1F9E0} \u041A\u0430\u043A\u0443\u044E \u043C\u043E\u0434\u0435\u043B\u044C \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C?",
  taskSetupHint: "\u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0442\u0435\u043A\u0441\u0442 \u0437\u0430\u0434\u0430\u0447\u0438. \u041A\u043D\u043E\u043F\u043A\u0438 \u043C\u0435\u043D\u044F\u044E\u0442 \u0430\u0433\u0435\u043D\u0442\u0430, \u043C\u043E\u0434\u0435\u043B\u044C \u0438\u043B\u0438 \u0432\u0440\u0435\u043C\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430.",
  taskAgentNone: "\u0425\u043E\u0441\u0442 \u043D\u0435 \u0432\u0435\u0440\u043D\u0443\u043B \u0441\u043F\u0438\u0441\u043E\u043A \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u2014 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u044E \u0430\u0433\u0435\u043D\u0442\u0430 \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E.",
  taskModelNone: "\u0425\u043E\u0441\u0442 \u043D\u0435 \u0432\u0435\u0440\u043D\u0443\u043B \u0441\u043F\u0438\u0441\u043E\u043A \u043C\u043E\u0434\u0435\u043B\u0435\u0439 \u2014 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u044E \u043C\u043E\u0434\u0435\u043B\u044C \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E.",
  taskModelPage: "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 {page}/{pages}",
  modelSearchButton: "\u{1F50D} \u041F\u043E\u0438\u0441\u043A",
  modelSearchAsk: "\u{1F50D} \u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0447\u0430\u0441\u0442\u044C \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F \u043C\u043E\u0434\u0435\u043B\u0438 \u0438\u043B\u0438 \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430:",
  modelSearchActive: "\u041F\u043E\u0438\u0441\u043A: {query}",
  modelSearchEmpty: "\u041C\u043E\u0434\u0435\u043B\u0438 \u043F\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0443 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u044B.",
  modelSearchClear: "\u2716 \u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u043F\u043E\u0438\u0441\u043A",
  taskEffort: "\u0423\u0441\u0438\u043B\u0438\u0435: {effort}",
  taskEffortButton: "\u{1F39A} \u0423\u0441\u0438\u043B\u0438\u0435",
  effortPick: "\u{1F39A} \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0443\u0440\u043E\u0432\u0435\u043D\u044C \u0443\u0441\u0438\u043B\u0438\u0439:",
  effortUnavailable: "\u0423 \u044D\u0442\u043E\u0439 \u043C\u043E\u0434\u0435\u043B\u0438 \u043D\u0435\u0442 \u0443\u0440\u043E\u0432\u043D\u0435\u0439 \u0443\u0441\u0438\u043B\u0438\u0439.",
  effortDefault: "\u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E",
  effortOff: "\u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u043E",
  effortMinimal: "\u043C\u0438\u043D\u0438\u043C\u0430\u043B\u044C\u043D\u044B\u0439",
  effortLow: "\u043D\u0438\u0437\u043A\u0438\u0439",
  effortMedium: "\u0441\u0440\u0435\u0434\u043D\u0438\u0439",
  effortHigh: "\u0432\u044B\u0441\u043E\u043A\u0438\u0439",
  effortXhigh: "\u043E\u0447\u0435\u043D\u044C \u0432\u044B\u0441\u043E\u043A\u0438\u0439",
  effortMax: "\u043C\u0430\u043A\u0441\u0438\u043C\u0430\u043B\u044C\u043D\u044B\u0439",
  // Действия под завершением
  viewAnswerButton: "\u{1F4C4} \u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043E\u0442\u0432\u0435\u0442",
  continueButton: "\u25B6\uFE0F \u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C",
  doItButton: "\u2705 \u0414\u0435\u043B\u0430\u0439",
  retryButton: "\u{1F501} \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C",
  diffButton: "\u{1F4C4} \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F",
  patchButton: "\u{1F4E5} .patch",
  patchCaption: "\u041F\u0430\u0442\u0447 \xB7 {session}",
  fileButton: "\u{1F4CE} \u0424\u0430\u0439\u043B",
  fileCaption: "\u{1F4CE} {name}",
  fileMissing: "\u0424\u0430\u0439\u043B \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442.",
  answerPageLabel: "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 {page}/{total}",
  answerPrev: "\u2B06\uFE0F \u041D\u0430\u0437\u0430\u0434",
  answerNext: "\u2B07\uFE0F \u0414\u0430\u043B\u044C\u0448\u0435",
  answerFileButton: "\u{1F4C4} \u0424\u0430\u0439\u043B\u043E\u043C",
  answerFileCaption: "\u{1F4C4} \u041F\u043E\u043B\u043D\u044B\u0439 \u043E\u0442\u0432\u0435\u0442 \xB7 {session}",
  answerFileSent: "\u{1F4C4} \u041E\u0442\u0432\u0435\u0442 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D \u0444\u0430\u0439\u043B\u043E\u043C",
  answerCodeCut: "\u2026 \u0435\u0449\u0451 {count} \u0441\u0442\u0440\u043E\u043A \xB7 \u0446\u0435\u043B\u0438\u043A\u043E\u043C \u2014 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \xAB\u{1F4C4} \u0424\u0430\u0439\u043B\u043E\u043C\xBB",
  diffHeader: "\u{1F4DD} \u0424\u0430\u0439\u043B\u043E\u0432: {files}, +{additions} \u2212{deletions}",
  diffEmpty: "\u0412 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u043C \u0445\u043E\u0434\u0435 \u0444\u0430\u0439\u043B\u044B \u043D\u0435 \u043C\u0435\u043D\u044F\u043B\u0438\u0441\u044C.",
  diffPageNote: "\u0424\u0430\u0439\u043B\u044B {from}\u2013{to} \u0438\u0437 {total}.",
  continuePrompt: "\u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0439",
  doItPrompt: "\u0434\u0435\u043B\u0430\u0439",
  retryEmpty: "\u041D\u0435 \u043D\u0430\u0448\u0451\u043B \u043F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u0437\u0430\u043F\u0440\u043E\u0441.",
  quickTests: "\u{1F9EA} \u0422\u0435\u0441\u0442\u044B",
  quickCommit: "\u{1F4E6} \u041A\u043E\u043C\u043C\u0438\u0442",
  quickReview: "\u{1F50D} \u0420\u0435\u0432\u044C\u044E",
  quickTestsPrompt: "\u041F\u0440\u043E\u0433\u043E\u043D\u0438 \u0442\u0435\u0441\u0442\u044B \u043F\u0440\u043E\u0435\u043A\u0442\u0430, \u0438\u0441\u043F\u0440\u0430\u0432\u044C \u043D\u0430\u0439\u0434\u0435\u043D\u043D\u044B\u0435 \u043F\u0430\u0434\u0435\u043D\u0438\u044F \u0438 \u043A\u043E\u0440\u043E\u0442\u043A\u043E \u043E\u0442\u0447\u0438\u0442\u0430\u0439\u0441\u044F.",
  quickCommitPrompt: "\u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0442\u0435\u043A\u0443\u0449\u0438\u0435 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0438 \u0437\u0430\u043A\u043E\u043C\u043C\u0438\u0442\u044C \u0438\u0445 \u0441 \u043F\u043E\u043D\u044F\u0442\u043D\u044B\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C. \u041D\u0435 \u043F\u0443\u0448\u044C.",
  quickReviewPrompt: "\u0421\u0434\u0435\u043B\u0430\u0439 \u0440\u0435\u0432\u044C\u044E \u0442\u0435\u043A\u0443\u0449\u0438\u0445 \u043D\u0435\u0437\u0430\u043A\u043E\u043C\u043C\u0438\u0447\u0435\u043D\u043D\u044B\u0445 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0439. \u041F\u0435\u0440\u0435\u0447\u0438\u0441\u043B\u0438 \u043F\u0440\u043E\u0431\u043B\u0435\u043C\u044B \u043F\u043E \u0432\u0430\u0436\u043D\u043E\u0441\u0442\u0438 \u0438 \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0438 \u043A\u043E\u043D\u043A\u0440\u0435\u0442\u043D\u044B\u0435 \u0438\u0441\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u044F.",
  // Выполняющиеся задачи и субагенты
  runningTitle: "\u{1F3C3} \u0412 \u0440\u0430\u0431\u043E\u0442\u0435",
  runningEmpty: "\u0421\u0435\u0439\u0447\u0430\u0441 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F.",
  runningLine: "\u25B6 {session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  runningChildLine: "\u2514 \u{1F33F} {title} \xB7 {agent} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphanLine: "\u{1F33F} {title} \xB7 {project} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphansHeader: "\u{1F33F} \u0421\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u044B, \u0447\u0435\u0439 \u0440\u043E\u0434\u0438\u0442\u0435\u043B\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D",
  runningHint: "\u23F9 \u2014 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u0437\u0430\u0434\u0430\u0447\u0443, \u{1F33F} \u2014 \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0441\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u0430.",
  subagentsHeader: "\u{1F33F} \u0421\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u044B",
  subagentsButton: "\u{1F33F} \u0421\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u044B ({count})",
  subagentsEmpty: "\u0423 \u044D\u0442\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438 \u043D\u0435\u0442 \u0441\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u043E\u0432.",
  subagentCardTitle: "\u{1F33F} \u0421\u0443\u0431\u0430\u0433\u0435\u043D\u0442",
  subagentParent: "\u0420\u043E\u0434\u0438\u0442\u0435\u043B\u044C: {parent}",
  subagentAgent: "\u0410\u0433\u0435\u043D\u0442: {agent}",
  subagentModel: "\u041C\u043E\u0434\u0435\u043B\u044C: {model}",
  subagentStatus: "\u0421\u0442\u0430\u0442\u0443\u0441: {status}",
  subagentRunning: "\u25B6 \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \xB7 {elapsed}",
  subagentDone: "\u2705 \u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D",
  subagentStopped: "\u23F9 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D",
  subagentCost: "\u{1F4B5} ${cost} \xB7 \u2B06\uFE0F {input} \xB7 \u2B07\uFE0F {output}",
  subagentAnswer: "\u{1F4C4} \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043E\u0442\u0432\u0435\u0442",
  subagentAbort: "\u23F9 \u041E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C",
  subagentBack: "\u{1F519} \u041A \u0440\u043E\u0434\u0438\u0442\u0435\u043B\u044E",
  subagentBackList: "\u{1F519} \u041A \u0441\u043F\u0438\u0441\u043A\u0443 \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0449\u0438\u0445",
  subagentGone: "\u042D\u0442\u043E\u0442 \u0441\u0443\u0431\u0430\u0433\u0435\u043D\u0442 \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D.",
  // Управление сессией
  manageButton: "\u2699\uFE0F \u0415\u0449\u0451",
  sessionManageTitle: "\u2699\uFE0F {session}\n\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435.",
  renameButton: "\u270F\uFE0F \u041F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u0442\u044C",
  renameAsk: "\u270F\uFE0F \u041D\u043E\u0432\u043E\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0434\u043B\u044F {session}:",
  renamedToast: "\u041F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u043D\u043E",
  archiveButton: "\u{1F4E6} \u0412 \u0430\u0440\u0445\u0438\u0432",
  unarchiveButton: "\u{1F4C2} \u0412\u0435\u0440\u043D\u0443\u0442\u044C",
  archivedToast: "\u0421\u0435\u0441\u0441\u0438\u044F \u0432 \u0430\u0440\u0445\u0438\u0432\u0435",
  unarchivedToast: "\u0421\u0435\u0441\u0441\u0438\u044F \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u0430",
  compactButton: "\u{1F9F9} \u0421\u0436\u0430\u0442\u044C \u043A\u043E\u043D\u0442\u0435\u043A\u0441\u0442",
  compactQueued: "\u0421\u0436\u0430\u0442\u0438\u0435 \u0437\u0430\u043F\u0443\u0449\u0435\u043D\u043E",
  forkButton: "\u{1F33F} \u041E\u0442\u0432\u0435\u0442\u0432\u0438\u0442\u044C",
  forkCreated: "\u{1F33F} \u0421\u043E\u0437\u0434\u0430\u043D\u0430 \u0432\u0435\u0442\u043A\u0430: {session}",
  undoButton: "\u21A9\uFE0F \u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0448\u0430\u0433",
  undoConfirm: "\u21A9\uFE0F \u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u0448\u0430\u0433?\n{session}",
  undoDone: "\u0428\u0430\u0433 \u043E\u0442\u043C\u0435\u043D\u0451\u043D",
  deleteButton: "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C",
  deleteConfirm: "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u0435\u0441\u0441\u0438\u044E \u0438 \u0435\u0451 \u0434\u043E\u0447\u0435\u0440\u043D\u0438\u0435 \u0441\u0435\u0441\u0441\u0438\u0438?\n{session}",
  deleteDone: "\u0421\u0435\u0441\u0441\u0438\u044F \u0443\u0434\u0430\u043B\u0435\u043D\u0430",
  confirmYes: "\u2705 \u0414\u0430",
  mute1h: "\u{1F515} 1 \u0447\u0430\u0441",
  mute3h: "\u{1F515} 3 \u0447\u0430\u0441\u0430",
  muteMorning: "\u{1F515} \u0414\u043E \u0443\u0442\u0440\u0430",
  unmuteButton: "\u{1F514} \u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C",
  muteToast: "\u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u044B \u0434\u043E {until}",
  unmuteToast: "\u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u0441\u043D\u043E\u0432\u0430 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u044B",
  // Настройки в меню
  settingsBudget: "\u{1F4B0} \u0411\u044E\u0434\u0436\u0435\u0442",
  settingsDigest: "\u{1F558} \u0414\u0430\u0439\u0434\u0436\u0435\u0441\u0442",
  settingsProgress: "\u23F3 \u041F\u0440\u043E\u0433\u0440\u0435\u0441\u0441",
  settingsLanguage: "\u{1F310} \u042F\u0437\u044B\u043A",
  settingsIdle: "\u23F1 \u041F\u0430\u0443\u0437\u0430",
  settingsTts: "\u{1F50A} \u041E\u0437\u0432\u0443\u0447\u043A\u0430",
  settingsTtsTitle: "\u{1F50A} \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043E\u0437\u0432\u0443\u0447\u043A\u0438",
  settingsBudgetTitle: "\u{1F4B0} \u041B\u0438\u043C\u0438\u0442\u044B \u0431\u044E\u0434\u0436\u0435\u0442\u0430",
  budgetOff: "\u0412\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u043E",
  budgetApplied: "\u0411\u044E\u0434\u0436\u0435\u0442: {session} \u043D\u0430 \u0441\u0435\u0441\u0441\u0438\u044E \xB7 {daily} \u0432 \u0434\u0435\u043D\u044C",
  digestSettingsTitle: "\u{1F558} \u0412\u0440\u0435\u043C\u044F \u0434\u0430\u0439\u0434\u0436\u0435\u0441\u0442\u0430",
  digestApplied: "\u0414\u0430\u0439\u0434\u0436\u0435\u0441\u0442 \u0432 {time}",
  progressEnabledToast: "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043F\u0440\u043E\u0433\u0440\u0435\u0441\u0441\u0430 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u044B",
  progressDisabledToast: "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043F\u0440\u043E\u0433\u0440\u0435\u0441\u0441\u0430 \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u044B",
  languageTitle: "\u{1F310} \u042F\u0437\u044B\u043A \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430",
  languageApplied: "\u042F\u0437\u044B\u043A: {language}",
  idleTitle: "\u23F1 \u041C\u0438\u043D\u0438\u043C\u0430\u043B\u044C\u043D\u0430\u044F \u043F\u0430\u0443\u0437\u0430 \u043C\u0435\u0436\u0434\u0443 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F\u043C\u0438 \u043E \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0438\u0438",
  idle2m: "2 \u043C\u0438\u043D\u0443\u0442\u044B",
  idle5m: "5 \u043C\u0438\u043D\u0443\u0442",
  idle15m: "15 \u043C\u0438\u043D\u0443\u0442",
  idleOff: "\u0411\u0435\u0437 \u043F\u0430\u0443\u0437\u044B",
  idleApplied: "\u041F\u0430\u0443\u0437\u0430: {value}",
  // Поиск по переписке
  findAsk: "\u{1F50E} \u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u0442\u0435\u043A\u0441\u0442, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u043D\u0443\u0436\u043D\u043E \u043D\u0430\u0439\u0442\u0438 \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u0445.",
  findHeader: "\u{1F50E} \u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u043F\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0443 \xAB{query}\xBB",
  findTranscriptHeader: "\u{1F4AC} \u041D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u0445",
  findButton: "\u{1F4AC} \u041F\u043E\u0438\u0441\u043A \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u0445",
  // Повтор задачи
  againButton: "\u{1F501} \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u0437\u0430\u0434\u0430\u0447\u0443",
  againEmpty: "\u041F\u0440\u043E\u0448\u043B\u044B\u0445 \u0437\u0430\u0434\u0430\u0447 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.",
  againHeader: "\u{1F501} \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u044D\u0442\u0443 \u0437\u0430\u0434\u0430\u0447\u0443?",
  againNow: "\u25B6\uFE0F \u0417\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0441\u0435\u0439\u0447\u0430\u0441",
  againIn1h: "\u23F0 \u0427\u0435\u0440\u0435\u0437 \u0447\u0430\u0441",
  // Диагностика и стоимость
  diagTitle: "\u{1FA7A} \u0414\u0438\u0430\u0433\u043D\u043E\u0441\u0442\u0438\u043A\u0430",
  diagButton: "\u{1FA7A} \u0414\u0438\u0430\u0433\u043D\u043E\u0441\u0442\u0438\u043A\u0430",
  costButton: "\u{1F4B3} \u041B\u0438\u043C\u0438\u0442\u044B",
  diagVersion: "\u0412\u0435\u0440\u0441\u0438\u044F: {version}",
  diagPoller: "\u041E\u043F\u0440\u043E\u0441: PID {pid} \xB7 {state}",
  diagOnline: "\u0432\u0435\u0434\u0451\u0442 \u044D\u0442\u043E\u0442 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440",
  diagStandby: "\u0440\u0435\u0437\u0435\u0440\u0432\u043D\u044B\u0439 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440",
  diagHeartbeat: "\u0421\u0438\u0433\u043D\u0430\u043B \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u0438: {age} \u043D\u0430\u0437\u0430\u0434",
  diagNoHeartbeat: "\u0421\u0438\u0433\u043D\u0430\u043B \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u0438: \u043D\u0435\u0442",
  diagPoll: "\u041E\u043F\u0440\u043E\u0441 Telegram: {age} \u043D\u0430\u0437\u0430\u0434",
  diagUpdates: "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0435 \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u0435: {age} \u043D\u0430\u0437\u0430\u0434",
  diagTelegram: "Telegram API: {ms} \u043C\u0441",
  diagPending: "\u0416\u0434\u0443\u0442 \u043E\u0442\u0432\u0435\u0442\u0430 \u2014 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u044F: {perms}, \u0432\u043E\u043F\u0440\u043E\u0441\u044B: {forms}",
  diagEvents: "\u0421\u043E\u0431\u044B\u0442\u0438\u044F: {list}",
  diagMutes: "\u0421\u0435\u0439\u0447\u0430\u0441 \u0437\u0430\u0433\u043B\u0443\u0448\u0435\u043D\u043E: {count}",
  diagState: "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u0441\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u044F: {dir}",
  costTitle: "\u{1F4B5} \u0420\u0430\u0441\u0445\u043E\u0434 \u0438 \u043B\u0438\u043C\u0438\u0442\u044B",
  costToday: "\u0421\u0435\u0433\u043E\u0434\u043D\u044F: ${cost} \xB7 {sessions} \u0441\u0435\u0441\u0441.",
  costWeek: "7 \u0434\u043D\u0435\u0439: ${cost} \xB7 {sessions} \u0441\u0435\u0441\u0441.",
  costBudget: "\u041B\u0438\u043C\u0438\u0442: ${session} \u043D\u0430 \u0441\u0435\u0441\u0441\u0438\u044E \xB7 ${daily} \u0432 \u0434\u0435\u043D\u044C",
  costLeft: "\u041E\u0441\u0442\u0430\u043B\u043E\u0441\u044C \u0441\u0435\u0433\u043E\u0434\u043D\u044F: ${left} ({percent}%)",
  costNoBudget: "\u041B\u0438\u043C\u0438\u0442 \u0431\u044E\u0434\u0436\u0435\u0442\u0430 \u043D\u0435 \u0437\u0430\u0434\u0430\u043D.",
  // Карточка сессии и настройки в чате
  sessionCard: "\u{1F916} {session}\n{project} \xB7 {cost}\n{id}",
  archivedLabel: "\u{1F4E6} \u0412 \u0430\u0440\u0445\u0438\u0432\u0435",
  cardMuted: "\u{1F515} \u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u044B \u0434\u043E {until}",
  muteProjectButton: "\u{1F515} \u041F\u0440\u043E\u0435\u043A\u0442 \u043D\u0430 3 \u0447",
  settingsNotify: "\u{1F514} \u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F",
  backButton: "\u{1F519} \u041D\u0430\u0437\u0430\u0434",
  budgetCurrent: "\u0421\u0435\u0439\u0447\u0430\u0441: ${session} \u043D\u0430 \u0441\u0435\u0441\u0441\u0438\u044E \xB7 ${daily} \u0432 \u0434\u0435\u043D\u044C",
  // Управление сессией: модель, агент, контекст, экспорт, git, файлы
  sessionControls: "\u{1F6E0} \u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435",
  controlsTitle: "\u{1F6E0} {session}",
  controlsModelLine: "\u{1F9E0} \u041C\u043E\u0434\u0435\u043B\u044C: {model}",
  controlsEffortLine: "\u{1F39A} \u0423\u0441\u0438\u043B\u0438\u0435: {effort}",
  controlsAgentLine: "\u{1F916} \u0410\u0433\u0435\u043D\u0442: {agent}",
  controlsContextLine: "\u{1F4CA} \u041A\u043E\u043D\u0442\u0435\u043A\u0441\u0442: ~{used} / {limit} \u0442\u043E\u043A\u0435\u043D\u043E\u0432 ({percent}%)",
  controlsContextOnly: "\u{1F4CA} \u041A\u043E\u043D\u0442\u0435\u043A\u0441\u0442: ~{used} \u0442\u043E\u043A\u0435\u043D\u043E\u0432 \xB7 {messages} \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439",
  controlsContextNone: "\u{1F4CA} \u041A\u043E\u043D\u0442\u0435\u043A\u0441\u0442: \u043D\u0435\u0442 \u0434\u0430\u043D\u043D\u044B\u0445",
  controlsAutoHint: "\u0410\u0432\u0442\u043E\u0441\u0436\u0430\u0442\u0438\u0435: {value}",
  controlsModelButton: "\u{1F9E0} \u041C\u043E\u0434\u0435\u043B\u044C",
  controlsEffortButton: "\u{1F39A} \u0423\u0441\u0438\u043B\u0438\u0435",
  controlsAgentButton: "\u{1F916} \u0410\u0433\u0435\u043D\u0442",
  controlsExportButton: "\u{1F4C4} \u0422\u0440\u0430\u043D\u0441\u043A\u0440\u0438\u043F\u0442",
  controlsGitButton: "\u{1F33F} Git",
  controlsFilesButton: "\u{1F4C2} \u0424\u0430\u0439\u043B\u044B",
  modelPickerTitle: "\u{1F9E0} \u041C\u043E\u0434\u0435\u043B\u044C \xB7 {session}",
  modelPickerHint: "\u041D\u043E\u0432\u0430\u044F \u043C\u043E\u0434\u0435\u043B\u044C \u043F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u0441\u044F \u0441\u043E \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0435\u0433\u043E \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F.",
  modelNone: "\u0425\u043E\u0441\u0442 \u043D\u0435 \u0441\u043E\u043E\u0431\u0449\u0430\u0435\u0442 \u0441\u043F\u0438\u0441\u043E\u043A \u043C\u043E\u0434\u0435\u043B\u0435\u0439.",
  modelApplied: "\u041C\u043E\u0434\u0435\u043B\u044C: {name}",
  modelFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043C\u0435\u043D\u0438\u0442\u044C \u043C\u043E\u0434\u0435\u043B\u044C: {error}",
  agentPickerTitle: "\u{1F916} \u0410\u0433\u0435\u043D\u0442 \xB7 {session}",
  agentNone: "\u0425\u043E\u0441\u0442 \u043D\u0435 \u0441\u043E\u043E\u0431\u0449\u0430\u0435\u0442 \u0441\u043F\u0438\u0441\u043E\u043A \u0430\u0433\u0435\u043D\u0442\u043E\u0432.",
  agentApplied: "\u0410\u0433\u0435\u043D\u0442: {name}",
  agentFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u0430: {error}",
  exportCaption: "\u{1F4C4} \u0422\u0440\u0430\u043D\u0441\u043A\u0440\u0438\u043F\u0442 \xB7 {session}",
  exportEmpty: "\u0422\u0440\u0430\u043D\u0441\u043A\u0440\u0438\u043F\u0442 \u043F\u0443\u0441\u0442.",
  exportFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043E\u0431\u0440\u0430\u0442\u044C \u0442\u0440\u0430\u043D\u0441\u043A\u0440\u0438\u043F\u0442.",
  exportLinkCaption: "\u{1F4C4} {name}",
  gitTitle: "\u{1F33F} Git \xB7 {project}",
  gitBranchLine: "\u0412\u0435\u0442\u043A\u0430: {branch}",
  gitTrackingAhead: "\u2191{ahead}",
  gitTrackingBehind: "\u2193{behind}",
  gitLastCommit: "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u043A\u043E\u043C\u043C\u0438\u0442: {commit}",
  gitClean: "\u0420\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E \u0447\u0438\u0441\u0442\u043E\u0435.",
  gitChanged: "\u0418\u0437\u043C\u0435\u043D\u0451\u043D\u043D\u044B\u0435 \u0444\u0430\u0439\u043B\u044B: {count}",
  gitMoreFiles: "\u2026\u0438 \u0435\u0449\u0451 {count}",
  gitDiffStat: "\u0394 {stat}",
  gitCommitButton: "\u2705 \u041A\u043E\u043C\u043C\u0438\u0442",
  gitPushButton: "\u2B06\uFE0F \u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C",
  gitAskMessage: "\u270D\uFE0F \u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u043A\u043E\u043C\u043C\u0438\u0442\u0430 \u0434\u043B\u044F {project}.",
  gitCommitted: "\u2705 \u0417\u0430\u043A\u043E\u043C\u043C\u0438\u0447\u0435\u043D\u043E",
  gitCommitFailed: "\u041A\u043E\u043C\u043C\u0438\u0442 \u043D\u0435 \u0443\u0434\u0430\u043B\u0441\u044F: {error}",
  gitNothing: "\u041D\u0435\u0447\u0435\u0433\u043E \u043A\u043E\u043C\u043C\u0438\u0442\u0438\u0442\u044C.",
  gitPushConfirm: "\u2B06\uFE0F \u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043A\u043E\u043C\u043C\u0438\u0442\u044B \u0432 \u0443\u0434\u0430\u043B\u0451\u043D\u043D\u044B\u0439 \u0440\u0435\u043F\u043E\u0437\u0438\u0442\u043E\u0440\u0438\u0439?",
  gitPushed: "\u2B06\uFE0F \u041E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043E",
  gitPushFailed: "\u041E\u0442\u043F\u0440\u0430\u0432\u043A\u0430 \u043D\u0435 \u0443\u0434\u0430\u043B\u0430\u0441\u044C: {error}",
  gitNoRepo: "\u042D\u0442\u0430 \u043F\u0430\u043F\u043A\u0430 \u043F\u0440\u043E\u0435\u043A\u0442\u0430 \u043D\u0435 \u044F\u0432\u043B\u044F\u0435\u0442\u0441\u044F git-\u0440\u0435\u043F\u043E\u0437\u0438\u0442\u043E\u0440\u0438\u0435\u043C.",
  worktreesButton: "\u{1F333} \u0420\u0430\u0431\u043E\u0447\u0438\u0435 \u0434\u0435\u0440\u0435\u0432\u044C\u044F",
  worktreesTitle: "\u{1F333} <b>\u0420\u0430\u0431\u043E\u0447\u0438\u0435 \u0434\u0435\u0440\u0435\u0432\u044C\u044F \xB7 {project}</b>",
  worktreesMain: "\u{1F332} \u043E\u0441\u043D\u043E\u0432\u043D\u043E\u0435",
  worktreesCurrent: "\u{1F4CD} \u0442\u0435\u043A\u0443\u0449\u0435\u0435",
  worktreesDirty: "\u270F\uFE0F {count}",
  worktreesLocked: "\u{1F512} \u0437\u0430\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u043E",
  worktreesPrunable: "\u26A0\uFE0F \u043F\u0430\u043F\u043A\u0430 \u043F\u0440\u043E\u043F\u0430\u043B\u0430",
  worktreesHint: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043D\u0430 \u0440\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0435\u0433\u043E \u0438\u043B\u0438 \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0442\u0430\u043C \u0437\u0430\u0434\u0430\u0447\u0443.",
  worktreesMore: "\u2026\u0438 \u0435\u0449\u0451 {count}",
  worktreeDetached: "\u043E\u0442\u0441\u043E\u0435\u0434\u0438\u043D\u0451\u043D\u043D\u044B\u0439 HEAD {head}",
  worktreeCardTitle: "\u{1F333} <b>{branch}</b>",
  worktreePathLine: "\u{1F4C1} <code>{path}</code>",
  worktreeHeadLine: "\u{1F516} HEAD: <code>{head}</code>",
  worktreeMainBadge: "\u{1F332} \u041E\u0441\u043D\u043E\u0432\u043D\u043E\u0435 \u0440\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E",
  worktreeCurrentBadge: "\u{1F4CD} \u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0435\u043A\u0442",
  worktreeLockedLine: "\u{1F512} \u0417\u0430\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u043E{reason}",
  worktreePrunableLine: "\u26A0\uFE0F \u041F\u0430\u043F\u043A\u0430 \u043E\u0442\u0441\u0443\u0442\u0441\u0442\u0432\u0443\u0435\u0442 \u2014 \u0437\u0430\u043F\u0438\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C",
  worktreeTaskButton: "\u{1F195} \u0417\u0430\u0434\u0430\u0447\u0430 \u0437\u0434\u0435\u0441\u044C",
  worktreeRemoveButton: "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C",
  worktreeRemoveConfirm: "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0440\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E <b>{name}</b>? \u0415\u0441\u043B\u0438 \u0435\u0441\u0442\u044C \u043D\u0435\u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F, \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u0431\u0443\u0434\u0435\u0442 \u043E\u0442\u043A\u043B\u043E\u043D\u0435\u043D\u043E.",
  worktreeRemoved: "\u{1F5D1} \u0420\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E \u0443\u0434\u0430\u043B\u0435\u043D\u043E.",
  worktreeRemoveFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0443\u0434\u0430\u043B\u0438\u0442\u044C \u0440\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E: {error}",
  worktreeNewButton: "\u2795 \u041D\u043E\u0432\u043E\u0435 \u0440\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E",
  worktreeAskBranch: "\u{1F33F} \u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0438\u043C\u044F \u0432\u0435\u0442\u043A\u0438 \u0434\u043B\u044F \u043D\u043E\u0432\u043E\u0433\u043E \u0440\u0430\u0431\u043E\u0447\u0435\u0433\u043E \u0434\u0435\u0440\u0435\u0432\u0430 \u043F\u0440\u043E\u0435\u043A\u0442\u0430 <b>{project}</b> \u2014 \u043F\u0430\u043F\u043A\u0430 \u0431\u0443\u0434\u0435\u0442 \u0441\u043E\u0437\u0434\u0430\u043D\u0430 \u0440\u044F\u0434\u043E\u043C \u0441 \u043F\u0440\u043E\u0435\u043A\u0442\u043E\u043C.",
  worktreeBadBranch: "{name} \u2014 \u043D\u0435\u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u043E\u0435 \u0438\u043C\u044F \u0432\u0435\u0442\u043A\u0438.",
  worktreePathExists: "\u041F\u0430\u043F\u043A\u0430 <code>{path}</code> \u0443\u0436\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442.",
  worktreeCreated: "\u{1F333} \u0420\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E \u0441\u043E\u0437\u0434\u0430\u043D\u043E: <b>{branch}</b> \xB7 <code>{path}</code>",
  worktreeCreateFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u0440\u0430\u0431\u043E\u0447\u0435\u0435 \u0434\u0435\u0440\u0435\u0432\u043E: {error}",
  worktreeTaskAsk: "\u270D\uFE0F \u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0437\u0430\u0434\u0430\u0447\u0443 \u0434\u043B\u044F <b>{project}</b> \xB7 <code>{branch}</code>.",
  worktreePruneButton: "\u{1F9F9} \u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u043F\u0440\u043E\u043F\u0430\u0432\u0448\u0438\u0435",
  worktreePruned: "\u{1F9F9} \u0423\u0441\u0442\u0430\u0440\u0435\u0432\u0448\u0438\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u0440\u0430\u0431\u043E\u0447\u0438\u0445 \u0434\u0435\u0440\u0435\u0432\u044C\u0435\u0432 \u0443\u0434\u0430\u043B\u0435\u043D\u044B.",
  worktreePruneFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C: {error}",
  filesTitle: "\u{1F4C2} {project}",
  filesHint: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043D\u0430 \u043F\u0430\u043F\u043A\u0443, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0435\u0451, \u0438\u043B\u0438 \u043D\u0430 \u0444\u0430\u0439\u043B, \u0447\u0442\u043E\u0431\u044B \u0441\u043A\u0430\u0447\u0430\u0442\u044C (\u0434\u043E 20 \u041C\u0411).",
  filesEmpty: "\u041F\u0430\u043F\u043A\u0430 \u043F\u0443\u0441\u0442\u0430.",
  filesUpButton: "\u2B06\uFE0F \u0412\u0432\u0435\u0440\u0445",
  filesTooBig: "\u0424\u0430\u0439\u043B \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u043E\u0439 (\u043C\u0430\u043A\u0441\u0438\u043C\u0443\u043C 20 \u041C\u0411).",
  filesGone: "\u0424\u0430\u0439\u043B\u0430 \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0435\u0442.",
  filesUnsafe: "\u041F\u0443\u0442\u044C \u0432\u043D\u0435 \u043F\u0430\u043F\u043A\u0438 \u043F\u0440\u043E\u0435\u043A\u0442\u0430.",
  settingsQuiet: "\u{1F319} \u0422\u0438\u0445\u0438\u0435 \u0447\u0430\u0441\u044B",
  quietTitle: "\u{1F319} \u0422\u0438\u0445\u0438\u0435 \u0447\u0430\u0441\u044B",
  quietHint: "\u0412\u043D\u0443\u0442\u0440\u0438 \u043E\u043A\u043D\u0430 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u043E \u0445\u043E\u0434\u0435 \u0440\u0430\u0431\u043E\u0442\u044B \u043D\u0435 \u043F\u0440\u0438\u0445\u043E\u0434\u044F\u0442. \u0417\u0430\u043F\u0440\u043E\u0441\u044B \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u0438 \u0432\u043E\u043F\u0440\u043E\u0441\u044B \u043F\u0440\u0438\u0445\u043E\u0434\u044F\u0442 \u0432\u0441\u0435\u0433\u0434\u0430.",
  quietOff: "\u0412\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u043E",
  quietPresetNight: "22:00\u201308:00",
  quietPresetLate: "23:00\u201307:00",
  quietPresetMidnight: "00:00\u201307:00",
  quietApplied: "\u0422\u0438\u0445\u0438\u0435 \u0447\u0430\u0441\u044B: {range}",
  quietOffToast: "\u0422\u0438\u0445\u0438\u0435 \u0447\u0430\u0441\u044B \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u044B",
  settingsContext: "\u{1F9E0} \u041A\u043E\u043D\u0442\u0435\u043A\u0441\u0442",
  contextTitle: "\u{1F9E0} \u0410\u0432\u0442\u043E\u0441\u0436\u0430\u0442\u0438\u0435 \u043A\u043E\u043D\u0442\u0435\u043A\u0441\u0442\u0430",
  contextHint: "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0441\u0436\u0438\u043C\u0430\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438 \u043F\u0435\u0440\u0435\u0434 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C, \u043A\u043E\u0433\u0434\u0430 \u043E\u0446\u0435\u043D\u043A\u0430 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438 \u043A\u043E\u043D\u0442\u0435\u043A\u0441\u0442\u0430 \u043F\u0440\u0435\u0432\u044B\u0448\u0430\u0435\u0442 \u043F\u043E\u0440\u043E\u0433.",
  contextOff: "\u0412\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u043E",
  contextApplied: "\u0410\u0432\u0442\u043E\u0441\u0436\u0430\u0442\u0438\u0435 \u043F\u0440\u0438 {percent}%",
  ttsDigestToggle: "\u{1F50A} \u041E\u0437\u0432\u0443\u0447\u0438\u0432\u0430\u0442\u044C \u0434\u0430\u0439\u0434\u0436\u0435\u0441\u0442",
  ttsDigestEnabled: "\u041E\u0437\u0432\u0443\u0447\u043A\u0430 \u0434\u0430\u0439\u0434\u0436\u0435\u0441\u0442\u0430 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0430",
  ttsDigestDisabled: "\u041E\u0437\u0432\u0443\u0447\u043A\u0430 \u0434\u0430\u0439\u0434\u0436\u0435\u0441\u0442\u0430 \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u0430",
  scheduleRepeatButton: "\u{1F501} \u041F\u043E\u0432\u0442\u043E\u0440",
  scheduleRepeatTitle: "\u{1F501} \u041F\u043E\u0432\u0442\u043E\u0440 \xB7 {text}",
  scheduleRepeatHint: "\u0417\u0430\u0434\u0430\u0447\u0430 \u0441\u0442\u0430\u0432\u0438\u0442\u0441\u044F \u0432 \u043E\u0447\u0435\u0440\u0435\u0434\u044C \u0437\u0430\u043D\u043E\u0432\u043E \u043F\u043E\u0441\u043B\u0435 \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0437\u0430\u043F\u0443\u0441\u043A\u0430.",
  scheduleRepeatOffLabel: "\u26D4 \u0411\u0435\u0437 \u043F\u043E\u0432\u0442\u043E\u0440\u0430",
  scheduleRepeatHourlyLabel: "\u{1F501} \u041A\u0430\u0436\u0434\u044B\u0439 \u0447\u0430\u0441",
  scheduleRepeatDailyLabel: "\u{1F305} \u0415\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u043E \u0432 09:00",
  scheduleRepeatOffToast: "\u041F\u043E\u0432\u0442\u043E\u0440 \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D",
  scheduleRepeatHourlyToast: "\u041F\u043E\u0432\u0442\u043E\u0440 \u043A\u0430\u0436\u0434\u044B\u0439 \u0447\u0430\u0441",
  scheduleRepeatDailyToast: "\u041F\u043E\u0432\u0442\u043E\u0440 \u0435\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u043E \u0432 09:00",
  scheduleRepeatLine: "\u{1F501} {value}",
  scheduleRepeatsHourly: "\u043A\u0430\u0436\u0434\u044B\u0439 \u0447\u0430\u0441",
  scheduleRepeatsDaily: "\u0435\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u043E \u0432 09:00",
  // Вложения
  attachHint: "\u0424\u0430\u0439\u043B \u0443\u0439\u0434\u0451\u0442 \u0432 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u0443\u044E \u0438\u043B\u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u0430\u043A\u0442\u0438\u0432\u043D\u0443\u044E \u0441\u0435\u0441\u0441\u0438\u044E; \u0435\u0441\u043B\u0438 \u0441\u0435\u0441\u0441\u0438\u0439 \u043D\u0435\u0442, \u0431\u043E\u0442 \u0441\u043E\u0437\u0434\u0430\u0441\u0442 \u043D\u043E\u0432\u0443\u044E \u0437\u0430\u0434\u0430\u0447\u0443.",
  attachOnlyPrompt: "\u{1F4CE} \u041F\u0440\u0438\u043A\u0440\u0435\u043F\u043B\u0451\u043D\u043D\u044B\u0439 \u0444\u0430\u0439\u043B",
  attachTooBig: "\u0424\u0430\u0439\u043B \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u043E\u0439 \u2014 Telegram-\u0431\u043E\u0442 \u0441\u043A\u0430\u0447\u0438\u0432\u0430\u0435\u0442 \u0444\u0430\u0439\u043B\u044B \u0434\u043E 20 \u041C\u0411.",
  attachFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043A\u0430\u0447\u0430\u0442\u044C \u0444\u0430\u0439\u043B \u0438\u0437 Telegram.",
  voiceUnsupported: "\u0413\u043E\u043B\u043E\u0441\u043E\u0432\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u044E\u0442\u0441\u044F \u2014 \u043E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0442\u0435\u043A\u0441\u0442 \u0438\u043B\u0438 \u0444\u0430\u0439\u043B.",
  attachSent: "\u{1F4CE} \u0424\u0430\u0439\u043B \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D \u0432 {session}",
  attachHelp: [
    "\u{1F4CE} <b>\u0424\u043E\u0442\u043E, \u0432\u0438\u0434\u0435\u043E, \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0438 \u0444\u0430\u0439\u043B\u044B \u0434\u043B\u044F \u0430\u0433\u0435\u043D\u0442\u0430</b>",
    "1. \u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u0444\u043E\u0442\u043E, \u0432\u0438\u0434\u0435\u043E, \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0438\u043B\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u2014 \u0444\u0430\u0439\u043B \u043F\u043E\u043F\u0430\u0434\u0451\u0442 \u0432 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u0443\u044E \u0438\u043B\u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044E\u044E \u0430\u043A\u0442\u0438\u0432\u043D\u0443\u044E \u0441\u0435\u0441\u0441\u0438\u044E.",
    "2. \u0415\u0441\u043B\u0438 \u0441\u0435\u0441\u0441\u0438\u0439 \u0435\u0449\u0451 \u043D\u0435\u0442, \u0431\u043E\u0442 \u0441\u043E\u0437\u0434\u0430\u0441\u0442 \u043D\u043E\u0432\u0443\u044E \u0437\u0430\u0434\u0430\u0447\u0443 \u0432 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u043C \u043F\u0440\u043E\u0435\u043A\u0442\u0435 \u0438 \u043F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442 \u0444\u0430\u0439\u043B \u043A \u043D\u0435\u0439.",
    "3. \u041E\u0442\u0432\u0435\u0442\u044C\u0442\u0435 \u043D\u0430 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435 \u0438\u043B\u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u0435\u0441\u0441\u0438\u044E \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \xAB\u270D\uFE0F \u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C\xBB \u2014 \u0444\u0430\u0439\u043B \u0443\u0439\u0434\u0451\u0442 \u0438\u043C\u0435\u043D\u043D\u043E \u0432 \u043D\u0435\u0451.",
    "4. \u041D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0444\u043E\u0442\u043E \u0438\u043B\u0438 \u0432\u0438\u0434\u0435\u043E, \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0445 \u0432\u043C\u0435\u0441\u0442\u0435, \u043F\u0440\u0438\u0434\u0443\u0442 \u043A\u0430\u043A \u043E\u0434\u043D\u0430 \u0437\u0430\u0434\u0430\u0447\u0430-\u0430\u043B\u044C\u0431\u043E\u043C; \u043F\u043E\u0434\u043F\u0438\u0441\u044C \u0441\u0442\u0430\u043D\u0435\u0442 \u0442\u0435\u043A\u0441\u0442\u043E\u043C \u0437\u0430\u043F\u0440\u043E\u0441\u0430.",
    "5. \u0413\u043E\u043B\u043E\u0441\u043E\u0432\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0431\u043E\u0442 \u0441\u043D\u0430\u0447\u0430\u043B\u0430 \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0451\u0442 \u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u0443 \u0443\u0436\u0435 \u0442\u0435\u043A\u0441\u0442\u043E\u043C.",
    "\u041E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F: \u0434\u043E 20 \u041C\u0411. \u0421\u043F\u043E\u0441\u043E\u0431\u043D\u043E\u0441\u0442\u044C \u043F\u043E\u043D\u0438\u043C\u0430\u0442\u044C \u0430\u0443\u0434\u0438\u043E \u0438 \u0432\u0438\u0434\u0435\u043E \u0437\u0430\u0432\u0438\u0441\u0438\u0442 \u043E\u0442 \u043C\u043E\u0434\u0435\u043B\u0438; \u0435\u0441\u043B\u0438 \u0445\u043E\u0441\u0442 \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u0442 \u0444\u0430\u0439\u043B \u2014 \u043F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u0442\u0435\u043A\u0441\u0442 \u0438\u043B\u0438 \u0444\u043E\u0442\u043E."
  ].join("\n"),
  attachVoicePrompt: "\u{1F3A4} \u0412\u043E \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u0438 \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435. \u0415\u0441\u043B\u0438 \u0443\u043C\u0435\u0435\u0448\u044C \u043F\u043E\u043D\u0438\u043C\u0430\u0442\u044C \u0430\u0443\u0434\u0438\u043E \u2014 \u0440\u0430\u0441\u0448\u0438\u0444\u0440\u0443\u0439 \u0438 \u043E\u0442\u0432\u0435\u0442\u044C; \u0435\u0441\u043B\u0438 \u043D\u0435\u0442, \u0441\u043A\u0430\u0436\u0438 \u043E\u0431 \u044D\u0442\u043E\u043C \u0438 \u043F\u043E\u043F\u0440\u043E\u0441\u0438 \u0442\u0435\u043A\u0441\u0442.",
  attachVideoPrompt: "\u{1F3AC} \u0412\u043E \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u0438 \u0432\u0438\u0434\u0435\u043E. \u0415\u0441\u043B\u0438 \u0443\u043C\u0435\u0435\u0448\u044C \u043F\u043E\u043D\u0438\u043C\u0430\u0442\u044C \u0432\u0438\u0434\u0435\u043E \u2014 \u043E\u043F\u0438\u0448\u0438 \u0433\u043B\u0430\u0432\u043D\u043E\u0435 \u0438 \u043E\u0442\u0432\u0435\u0442\u044C; \u0435\u0441\u043B\u0438 \u043D\u0435\u0442, \u0441\u043A\u0430\u0436\u0438 \u043E\u0431 \u044D\u0442\u043E\u043C \u0438 \u043F\u043E\u043F\u0440\u043E\u0441\u0438 \u0442\u0435\u043A\u0441\u0442.",
  attachRejected: "\u26A0\uFE0F \u0425\u043E\u0441\u0442 \u043D\u0435 \u043F\u0440\u0438\u043D\u044F\u043B \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u2014 \u0441\u043A\u043E\u0440\u0435\u0435 \u0432\u0441\u0435\u0433\u043E, \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u0430\u044F \u043C\u043E\u0434\u0435\u043B\u044C \u043D\u0435 \u043F\u043E\u043D\u0438\u043C\u0430\u0435\u0442 \u0430\u0443\u0434\u0438\u043E/\u0432\u0438\u0434\u0435\u043E. \u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u0441\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435 \u0442\u0435\u043A\u0441\u0442\u043E\u043C \u0438\u043B\u0438 \u0444\u043E\u0442\u043E.",
  artifactsCaption: "\u{1F4CE} {name}",
  filesButton: "\u{1F4CE} \u0424\u0430\u0439\u043B\u044B",
  artifactsEmpty: "\u0412 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u043C \u043E\u0442\u0432\u0435\u0442\u0435 \u043D\u0435\u0442 \u0444\u0430\u0439\u043B\u043E\u0432.",
  attachAlbumPrompt: "\u{1F4CE} \u0410\u043B\u044C\u0431\u043E\u043C: \u0444\u0430\u0439\u043B\u043E\u0432 \u2014 {count}",
  transcriptLabel: "\u{1F3A4} \u0420\u0430\u0441\u0448\u0438\u0444\u0440\u043E\u0432\u043A\u0430:",
  speakButton: "\u{1F50A} \u041E\u0437\u0432\u0443\u0447\u0438\u0442\u044C",
  ttsCaption: "\u{1F50A} \u041E\u0437\u0432\u0443\u0447\u0435\u043D\u043D\u044B\u0439 \u043E\u0442\u0432\u0435\u0442",
  ttsPreparing: "\u0421\u0438\u043D\u0442\u0435\u0437\u0438\u0440\u0443\u044E \u0440\u0435\u0447\u044C\u2026",
  ttsEmpty: "\u0412 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u043C \u043E\u0442\u0432\u0435\u0442\u0435 \u043D\u0435\u0442 \u0442\u0435\u043A\u0441\u0442\u0430 \u0434\u043B\u044F \u043E\u0437\u0432\u0443\u0447\u043A\u0438.",
  ttsFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u0438\u043D\u0442\u0435\u0437\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0440\u0435\u0447\u044C. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0433\u043E\u043B\u043E\u0441\u0430.",
  ttsDisabled: "\u041E\u0437\u0432\u0443\u0447\u043A\u0430 \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u0430 \u2014 \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0435\u0451 \u0432 \xAB\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u2192 \u041E\u0437\u0432\u0443\u0447\u043A\u0430\xBB.",
  ttsEnabledToast: "\u041E\u0437\u0432\u0443\u0447\u043A\u0430 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0430",
  ttsDisabledToast: "\u041E\u0437\u0432\u0443\u0447\u043A\u0430 \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u0430",
  ttsAutoOn: "\u0410\u0432\u0442\u043E\u043E\u0437\u0432\u0443\u0447\u043A\u0430 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0430",
  ttsAutoOff: "\u0410\u0432\u0442\u043E\u043E\u0437\u0432\u0443\u0447\u043A\u0430 \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u0430",
  ttsVoiceApplied: "\u0413\u043E\u043B\u043E\u0441: {voice}",
  ttsHint: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \xAB\u{1F50A} \u041E\u0437\u0432\u0443\u0447\u0438\u0442\u044C\xBB \u043F\u043E\u0434 \u043E\u0442\u0432\u0435\u0442\u043E\u043C \u0438\u043B\u0438 \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0430\u0432\u0442\u043E\u043E\u0437\u0432\u0443\u0447\u043A\u0443. \u0414\u0432\u0438\u0436\u043E\u043A: \u043D\u0435\u0439\u0440\u043E\u0441\u0435\u0442\u0435\u0432\u043E\u0439 Piper (\u043E\u0444\u043B\u0430\u0439\u043D, MP3), \u0440\u0435\u0437\u0435\u0440\u0432 \u2014 edge-tts; ffmpeg \u043D\u0435 \u043D\u0443\u0436\u0435\u043D.",
  // Прогресс
  progressTitle: "\u23F3 \u0420\u0430\u0431\u043E\u0442\u0430\u0435\u0442\u2026",
  progressLine: "{session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  progressSubagents: "\u{1F33F} \u0421\u0443\u0431\u0430\u0433\u0435\u043D\u0442\u043E\u0432: {count} \xB7 ${cost}",
  // Подробная сводка
  digestWeeklyHeader: "\u{1F4C5} \u0421\u0432\u043E\u0434\u043A\u0430 \u0437\u0430 \u043D\u0435\u0434\u0435\u043B\u044E",
  digestComparedMore: "\u25B2 {percent}% \u043A \u043F\u0440\u043E\u0448\u043B\u043E\u043C\u0443 \u043F\u0435\u0440\u0438\u043E\u0434\u0443",
  digestComparedLess: "\u25BC {percent}% \u043A \u043F\u0440\u043E\u0448\u043B\u043E\u043C\u0443 \u043F\u0435\u0440\u0438\u043E\u0434\u0443",
  digestNoPrev: "\u041D\u0435\u0442 \u0434\u0430\u043D\u043D\u044B\u0445 \u0437\u0430 \u043F\u0440\u043E\u0448\u043B\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434",
  digestTopHeader: "\u0421\u0430\u043C\u044B\u0435 \u0434\u043E\u0440\u043E\u0433\u0438\u0435 \u0441\u0435\u0441\u0441\u0438\u0438:",
  digestTopLine: "\u2022 {project}: {title} \u2014 ${cost}",
  // Вопросы с множественным выбором
  questionDone: "\u2705 \u0413\u043E\u0442\u043E\u0432\u043E",
  questionSelected: "\u0412\u044B\u0431\u0440\u0430\u043D\u043E: {count}",
  questionNeedOne: "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0445\u043E\u0442\u044F \u0431\u044B \u043E\u0434\u0438\u043D \u0432\u0430\u0440\u0438\u0430\u043D\u0442.",
  questionTooMany: "\u0412\u044B\u0431\u0440\u0430\u043D\u043E \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u043D\u043E\u0433\u043E \u0432\u0430\u0440\u0438\u0430\u043D\u0442\u043E\u0432.",
  questionToggleHint: "\u041D\u0430\u0436\u0438\u043C\u0430\u0439\u0442\u0435 \u0432\u0430\u0440\u0438\u0430\u043D\u0442\u044B, \u0437\u0430\u0442\u0435\u043C \xAB\u0413\u043E\u0442\u043E\u0432\u043E\xBB.",
  // Режим отправки в работающую сессию
  settingsDelivery: "\u{1F4E8} \u0420\u0435\u0436\u0438\u043C \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438",
  deliveryTitle: "\u{1F4E8} \u041E\u0442\u043F\u0440\u0430\u0432\u043A\u0430 \u0432 \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0449\u0443\u044E \u0441\u0435\u0441\u0441\u0438\u044E",
  deliverySteer: "\u26A1 \u0421\u0440\u0430\u0437\u0443 (\u0432\u043A\u043B\u0438\u043D\u0438\u0442\u044C\u0441\u044F)",
  deliveryQueue: "\u{1F550} \u0412 \u043E\u0447\u0435\u0440\u0435\u0434\u044C (\u043F\u043E\u0441\u043B\u0435 \u043E\u0442\u0432\u0435\u0442\u0430)",
  deliverySteerShort: "\u0421\u0440\u0430\u0437\u0443",
  deliveryQueueShort: "\u0412 \u043E\u0447\u0435\u0440\u0435\u0434\u044C",
  deliveryHint: "\u0414\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0434\u043B\u044F \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439, \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0445 \u0432 \u0443\u0436\u0435 \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0449\u0443\u044E \u0441\u0435\u0441\u0441\u0438\u044E. \xAB\u0421\u0440\u0430\u0437\u0443\xBB \u043F\u0435\u0440\u0435\u0434\u0430\u0451\u0442 \u0442\u0435\u043A\u0441\u0442 \u043F\u0440\u0438 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0435\u043C \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0438 \u043A \u043C\u043E\u0434\u0435\u043B\u0438, \xAB\u0412 \u043E\u0447\u0435\u0440\u0435\u0434\u044C\xBB \u0436\u0434\u0451\u0442 \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0438\u044F \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u043E\u0442\u0432\u0435\u0442\u0430.",
  deliverySteerSaved: "\u0420\u0435\u0436\u0438\u043C: \u0441\u0440\u0430\u0437\u0443",
  deliveryQueueSaved: "\u0420\u0435\u0436\u0438\u043C: \u0432 \u043E\u0447\u0435\u0440\u0435\u0434\u044C",
  // Сохранённые шаблоны задач
  menuTemplates: "\u{1F4CB} \u0428\u0430\u0431\u043B\u043E\u043D\u044B",
  commandTemplates: "\u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0448\u0430\u0431\u043B\u043E\u043D\u044B \u0437\u0430\u0434\u0430\u0447",
  templateSaveButton: "\u{1F4BE} \u0412 \u0448\u0430\u0431\u043B\u043E\u043D",
  templateAskName: "\u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0434\u043B\u044F \u0448\u0430\u0431\u043B\u043E\u043D\u0430.",
  templateSaved: "\u0428\u0430\u0431\u043B\u043E\u043D \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D: {name}",
  templatesTitle: "\u{1F4CB} \u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0448\u0430\u0431\u043B\u043E\u043D\u044B",
  templatesEmpty: "\u0428\u0430\u0431\u043B\u043E\u043D\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442. \u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u0437\u0430\u0434\u0430\u0447\u0443 \u0438 \u043D\u0430\u0436\u043C\u0438\u0442\u0435 \xAB\u{1F4BE} \u0412 \u0448\u0430\u0431\u043B\u043E\u043D\xBB \u043F\u043E\u0434 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435\u043C.",
  templateCardTitle: "\u{1F4CB} {name}",
  templateRunNow: "\u25B6\uFE0F \u0417\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C",
  templateIn1h: "\u23F0 \u0427\u0435\u0440\u0435\u0437 \u0447\u0430\u0441",
  templateDelete: "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C",
  templateDeleted: "\u0428\u0430\u0431\u043B\u043E\u043D \u0443\u0434\u0430\u043B\u0451\u043D",
  templateListButton: "\u{1F4CB} \u0412\u0441\u0435 \u0448\u0430\u0431\u043B\u043E\u043D\u044B",
  scheduledPage: "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 {page}/{pages}",
  scheduleRunNow: "\u25B6\uFE0F \u0417\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0441\u0435\u0439\u0447\u0430\u0441",
  scheduleSnooze1h: "\u23F0 +1 \u0447\u0430\u0441",
  scheduleSnoozed: "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043E \u043D\u0430 1 \u0447\u0430\u0441",
  templateRenameButton: "\u270F\uFE0F \u041F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u0442\u044C",
  templateAskRename: "\u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u043D\u043E\u0432\u043E\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0434\u043B\u044F \u0448\u0430\u0431\u043B\u043E\u043D\u0430 {name}.",
  templateRenamed: "\u0428\u0430\u0431\u043B\u043E\u043D \u043F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u043D: {name}",
  menuDigest: "\u{1F4CA} \u0414\u0430\u0439\u0434\u0436\u0435\u0441\u0442",
  commandDigest: "\u0414\u0430\u0439\u0434\u0436\u0435\u0441\u0442 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430 \u0434\u0435\u043D\u044C, \u0432\u0447\u0435\u0440\u0430 \u0438\u043B\u0438 \u043D\u0435\u0434\u0435\u043B\u044E",
  digestDayButton: "\u{1F4C5} \u0421\u0435\u0433\u043E\u0434\u043D\u044F",
  digestWeekButton: "\u{1F5D3} \u041D\u0435\u0434\u0435\u043B\u044F",
  scheduleSnooze3h: "\u23F0 +3 \u0447\u0430\u0441\u0430",
  scheduleSnoozeTomorrow: "\u{1F305} \u0417\u0430\u0432\u0442\u0440\u0430 \u0432 09:00",
  scheduleSnoozed3h: "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043E \u043D\u0430 3 \u0447\u0430\u0441\u0430",
  scheduleSnoozedTomorrow: "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043E \u0434\u043E \u0437\u0430\u0432\u0442\u0440\u0430, 09:00",
  scheduleEditButton: "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0442\u0435\u043A\u0441\u0442",
  scheduleEditAsk: "\u270F\uFE0F \u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u043D\u043E\u0432\u044B\u0439 \u0442\u0435\u043A\u0441\u0442 \u0437\u0430\u0434\u0430\u0447\u0438.",
  templateEditButton: "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0442\u0435\u043A\u0441\u0442",
  templateAskEdit: "\u041F\u0440\u0438\u0448\u043B\u0438\u0442\u0435 \u043D\u043E\u0432\u044B\u0439 \u0442\u0435\u043A\u0441\u0442 \u0434\u043B\u044F \u0448\u0430\u0431\u043B\u043E\u043D\u0430 {name}.",
  digestYesterdayHeader: "\u{1F4C5} \u0421\u0432\u043E\u0434\u043A\u0430 \u0437\u0430 \u0432\u0447\u0435\u0440\u0430",
  digestYesterdayButton: "\u23EA \u0412\u0447\u0435\u0440\u0430",
  templateTomorrow: "\u{1F305} \u0417\u0430\u0432\u0442\u0440\u0430 \u0432 09:00"
};

// src2/i18n/zh.ts
var zh = {
  // 标题与标签
  permission: "\u{1F510} \u6743\u9650\u8BF7\u6C42",
  question: "\u2753 \u95EE\u9898",
  completed: "\u2705 \u4EFB\u52A1\u5DF2\u5B8C\u6210",
  failed: "\u274C \u4EFB\u52A1\u5931\u8D25",
  cancelled: "\u23F9 \u4EFB\u52A1\u5DF2\u53D6\u6D88",
  project: "\u9879\u76EE",
  session: "\u4F1A\u8BDD",
  eventsLabel: "\u4E8B\u4EF6",
  ignoreLabel: "\u5DF2\u5FFD\u7565",
  ignoreTitles: "\u6807\u9898",
  ignoreAgents: "\u667A\u80FD\u4F53",
  ignoreNone: "\u65E0",
  empty: "\uFF08\u65E0\u8BE6\u60C5\uFF09",
  // 权限按钮与结果
  answerOnce: "\u4EC5\u5141\u8BB8\u4E00\u6B21",
  answerAlways: "\u59CB\u7EC8\u5141\u8BB8",
  answerReject: "\u62D2\u7EDD",
  doneAllowed: "\u2705 \u5DF2\u5141\u8BB8\uFF08{decision}\uFF09",
  doneRejected: "\u{1F6AB} \u5DF2\u62D2\u7EDD",
  doneCancelled: "\u23F9 \u5DF2\u53D6\u6D88",
  decisionOnce: "\u4E00\u6B21",
  decisionAlways: "\u59CB\u7EC8",
  decisionReject: "\u62D2\u7EDD",
  // 问题按钮与结果
  doneAnswered: "\u2705 \u5DF2\u901A\u8FC7 Telegram \u56DE\u7B54",
  doneAnsweredElsewhere: "\u2705 \u5DF2\u5728 OpenCode \u4E2D\u56DE\u7B54",
  doneSkipped: "\u23F9 \u5DF2\u901A\u8FC7 Telegram \u8DF3\u8FC7",
  questionSkip: "\u23F9 \u8DF3\u8FC7",
  answeredInTerminal: "\u5DF2\u5728\u7EC8\u7AEF\u4E2D\u56DE\u7B54",
  expiredOrStale: "\u5DF2\u8FC7\u671F\u6216\u5DF2\u5728\u5176\u4ED6\u5730\u65B9\u56DE\u7B54",
  // 终端回退提示
  answerInTerminal: "\u2328\uFE0F \u8BF7\u5728\u7EC8\u7AEF\u4E2D\u56DE\u7B54 \u2014 \u6B64\u95EE\u9898\u7C7B\u578B\u4E0D\u652F\u6301\u70B9\u51FB\u56DE\u7B54\u3002",
  permissionAnswerInTerminal: "\u2328\uFE0F \u8BF7\u5728\u7EC8\u7AEF\u4E2D\u56DE\u7B54 \u2014 \u6B64\u901A\u77E5\u4E0D\u652F\u6301\u70B9\u51FB\u56DE\u7B54\u3002",
  replyFailedRetry: "\u53D1\u9001\u56DE\u590D\u5931\u8D25 \u2014 \u8BF7\u91CD\u8BD5\u70B9\u51FB\u6216\u5728\u7EC8\u7AEF\u4E2D\u56DE\u7B54\u3002",
  answerNotTappable: "\u2328\uFE0F \u65E0\u6CD5\u901A\u8FC7\u70B9\u51FB\u53D1\u9001\u6B64\u56DE\u7B54 \u2014 \u8BF7\u5728\u7EC8\u7AEF\u4E2D\u56DE\u7B54\u3002",
  answerWithButtons: "\u{1F446} \u5728\u4E0B\u65B9\u56DE\u7B54 \u2014 \u5355\u51FB\u5373\u53EF\u53D1\u9001\u7ED9\u667A\u80FD\u4F53\uFF0C\u7EDD\u4E0D\u4F1A\u81EA\u52A8\u63D0\u4EA4\u3002",
  // 机器人命令
  start: [
    "\u{1F916} <b>opencode-telegram-notify</b> \u5DF2\u4E0A\u7EBF\u3002",
    "\u804A\u5929 ID\uFF1A<code>{chatId}</code>",
    "\u4F60\u5C06\u6536\u5230\u6743\u9650\u8BF7\u6C42\u3001\u95EE\u9898\u548C\u4EFB\u52A1\u751F\u547D\u5468\u671F\u901A\u77E5\u3002",
    "\u6743\u9650\u6309\u94AE\u4EC5\u652F\u6301\u70B9\u51FB\uFF1A\u7EDD\u4E0D\u4F1A\u81EA\u52A8\u6279\u51C6\u3002"
  ].join("\n"),
  help: [
    "\u{1F916} <b>\u8FD9\u4E2A\u673A\u5668\u4EBA\u80FD\u505A\u4EC0\u4E48</b>",
    "\u628A\u6743\u9650\u8BF7\u6C42\u3001\u95EE\u9898\u548C\u4EFB\u52A1\u4E8B\u4EF6\u53D1\u5230 Telegram\uFF0C\u5E76\u628A\u4EFB\u52A1\u3001\u56DE\u590D\u548C\u6587\u4EF6\u9001\u56DE\u4EE3\u7406\u3002",
    "",
    "<b>\u901A\u77E5</b>",
    "/start \u2014 \u8FDE\u63A5\u4FE1\u606F + chat id",
    "/stop \u2014 \u9759\u97F3\u6B64\u804A\u5929",
    "/status \u2014 \u63D2\u4EF6\u72B6\u6001\u548C\u9650\u989D",
    "/settings \u2014 \u901A\u77E5\u3001\u9884\u7B97\u3001\u6458\u8981\u3001\u8BED\u8A00",
    "/diag \u2014 \u4E3A\u4EC0\u4E48\u6536\u4E0D\u5230\u901A\u77E5",
    "",
    "<b>\u83DC\u5355</b>",
    "\u300C\u2630 \u83DC\u5355\u300D\u6309\u94AE\u6253\u5F00\u6240\u6709\u754C\u9762\uFF1B\u547D\u4EE4\u5217\u8868\u63D0\u4F9B\u540C\u6837\u7684\u64CD\u4F5C\u3002"
  ].join("\n"),
  shuttingDone: "\u{1F515} \u5DF2\u9759\u97F3\u6B64\u804A\u5929\u3002\u6309 /start \u91CD\u65B0\u542F\u7528\u3002",
  statusOnline: "\u{1F7E2} \u63D2\u4EF6\u8FD0\u884C\u4E2D",
  statusInteractive: "\u{1F518} \u70B9\u51FB\u6309\u94AE\uFF1A\u5DF2\u542F\u7528",
  statusStandby: "\u{1F4A4} \u70B9\u51FB\u6309\u94AE\uFF1A\u5F85\u673A\uFF08\u53E6\u4E00\u4E2A\u5B9E\u4F8B\u6B63\u5728\u8F6E\u8BE2\uFF09",
  statusActive: "\u{1F514} \u901A\u77E5\u5DF2\u542F\u7528",
  statusSilenced: "\u{1F515} \u5DF2\u9759\u97F3\uFF08\u4F7F\u7528 /start\uFF09",
  statusTitle: "\u{1FA7A} <b>\u673A\u5668\u4EBA\u72B6\u6001</b>",
  statusUpdated: "\u{1F552} \u5DF2\u66F4\u65B0\uFF1A{time}",
  statusRefreshed: "\u72B6\u6001\u5DF2\u66F4\u65B0",
  liveTitle: "\u{1F4CC} <b>\u5B9E\u65F6\u72B6\u6001</b>",
  liveRunning: "\u{1F7E2} \u8FDB\u884C\u4E2D\uFF1A{count}{subs}",
  liveIdle: "\u{1F634} \u5F53\u524D\u7A7A\u95F2",
  liveMore: "\u2026 \u8FD8\u6709 {count} \u4E2A",
  liveWaiting: "\u23F8 \u7B49\u5F85\u56DE\u590D\uFF1A\u{1F510} {permissions} \xB7 \u2753 {questions}",
  liveToday: "\u{1F4B8} \u4ECA\u65E5\uFF1A{cost} \xB7 {sessions} \u4E2A\u4F1A\u8BDD",
  liveLastOk: "\u2705 \u4E0A\u6B21\uFF1A{title} \xB7 {time}",
  liveLastFail: "\u274C \u4E0A\u6B21\uFF1A{title} \xB7 {time}",
  liveUpdated: "\u{1F552} \u5DF2\u66F4\u65B0\uFF1A{time}",
  liveButtonPin: "\u{1F4CC} \u56FA\u5B9A\u72B6\u6001",
  liveButtonUnpin: "\u{1F4CD} \u53D6\u6D88\u56FA\u5B9A",
  liveEnabled: "\u{1F4CC} \u5B9E\u65F6\u72B6\u6001\u5DF2\u56FA\u5B9A\uFF0C\u5E76\u4F1A\u81EA\u52A8\u66F4\u65B0\u3002",
  liveDisabled: "\u{1F4CD} \u5B9E\u65F6\u72B6\u6001\u5DF2\u53D6\u6D88\u56FA\u5B9A\u5E76\u5220\u9664\u3002",
  liveFailed: "\u65E0\u6CD5\u56FA\u5B9A\u5B9E\u65F6\u72B6\u6001\uFF1A{error}",
  commandLive: "\u56FA\u5B9A\u5B9E\u65F6\u72B6\u6001",
  commandStart: "\u8FDE\u63A5 + \u804A\u5929 ID",
  commandStatus: "\u63D2\u4EF6\u72B6\u6001",
  commandSetup: "\u590D\u5236\u914D\u7F6E",
  commandStop: "\u9759\u97F3\u76F4\u5230 /start",
  commandHelp: "\u6B64\u673A\u5668\u4EBA\u7684\u529F\u80FD",
  commandMenu: "\u63A7\u5236\u6309\u94AE",
  envVars: "\u73AF\u5883\u53D8\u91CF\uFF1A",
  // 用量与错误标签
  usageLabel: "\u26A1",
  usageIn: "\u8F93\u5165",
  usageOut: "\u8F93\u51FA",
  limitFree: "\u26D4 \u5DF2\u8FBE\u5230\u514D\u8D39\u4F7F\u7528\u4E0A\u9650",
  limitQuota: "\u26D4 \u5DF2\u8FBE\u5230\u670D\u52A1\u5546\u914D\u989D",
  limitRate: "\u26D4 \u5DF2\u8FBE\u5230\u901F\u7387\u9650\u5236",
  limitBudget: "\u26D4 \u5DF2\u8FBE\u5230\u5DE5\u4F5C\u533A\u9884\u7B97",
  limitModelBudget: "\u26D4 \u5DF2\u8FBE\u5230\u6A21\u578B\u9884\u7B97",
  commandTask: "Task to a project",
  commandSessions: "Sessions list",
  commandReply: "Reply to a session",
  commandLast: "Last reply",
  commandAbort: "Interrupt task",
  commandRunning: "Running tasks and subagents",
  commandStats: "Usage stats",
  commandFind: "Search inside messages",
  commandAgain: "Repeat the last task",
  commandCost: "Spend and limits",
  commandScheduled: "\u5B9A\u65F6\u4EFB\u52A1",
  commandAttach: "\u5982\u4F55\u53D1\u9001\u7167\u7247\u3001\u89C6\u9891\u548C\u8BED\u97F3",
  commandDiag: "Diagnostics",
  commandSettings: "Settings",
  commandCommands: "\u9879\u76EE\u547D\u4EE4",
  commandSkills: "\u9879\u76EE\u6280\u80FD",
  commandGithub: "GitHub \u4EFB\u52A1\u4E0E PR",
  commandWorktrees: "Git \u5DE5\u4F5C\u6811",
  commandsButton: "\u26A1 \u547D\u4EE4",
  skillsButton: "\u{1F9E9} \u6280\u80FD",
  githubButton: "\u{1F419} GitHub",
  commandsTitle: "\u26A1 \u547D\u4EE4 \xB7 {session}",
  commandsHint: "\u70B9\u51FB\u547D\u4EE4\u5373\u53EF\u5728\u5F53\u524D\u4F1A\u8BDD\u4E2D\u8FD0\u884C\uFF1B\u2328\uFE0F \u53EF\u9644\u5E26\u53C2\u6570\u3002",
  commandsEmpty: "\u6B64\u9879\u76EE\u6CA1\u6709\u81EA\u5B9A\u4E49\u547D\u4EE4\u3002",
  commandsAskArgs: "\u8BF7\u7528\u4E00\u6761\u6D88\u606F\u53D1\u9001 {name} \u7684\u53C2\u6570\u3002",
  commandsStarted: "\u26A1 \u547D\u4EE4 {name} \u5DF2\u5728 {session} \u4E2D\u542F\u52A8\u3002",
  commandsTabSkills: "\u{1F9E9} \u6280\u80FD",
  commandsTabCommands: "\u26A1 \u547D\u4EE4",
  commandsNoSession: "\u6CA1\u6709\u53EF\u8FD0\u884C\u547D\u4EE4\u7684\u4F1A\u8BDD\u3002\u8BF7\u5148\u521B\u5EFA\u4EFB\u52A1\u6216\u9009\u62E9\u4F1A\u8BDD\u3002",
  skillsTitle: "\u{1F9E9} \u6280\u80FD \xB7 {session}",
  skillsHint: "\u70B9\u51FB\u6280\u80FD\u5373\u53EF\u5728\u5F53\u524D\u4F1A\u8BDD\u4E2D\u8FD0\u884C\uFF1B\u2328\uFE0F \u53EF\u9644\u5E26\u53C2\u6570\u3002",
  skillsEmpty: "\u6B64\u9879\u76EE\u6CA1\u6709\u6280\u80FD\u3002",
  skillsStarted: "\u{1F9E9} \u6280\u80FD {name} \u5DF2\u5728 {session} \u4E2D\u542F\u52A8\u3002",
  githubTitle: "\u{1F419} <b>{repo}</b>",
  githubStats: "\u2B50 {stars} \xB7 \u{1F41B} \u5F00\u653E {issues}{lock}",
  githubOpenLink: "\u5728 GitHub \u4E2D\u6253\u5F00",
  githubIssuesTitle: "\u{1F41B} \u5F00\u653E\u7684\u8BAE\u9898",
  githubPullsTitle: "\u{1F500} \u5F00\u653E\u7684 PR",
  githubNoIssues: "\u6CA1\u6709\u5F00\u653E\u7684\u8BAE\u9898\u3002",
  githubNoPulls: "\u6CA1\u6709\u5F00\u653E\u7684 PR\u3002",
  githubIssueButton: "\u{1F41B} \u8BAE\u9898",
  githubPullsButton: "\u{1F500} PR",
  githubRefreshButton: "\u{1F504} \u5237\u65B0",
  githubNoRepo: "\u9879\u76EE\u6CA1\u6709 GitHub origin\u3002\u8BF7\u5728\u63D2\u4EF6\u914D\u7F6E\u4E2D\u8BBE\u7F6E options.github.repo\u3002",
  githubFailed: "GitHub \u4E0D\u53EF\u7528\uFF1A{error}",
  githubTakeButton: "\u25B6\uFE0F \u5F00\u59CB\u5904\u7406",
  githubTakeAsk: "\u6B63\u5728\u5904\u7406\u8BAE\u9898 #{number}\u2026",
  githubTakePrompt: "\u5904\u7406 GitHub \u8BAE\u9898 #{number}\uFF1A{title}\n{url}\n\n{body}\n\n\u5148\u7814\u7A76\u9879\u76EE\uFF0C\u7136\u540E\u63D0\u51FA\u8BA1\u5212\u5E76\u5B9E\u65BD\u4FEE\u6539\u3002",
  helpTasks: [
    "<b>\u4EFB\u52A1\u548C\u4F1A\u8BDD</b>",
    "/task &lt;project&gt; &lt;text&gt; \u2014 \u5411\u9879\u76EE\u53D1\u9001\u4EFB\u52A1",
    "/sessions [project] \u2014 \u9009\u62E9\u8981\u56DE\u590D\u7684\u4F1A\u8BDD",
    "/reply &lt;text&gt; \u2014 \u56DE\u590D\u6240\u9009\u6216\u6700\u8FD1\u7684\u4F1A\u8BDD",
    "/last [project] \u2014 \u4F1A\u8BDD\u7684\u6700\u540E\u56DE\u590D",
    "/again \u2014 \u91CD\u590D\u4E0A\u4E00\u4E2A\u4EFB\u52A1",
    "/templates \u2014 \u5DF2\u4FDD\u5B58\u7684\u4EFB\u52A1\u6A21\u677F\uFF1A\u8FD0\u884C\u3001\u5B9A\u65F6\u3001\u7F16\u8F91\u3001\u5220\u9664",
    "/abort [project] \u2014 \u505C\u6B62\u6B63\u5728\u8FD0\u884C\u7684\u4EFB\u52A1",
    "/running \u2014 \u6B63\u5728\u8FD0\u884C\u7684\u4EFB\u52A1\u548C\u5B50\u4EE3\u7406",
    "/scheduled \u2014 \u5B9A\u65F6\u4EFB\u52A1\u53CA\u53D6\u6D88",
    "",
    "<b>\u7EDF\u8BA1\u548C\u641C\u7D22</b>",
    "/stats [today|24h|week|month|all] \u2014 \u82B1\u8D39\u548C\u4EE4\u724C",
    "/cost \u2014 \u82B1\u8D39\u548C\u9650\u989D",
    "/digest [week|\u6628\u5929] \u2014 \u5F53\u5929\u3001\u6628\u5929\u6216\u4E00\u5468\u7684\u8D39\u7528\u6458\u8981",
    "/find &lt;text&gt; \u2014 \u641C\u7D22\u6D88\u606F\u5185\u5BB9",
    "",
    "<b>\u6587\u4EF6</b>",
    "/attach \u2014 \u5982\u4F55\u53D1\u9001\u7167\u7247\u3001\u89C6\u9891\u3001\u8BED\u97F3\u6216\u6587\u6863",
    "\u5148\u9009\u62E9\u4F1A\u8BDD\uFF0C\u518D\u53D1\u9001\u7167\u7247/\u89C6\u9891/\u8BED\u97F3/\u6587\u4EF6\uFF08\u6700\u5927 20 MB\uFF09\uFF1A\u8BF4\u660E\u6587\u5B57\u4F1A\u53D8\u6210\u63D0\u793A\u8BCD\u3002",
    "\u4E00\u6B21\u53D1\u9001\u591A\u5F20\u7167\u7247\u6216\u89C6\u9891\u4F1A\u5408\u5E76\u4E3A\u4E00\u4E2A\u76F8\u518C\u4EFB\u52A1\uFF1B\u8BED\u97F3\u4F1A\u5148\u8F6C\u5199\u6210\u6587\u5B57\u3002",
    "\u89C6\u9891\u9700\u8981\u80FD\u7406\u89E3\u5B83\u7684\u6A21\u578B\uFF0C\u5426\u5219\u4E3B\u673A\u4F1A\u62D2\u7EDD\u6587\u4EF6\u3002",
    "",
    "<b>\u9879\u76EE\u5DE5\u5177</b>",
    "/commands \u2014 \u9879\u76EE\u81EA\u5B9A\u4E49\u547D\u4EE4",
    "/skills \u2014 \u9879\u76EE\u6280\u80FD",
    "/github \u2014 \u6765\u81EA GitHub \u7684\u8BAE\u9898\u548C PR",
    "/worktrees \u2014 git \u5DE5\u4F5C\u6811\uFF1A\u5217\u8868\u3001\u521B\u5EFA\u3001\u5220\u9664\u3001\u5F00\u59CB\u4EFB\u52A1",
    "/live \u2014 \u56FA\u5B9A\u4F1A\u81EA\u52A8\u66F4\u65B0\u7684\u5B9E\u65F6\u72B6\u6001",
    "",
    "<b>\u670D\u52A1</b>",
    "/menu \u2014 \u6240\u6709\u64CD\u4F5C\u6309\u94AE",
    "/setup \u2014 \u53EF\u76F4\u63A5\u590D\u5236\u7684\u914D\u7F6E",
    "/help \u2014 \u672C\u5E2E\u52A9"
  ].join("\n"),
  lastHeader: "\u{1F4C4} Last reply \xB7 {session}",
  lastPick: "\u{1F4C4} \u67E5\u770B\u54EA\u4E2A\u4F1A\u8BDD\u7684\u6700\u540E\u56DE\u590D\uFF1F",
  backToSessions: "\u{1F519} \u4F1A\u8BDD\u5217\u8868",
  lastEmpty: "No assistant replies in this session yet.",
  lastNoSession: "No session found for this project.",
  aborted: "\u23F9 Interrupted \xB7 {session}",
  abortNothing: "Nothing to interrupt \u2014 no active task.",
  statsHeader: "\u{1F4CA} Usage \xB7 {period}",
  statsEmpty: "No data for this period.",
  statsTotals: "\u{1F4AC} {sessions} sessions \xB7 \u{1F4B5} ${cost} \xB7 \u23F1 ${avg} per session",
  statsTokens: "\u2B06\uFE0F {input} in \xB7 \u2B07\uFE0F {output} out",
  statsCache: "\u267B\uFE0F {cache} read from cache",
  statsTrendMore: "\u{1F4C8} {percent}% more than the previous period",
  statsTrendLess: "\u{1F4C9} {percent}% less than the previous period",
  statsTrendFlat: "\u2796 about the same as the previous period",
  statsNoPrev: "First period \u2014 nothing to compare with",
  statsBudgetLeft: "\u{1F4B0} Budget: ${spent} spent of ${limit} \xB7 {percent}%",
  statsProjectsHeader: "\u{1F4C1} Projects",
  statsProjectLine: "{bar} {project} \u2014 ${cost} \xB7 {sessions} sessions{trend}",
  statsModelsHeader: "\u{1F9E0} Models",
  statsModelLine: "{bar} {model} \u2014 ${cost}",
  statsTopHeader: "\u{1F4B8} Most expensive sessions",
  statsTopLine: "{project}: {title} \u2014 ${cost}",
  statsDurations: "\u23F1 Average session {avg} \xB7 median {median}",
  statsLong: "\u{1F422} Sessions longer than 1 h: {count}",
  statsSpark: "\u{1F4C5} By day: {bars} \xB7 peak ${peak}",
  statsHeat: "\u{1F552} By hour: {bars} \xB7 peak {hour} \xB7 ${cost} \xB7 {sessions} sess.",
  statsHeatHeader: "\u{1F552} Activity by hour \xB7 {period}",
  statsHeatRow: "{range} {bars}",
  statsHeatPeak: "Peak: {hour} \xB7 ${cost} \xB7 {sessions} sess.",
  statsForecast: "\u{1F52E} Heading for about ${cost} today",
  statsForecastBudget: "\u{1F52E} Heading for about ${cost} \u2014 {percent}% of the daily budget",
  statsLifetime: "\u{1F5C3} All time: ${cost} \xB7 {sessions} sessions",
  statsAgentsHeader: "\u{1F916} Agents",
  statsAgentLine: "{bar} {agent} \u2014 ${cost}",
  statsCsvButton: "\u{1F4C4} CSV",
  statsCsvCaption: "\u{1F4C4} Stats for {period}",
  statsChartButton: "\u{1F4C8} Chart",
  statsChartCaption: "\u{1F4C8} Daily spend for {period} \xB7 peak ${peak}",
  statsHeatButton: "\u{1F552} By hour",
  statsOtherPeriod: "\u{1F4C5} \u5176\u4ED6\u65F6\u6BB5",
  digestHeader: "\u{1F4C5} Daily digest",
  digestLine: "\u2022 {project}: ${cost} \xB7 {sessions} sess.",
  taskSent: "\u{1F4E8} Sent to \u201C{project}\u201D \xB7 {session}",
  taskCreated: "\u{1F195} New session \xB7 {session}",
  taskUnknown: "Unknown project \u201C{project}\u201D. Available: {list}",
  taskNoText: "Usage: /task &lt;project&gt; &lt;text&gt;",
  taskNoProjects: "No projects configured (options.projects).",
  projectsList: "\u9879\u76EE\uFF1A{list}",
  periodToday: "today",
  periodDay: "24h",
  periodWeek: "7 days",
  periodMonth: "30 days",
  periodAll: "all time",
  menuTitle: "\u2630 <b>\u83DC\u5355</b>",
  menuSummary: "\u9879\u76EE\uFF1A{project} \xB7 \u8FD0\u884C\u4E2D\uFF1A{running}\n\u8BF7\u9009\u62E9\u64CD\u4F5C\u3002",
  menuHint: "Control buttons are at the bottom of the chat.",
  menuButton: "\u2630 \u83DC\u5355",
  refreshButton: "\u{1F504} \u5237\u65B0",
  menuSessions: "\u{1F5C2} Sessions",
  menuReply: "\u270D\uFE0F Reply",
  menuTask: "\u{1F3AF} Task",
  menuNewSession: "\u2795 \u65B0\u4F1A\u8BDD",
  menuLast: "\u{1F4C4} Last reply",
  menuAbort: "\u23F9 Interrupt",
  menuStats: "\u{1F4CA} Stats",
  menuStatus: "\u2139\uFE0F \u72B6\u6001",
  menuSettings: "\u2699\uFE0F \u8BBE\u7F6E",
  menuHelp: "\u2753 Help",
  taskPickProject: "\u{1F3AF} Choose a project for the new task:",
  newSessionPickProject: "\u2795 \u9009\u62E9\u65B0\u4F1A\u8BDD\u7684\u9879\u76EE\uFF1A",
  taskAskText: "Project: {project}\nSend the task text in one message.",
  statsPickPeriod: "\u{1F4CA} Which period?",
  abortConfirm: "\u23F9 Interrupt the running task?\n{session}",
  abortYes: "\u23F9 Interrupt",
  abortedToast: "Interrupted",
  replyAskText: "\u270D\uFE0F {session}\nSend the reply text \u2014 it goes to this session.",
  replyToButton: "\u270D\uFE0F Reply",
  cancelButton: "\u274C Cancel",
  cancelledToast: "Cancelled",
  menuProcessing: "Working\u2026",
  draftExpired: "The selection expired \u2014 open the menu again.",
  sessionsHeader: "\u{1F5C2} Recent sessions",
  sessionsHint: "\u70B9\u51FB\u4F1A\u8BDD\u4EE5\u6253\u5F00\u64CD\u4F5C\uFF1A\u56DE\u590D\u6216\u67E5\u770B\u6700\u540E\u4E00\u6761\u56DE\u590D\u3002",
  sessionsEmpty: "No sessions yet.",
  sessionsSelected: "\u2705 Selected: {session}\nSend the reply text \u2014 it goes to this session.",
  sessionSelectedToast: "Session selected",
  replySent: "\u{1F4E8} Sent to {session}",
  replyUsage: "Usage: /reply &lt;text&gt;\nTarget: {target}",
  replyTargetLatest: "most recent session",
  replyNoSession: "No sessions found to reply to.",
  commandFailed: "\u26A0\uFE0F Command failed: {error}",
  // 项目上下文
  menuProject: "\u{1F4C1} \u9879\u76EE",
  menuSearch: "\u{1F50E} \u6309\u540D\u79F0\u627E\u4F1A\u8BDD",
  projectPick: "\u{1F4C1} \u83DC\u5355\u8981\u5BF9\u54EA\u4E2A\u9879\u76EE\u64CD\u4F5C\uFF1F",
  projectAll: "\u{1F30D} \u6240\u6709\u9879\u76EE",
  projectSelected: "\u{1F4C1} \u9879\u76EE\uFF1A{project}",
  projectAllSelected: "\u{1F30D} \u6240\u6709\u9879\u76EE",
  projectHint: "\u4F1A\u8BDD\u3001\u7EDF\u8BA1\u548C\u6700\u540E\u56DE\u590D\u73B0\u5728\u4F7F\u7528\u8BE5\u9879\u76EE\u3002",
  // 搜索
  searchAsk: "\u{1F50E} \u53D1\u9001\u4F1A\u8BDD\u6807\u9898\u7684\u4E00\u90E8\u5206\u3002",
  searchEmpty: "\u6CA1\u6709\u627E\u5230\u3002",
  searchHeader: "\u{1F50E} \u641C\u7D22\u7ED3\u679C",
  // 通知设置
  settingsTitle: "\u2699\uFE0F \u8BBE\u7F6E\n\u901A\u77E5\u3001\u9884\u7B97\u3001\u6458\u8981\u3001\u8BED\u8A00\u548C\u754C\u9762\u3002",
  settingsButton: "\u2699\uFE0F \u901A\u77E5",
  eventPermission: "\u6743\u9650\u8BF7\u6C42",
  eventQuestion: "\u95EE\u9898",
  eventIdle: "\u5B8C\u6210",
  eventError: "\u9519\u8BEF",
  eventUsage: "\u7528\u91CF",
  toggleOn: "\u2705 {label}",
  toggleOff: "\u2B1C {label}",
  settingsSaved: "\u5DF2\u4FDD\u5B58",
  budgetLabel: "\u9884\u7B97",
  budgetNone: "\u5173\u95ED",
  budgetStatus: "{session}/\u4F1A\u8BDD \xB7 {daily}/\u5929",
  budgetSessionAlert: "\u26A0\uFE0F \u672C\u4F1A\u8BDD\u82B1\u8D39 ${cost}\uFF0C\u8D85\u8FC7 ${limit} \u9650\u989D\u3002\n{session}",
  budgetDailyAlert: "\u26A0\uFE0F \u4ECA\u65E5 ${cost}\uFF0C\u8D85\u8FC7\u6BCF\u65E5\u9650\u989D ${limit}\u3002",
  budgetThresholdAlert: "\u26A0\uFE0F Daily budget is {percent}% used (${cost} of ${limit}).",
  budgetForecastAlert: "\u{1F52E} At the current pace the daily budget will be exceeded: about ${cost} against a ${limit} limit.",
  // 已安排任务
  menuScheduled: "\u23F0 \u5DF2\u5B89\u6392",
  menuAttach: "\u{1F4CE} \u9644\u4EF6",
  scheduledTitle: "\u23F0 \u5DF2\u5B89\u6392\u7684\u4EFB\u52A1",
  scheduledEmpty: "\u6CA1\u6709\u5DF2\u5B89\u6392\u7684\u4EFB\u52A1\u3002",
  scheduledLine: "\u2022 {when} \u2014 {project}\uFF1A{text}",
  scheduledCancel: "\u274C \u53D6\u6D88",
  scheduledCancelled: "\u5DF2\u53D6\u6D88\u5B89\u6392\u3002",
  scheduleAsk: "\u23F0 \u4EFB\u52A1\u4F55\u65F6\u5F00\u59CB\uFF1F",
  schedule1h: "1 \u5C0F\u65F6\u540E",
  schedule3h: "3 \u5C0F\u65F6\u540E",
  scheduleTomorrow: "\u660E\u5929 9:00",
  scheduleNow: "\u73B0\u5728",
  scheduleButton: "\u23F0 \u7A0D\u540E",
  scheduledAdded: "\u23F0 \u5DF2\u5B89\u6392\u5728 {when}\u3002",
  scheduledFired: "\u23F0 \u6B63\u5728\u542F\u52A8\u300C{project}\u300D\u7684\u5DF2\u5B89\u6392\u4EFB\u52A1\u2026",
  schedulePast: "\u8BE5\u65F6\u95F4\u5DF2\u8FC7\u3002",
  scheduleFileNotSupported: "\u5DF2\u5B89\u6392\u4EFB\u52A1\u53EA\u8FD0\u884C\u6587\u672C\u2014\u2014\u4E0D\u4F1A\u4FDD\u5B58\u9644\u4EF6\u3002",
  // 任务设置（代理/模型）
  taskAgent: "\u4EE3\u7406\uFF1A{agent}",
  taskModel: "\u6A21\u578B\uFF1A{model}",
  taskAgentDefault: "\u9ED8\u8BA4",
  taskAgentPick: "\u{1F916} \u4F7F\u7528\u54EA\u4E2A\u4EE3\u7406\uFF1F",
  taskModelPick: "\u{1F9E0} \u4F7F\u7528\u54EA\u4E2A\u6A21\u578B\uFF1F",
  taskSetupHint: "\u53D1\u9001\u4EFB\u52A1\u6587\u672C\u3002\u6309\u94AE\u53EF\u66F4\u6539\u4EE3\u7406\u3001\u6A21\u578B\u6216\u5F00\u59CB\u65F6\u95F4\u3002",
  taskAgentNone: "\u4E3B\u673A\u672A\u62A5\u544A\u4EE3\u7406\uFF0C\u5C06\u4F7F\u7528\u9ED8\u8BA4\u4EE3\u7406\u3002",
  taskModelNone: "\u4E3B\u673A\u672A\u62A5\u544A\u6A21\u578B\uFF0C\u5C06\u4F7F\u7528\u9ED8\u8BA4\u6A21\u578B\u3002",
  taskModelPage: "\u7B2C {page}/{pages} \u9875",
  modelSearchButton: "\u{1F50D} \u641C\u7D22",
  modelSearchAsk: "\u{1F50D} \u8F93\u5165\u6A21\u578B\u6216\u63D0\u4F9B\u5546\u540D\u79F0\u7684\u4E00\u90E8\u5206\uFF1A",
  modelSearchActive: "\u641C\u7D22\uFF1A{query}",
  modelSearchEmpty: "\u6CA1\u6709\u5339\u914D\u7684\u6A21\u578B\u3002",
  modelSearchClear: "\u2716 \u6E05\u9664\u641C\u7D22",
  taskEffort: "\u63A8\u7406\u5F3A\u5EA6\uFF1A{effort}",
  taskEffortButton: "\u{1F39A} \u63A8\u7406\u5F3A\u5EA6",
  effortPick: "\u{1F39A} \u9009\u62E9\u63A8\u7406\u5F3A\u5EA6\uFF1A",
  effortUnavailable: "\u6B64\u6A21\u578B\u6CA1\u6709\u53EF\u7528\u7684\u63A8\u7406\u5F3A\u5EA6\u7EA7\u522B\u3002",
  effortDefault: "\u9ED8\u8BA4",
  effortOff: "\u5173\u95ED",
  effortMinimal: "\u6700\u4F4E",
  effortLow: "\u4F4E",
  effortMedium: "\u4E2D",
  effortHigh: "\u9AD8",
  effortXhigh: "\u5F88\u9AD8",
  effortMax: "\u6700\u9AD8",
  // 完成操作
  viewAnswerButton: "\u{1F4C4} View answer",
  continueButton: "\u25B6\uFE0F \u7EE7\u7EED",
  doItButton: "\u2705 \u6267\u884C",
  retryButton: "\u{1F501} \u91CD\u8BD5",
  diffButton: "\u{1F4C4} \u5DEE\u5F02",
  patchButton: "\u{1F4E5} .patch",
  patchCaption: "Patch \xB7 {session}",
  fileButton: "\u{1F4CE} File",
  fileCaption: "\u{1F4CE} {name}",
  fileMissing: "This file no longer exists.",
  answerPageLabel: "Page {page}/{total}",
  answerPrev: "\u2B06\uFE0F Older",
  answerNext: "\u2B07\uFE0F Newer",
  answerFileButton: "\u{1F4C4} File",
  answerFileCaption: "\u{1F4C4} Full answer \xB7 {session}",
  answerFileSent: "\u{1F4C4} Answer sent as a file",
  answerCodeCut: "\u2026 {count} more lines \xB7 full answer via \u201C\u{1F4C4} File\u201D",
  diffHeader: "\u{1F4DD} {files} \u4E2A\u6587\u4EF6\uFF0C+{additions} \u2212{deletions}",
  diffEmpty: "\u4E0A\u4E00\u8F6E\u6CA1\u6709\u6587\u4EF6\u66F4\u6539\u3002",
  diffPageNote: "\u6587\u4EF6 {from}\u2013{to}\uFF0C\u5171 {total}\u3002",
  continuePrompt: "\u7EE7\u7EED",
  doItPrompt: "\u6267\u884C",
  retryEmpty: "\u672A\u627E\u5230\u4E0A\u4E00\u6761\u63D0\u793A\u3002",
  quickTests: "\u{1F9EA} \u6D4B\u8BD5",
  quickCommit: "\u{1F4E6} \u63D0\u4EA4",
  quickReview: "\u{1F50D} \u5BA1\u67E5",
  quickTestsPrompt: "\u8FD0\u884C\u9879\u76EE\u6D4B\u8BD5\uFF0C\u4FEE\u590D\u5931\u8D25\u9879\u5E76\u7B80\u8981\u6C47\u62A5\u7ED3\u679C\u3002",
  quickCommitPrompt: "\u68C0\u67E5\u5F53\u524D diff\uFF0C\u5E76\u7528\u6E05\u6670\u7684\u63D0\u4EA4\u4FE1\u606F\u63D0\u4EA4\u6539\u52A8\u3002\u4E0D\u8981 push\u3002",
  quickReviewPrompt: "\u5BA1\u67E5\u5F53\u524D\u672A\u63D0\u4EA4\u7684 diff\uFF0C\u6309\u4E25\u91CD\u7A0B\u5EA6\u5217\u51FA\u95EE\u9898\u5E76\u7ED9\u51FA\u5177\u4F53\u4FEE\u590D\u5EFA\u8BAE\u3002",
  // Running tasks
  runningTitle: "\u{1F3C3} Running now",
  runningEmpty: "Nothing is running right now.",
  runningLine: "\u25B6 {session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  runningChildLine: "\u2514 \u{1F33F} {title} \xB7 {agent} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphanLine: "\u{1F33F} {title} \xB7 {project} \xB7 {elapsed} \xB7 ${cost}",
  runningOrphansHeader: "\u{1F33F} Subagents without a listed parent",
  runningHint: "Tap \u23F9 to stop a task or \u{1F33F} to watch a subagent.",
  subagentsHeader: "\u{1F33F} Subagents",
  subagentsButton: "\u{1F33F} Subagents ({count})",
  subagentsEmpty: "This session has no subagents.",
  subagentCardTitle: "\u{1F33F} Subagent",
  subagentParent: "Parent: {parent}",
  subagentAgent: "Agent: {agent}",
  subagentModel: "Model: {model}",
  subagentStatus: "Status: {status}",
  subagentRunning: "\u25B6 working \xB7 {elapsed}",
  subagentDone: "\u2705 finished",
  subagentStopped: "\u23F9 stopped",
  subagentCost: "\u{1F4B5} ${cost} \xB7 \u2B06\uFE0F {input} \xB7 \u2B07\uFE0F {output}",
  subagentAnswer: "\u{1F4C4} Last answer",
  subagentAbort: "\u23F9 Stop",
  subagentBack: "\u{1F519} To parent",
  subagentBackList: "\u{1F519} To running list",
  subagentGone: "This subagent is no longer available.",
  // Session management
  manageButton: "\u2699\uFE0F More",
  sessionManageTitle: "\u2699\uFE0F {session}\nChoose an action.",
  renameButton: "\u270F\uFE0F Rename",
  renameAsk: "\u270F\uFE0F New title for {session}:",
  renamedToast: "Renamed",
  archiveButton: "\u{1F4E6} Archive",
  unarchiveButton: "\u{1F4C2} Restore",
  archivedToast: "Session archived",
  unarchivedToast: "Session restored",
  compactButton: "\u{1F9F9} Compact",
  compactQueued: "Compaction queued",
  forkButton: "\u{1F33F} Fork",
  forkCreated: "\u{1F33F} Fork created: {session}",
  undoButton: "\u21A9\uFE0F Undo last turn",
  undoConfirm: "\u21A9\uFE0F Undo the last user turn?\n{session}",
  undoDone: "Last turn undone",
  deleteButton: "\u{1F5D1} Delete",
  deleteConfirm: "\u{1F5D1} Delete this session and its sub-sessions?\n{session}",
  deleteDone: "Session deleted",
  confirmYes: "\u2705 Yes",
  mute1h: "\u{1F515} 1 hour",
  mute3h: "\u{1F515} 3 hours",
  muteMorning: "\u{1F515} Until morning",
  unmuteButton: "\u{1F514} Unmute",
  muteToast: "Muted until {until}",
  unmuteToast: "Notifications restored",
  // Menu settings
  settingsBudget: "\u{1F4B0} Budget",
  settingsDigest: "\u{1F558} Digest",
  settingsProgress: "\u23F3 Progress",
  settingsLanguage: "\u{1F310} Language",
  settingsIdle: "\u23F1 Pause",
  settingsTts: "\u{1F50A} \u6717\u8BFB",
  settingsTtsTitle: "\u{1F50A} \u6717\u8BFB\u8BBE\u7F6E",
  settingsBudgetTitle: "\u{1F4B0} Budget limits",
  budgetOff: "Off",
  budgetApplied: "Budget: {session} per session \xB7 {daily} per day",
  digestSettingsTitle: "\u{1F558} Digest time",
  digestApplied: "Digest at {time}",
  progressEnabledToast: "Progress messages on",
  progressDisabledToast: "Progress messages off",
  languageTitle: "\u{1F310} Interface language",
  languageApplied: "Language: {language}",
  idleTitle: "\u23F1 Minimum pause between completion notices",
  idle2m: "2 minutes",
  idle5m: "5 minutes",
  idle15m: "15 minutes",
  idleOff: "No pause",
  idleApplied: "Pause: {value}",
  // Transcript search
  findAsk: "\u{1F50E} Send the text to look for in messages.",
  findHeader: "\u{1F50E} Search results for \u201C{query}\u201D",
  findTranscriptHeader: "\u{1F4AC} Found in messages",
  findButton: "\u{1F4AC} Find in messages",
  // Repeat task
  againButton: "\u{1F501} Repeat last task",
  againEmpty: "No previous task yet.",
  againHeader: "\u{1F501} Repeat this task?",
  againNow: "\u25B6\uFE0F Start now",
  againIn1h: "\u23F0 In an hour",
  // Diagnostics and cost
  diagTitle: "\u{1FA7A} Diagnostics",
  diagButton: "\u{1FA7A} Diagnostics",
  costButton: "\u{1F4B3} \u9650\u989D",
  diagVersion: "Version: {version}",
  diagPoller: "Poller: pid {pid} \xB7 {state}",
  diagOnline: "owner",
  diagStandby: "standby",
  diagHeartbeat: "Heartbeat: {age} ago",
  diagNoHeartbeat: "Heartbeat: missing",
  diagPoll: "Last poll: {age} ago",
  diagUpdates: "Last update: {age} ago",
  diagTelegram: "Telegram API: {ms} ms",
  diagPending: "Pending: {perms} permissions \xB7 {forms} questions",
  diagEvents: "Events: {list}",
  diagMutes: "Active mutes: {count}",
  diagState: "State: {dir}",
  costTitle: "\u{1F4B5} Cost",
  costToday: "Today: ${cost} \xB7 {sessions} sessions",
  costWeek: "7 days: ${cost} \xB7 {sessions} sessions",
  costBudget: "Limit: ${session} per session \xB7 ${daily} per day",
  costLeft: "Left today: ${left} ({percent}%)",
  costNoBudget: "No budget limit set.",
  // Session card and chat settings
  sessionCard: "\u{1F916} {session}\n{project} \xB7 {cost}\n{id}",
  archivedLabel: "\u{1F4E6} Archived",
  cardMuted: "\u{1F515} Muted until {until}",
  muteProjectButton: "\u{1F515} Project 3h",
  settingsNotify: "\u{1F514} Notifications",
  backButton: "\u{1F519} Back",
  budgetCurrent: "Now: ${session} per session \xB7 ${daily} per day",
  // 会话控制：模型、代理、上下文、导出、git、文件
  sessionControls: "\u{1F6E0} \u63A7\u5236",
  controlsTitle: "\u{1F6E0} {session}",
  controlsModelLine: "\u{1F9E0} \u6A21\u578B\uFF1A{model}",
  controlsEffortLine: "\u{1F39A} \u63A8\u7406\u5F3A\u5EA6\uFF1A{effort}",
  controlsAgentLine: "\u{1F916} \u4EE3\u7406\uFF1A{agent}",
  controlsContextLine: "\u{1F4CA} \u4E0A\u4E0B\u6587\uFF1A~{used} / {limit} token\uFF08{percent}%\uFF09",
  controlsContextOnly: "\u{1F4CA} \u4E0A\u4E0B\u6587\uFF1A~{used} token \xB7 {messages} \u6761\u6D88\u606F",
  controlsContextNone: "\u{1F4CA} \u4E0A\u4E0B\u6587\uFF1A\u65E0\u6570\u636E",
  controlsAutoHint: "\u81EA\u52A8\u538B\u7F29\uFF1A{value}",
  controlsModelButton: "\u{1F9E0} \u6A21\u578B",
  controlsEffortButton: "\u{1F39A} \u63A8\u7406\u5F3A\u5EA6",
  controlsAgentButton: "\u{1F916} \u4EE3\u7406",
  controlsExportButton: "\u{1F4C4} \u5BFC\u51FA\u8BB0\u5F55",
  controlsGitButton: "\u{1F33F} Git",
  controlsFilesButton: "\u{1F4C2} \u6587\u4EF6",
  modelPickerTitle: "\u{1F9E0} \u6A21\u578B \xB7 {session}",
  modelPickerHint: "\u65B0\u6A21\u578B\u4ECE\u4E0B\u4E00\u6761\u6D88\u606F\u5F00\u59CB\u751F\u6548\u3002",
  modelNone: "\u4E3B\u673A\u672A\u63D0\u4F9B\u6A21\u578B\u5217\u8868\u3002",
  modelApplied: "\u6A21\u578B\uFF1A{name}",
  modelFailed: "\u65E0\u6CD5\u5207\u6362\u6A21\u578B\uFF1A{error}",
  agentPickerTitle: "\u{1F916} \u4EE3\u7406 \xB7 {session}",
  agentNone: "\u4E3B\u673A\u672A\u63D0\u4F9B\u4EE3\u7406\u5217\u8868\u3002",
  agentApplied: "\u4EE3\u7406\uFF1A{name}",
  agentFailed: "\u65E0\u6CD5\u5207\u6362\u4EE3\u7406\uFF1A{error}",
  exportCaption: "\u{1F4C4} \u5BF9\u8BDD\u8BB0\u5F55 \xB7 {session}",
  exportEmpty: "\u5BF9\u8BDD\u8BB0\u5F55\u4E3A\u7A7A\u3002",
  exportFailed: "\u65E0\u6CD5\u751F\u6210\u5BF9\u8BDD\u8BB0\u5F55\u3002",
  exportLinkCaption: "\u{1F4C4} {name}",
  gitTitle: "\u{1F33F} Git \xB7 {project}",
  gitBranchLine: "\u5206\u652F\uFF1A{branch}",
  gitTrackingAhead: "\u2191{ahead}",
  gitTrackingBehind: "\u2193{behind}",
  gitLastCommit: "\u6700\u540E\u63D0\u4EA4\uFF1A{commit}",
  gitClean: "\u5DE5\u4F5C\u533A\u5E72\u51C0\u3002",
  gitChanged: "\u5DF2\u4FEE\u6539\u6587\u4EF6\uFF1A{count}",
  gitMoreFiles: "\u2026\u8FD8\u6709 {count} \u4E2A",
  gitDiffStat: "\u0394 {stat}",
  gitCommitButton: "\u2705 \u63D0\u4EA4",
  gitPushButton: "\u2B06\uFE0F \u63A8\u9001",
  gitAskMessage: "\u270D\uFE0F \u53D1\u9001 {project} \u7684\u63D0\u4EA4\u8BF4\u660E\u3002",
  gitCommitted: "\u2705 \u5DF2\u63D0\u4EA4",
  gitCommitFailed: "\u63D0\u4EA4\u5931\u8D25\uFF1A{error}",
  gitNothing: "\u6CA1\u6709\u53EF\u63D0\u4EA4\u7684\u5185\u5BB9\u3002",
  gitPushConfirm: "\u2B06\uFE0F \u63A8\u9001\u5230\u8FDC\u7A0B\u4ED3\u5E93\uFF1F",
  gitPushed: "\u2B06\uFE0F \u5DF2\u63A8\u9001",
  gitPushFailed: "\u63A8\u9001\u5931\u8D25\uFF1A{error}",
  gitNoRepo: "\u8BE5\u9879\u76EE\u6587\u4EF6\u5939\u4E0D\u662F git \u4ED3\u5E93\u3002",
  worktreesButton: "\u{1F333} \u5DE5\u4F5C\u6811",
  worktreesTitle: "\u{1F333} <b>\u5DE5\u4F5C\u6811 \xB7 {project}</b>",
  worktreesMain: "\u{1F332} \u4E3B\u5DE5\u4F5C\u6811",
  worktreesCurrent: "\u{1F4CD} \u5F53\u524D",
  worktreesDirty: "\u270F\uFE0F {count}",
  worktreesLocked: "\u{1F512} \u5DF2\u9501\u5B9A",
  worktreesPrunable: "\u26A0\uFE0F \u7F3A\u5931",
  worktreesHint: "\u70B9\u51FB\u5DE5\u4F5C\u6811\u53EF\u6253\u5F00\u5B83\u6216\u76F4\u63A5\u5728\u90A3\u91CC\u5F00\u59CB\u4EFB\u52A1\u3002",
  worktreesMore: "\u2026\u8FD8\u6709 {count} \u4E2A",
  worktreeDetached: "\u5206\u79BB {head}",
  worktreeCardTitle: "\u{1F333} <b>{branch}</b>",
  worktreePathLine: "\u{1F4C1} <code>{path}</code>",
  worktreeHeadLine: "\u{1F516} HEAD\uFF1A<code>{head}</code>",
  worktreeMainBadge: "\u{1F332} \u4E3B\u5DE5\u4F5C\u6811",
  worktreeCurrentBadge: "\u{1F4CD} \u5F53\u524D\u9879\u76EE",
  worktreeLockedLine: "\u{1F512} \u5DF2\u9501\u5B9A{reason}",
  worktreePrunableLine: "\u26A0\uFE0F \u6587\u4EF6\u5939\u7F3A\u5931 \u2014 \u53EF\u6E05\u7406\u8BE5\u8BB0\u5F55",
  worktreeTaskButton: "\u{1F195} \u5728\u6B64\u5F00\u59CB\u4EFB\u52A1",
  worktreeRemoveButton: "\u{1F5D1} \u5220\u9664",
  worktreeRemoveConfirm: "\u{1F5D1} \u5220\u9664\u5DE5\u4F5C\u6811 <b>{name}</b>\uFF1F\u6709\u672A\u63D0\u4EA4\u7684\u66F4\u6539\u65F6\u5C06\u65E0\u6CD5\u5220\u9664\u3002",
  worktreeRemoved: "\u{1F5D1} \u5DE5\u4F5C\u6811\u5DF2\u5220\u9664\u3002",
  worktreeRemoveFailed: "\u65E0\u6CD5\u5220\u9664\u5DE5\u4F5C\u6811\uFF1A{error}",
  worktreeNewButton: "\u2795 \u65B0\u5EFA\u5DE5\u4F5C\u6811",
  worktreeAskBranch: "\u{1F33F} \u53D1\u9001 <b>{project}</b> \u65B0\u5DE5\u4F5C\u6811\u7684\u5206\u652F\u540D \u2014 \u5C06\u521B\u5EFA\u5728\u9879\u76EE\u65C1\u8FB9\u3002",
  worktreeBadBranch: "{name} \u4E0D\u662F\u6709\u6548\u7684\u5206\u652F\u540D\u3002",
  worktreePathExists: "<code>{path}</code> \u5904\u5DF2\u5B58\u5728\u6587\u4EF6\u5939\u3002",
  worktreeCreated: "\u{1F333} \u5DE5\u4F5C\u6811\u5DF2\u521B\u5EFA\uFF1A<b>{branch}</b> \xB7 <code>{path}</code>",
  worktreeCreateFailed: "\u65E0\u6CD5\u521B\u5EFA\u5DE5\u4F5C\u6811\uFF1A{error}",
  worktreeTaskAsk: "\u270D\uFE0F \u53D1\u9001 <b>{project}</b> \xB7 <code>{branch}</code> \u7684\u4EFB\u52A1\u3002",
  worktreePruneButton: "\u{1F9F9} \u6E05\u7406\u7F3A\u5931\u9879",
  worktreePruned: "\u{1F9F9} \u5DF2\u6E05\u7406\u8FC7\u671F\u7684\u5DE5\u4F5C\u6811\u8BB0\u5F55\u3002",
  worktreePruneFailed: "\u6E05\u7406\u5931\u8D25\uFF1A{error}",
  filesTitle: "\u{1F4C2} {project}",
  filesHint: "\u70B9\u51FB\u6587\u4EF6\u5939\u6253\u5F00\uFF0C\u70B9\u51FB\u6587\u4EF6\u4E0B\u8F7D\uFF08\u6700\u5927 20 MB\uFF09\u3002",
  filesEmpty: "\u6587\u4EF6\u5939\u4E3A\u7A7A\u3002",
  filesUpButton: "\u2B06\uFE0F \u4E0A\u4E00\u7EA7",
  filesTooBig: "\u6587\u4EF6\u592A\u5927\uFF08\u6700\u5927 20 MB\uFF09\u3002",
  filesGone: "\u6587\u4EF6\u5DF2\u4E0D\u5B58\u5728\u3002",
  filesUnsafe: "\u8DEF\u5F84\u8D85\u51FA\u9879\u76EE\u6587\u4EF6\u5939\u3002",
  settingsQuiet: "\u{1F319} \u514D\u6253\u6270\u65F6\u6BB5",
  quietTitle: "\u{1F319} \u514D\u6253\u6270\u65F6\u6BB5",
  quietHint: "\u65F6\u6BB5\u5185\u4E0D\u53D1\u9001\u8FDB\u5EA6\u901A\u77E5\u3002\u6743\u9650\u8BF7\u6C42\u548C\u95EE\u9898\u59CB\u7EC8\u4F1A\u9001\u8FBE\u3002",
  quietOff: "\u5173\u95ED",
  quietPresetNight: "22:00\u201308:00",
  quietPresetLate: "23:00\u201307:00",
  quietPresetMidnight: "00:00\u201307:00",
  quietApplied: "\u514D\u6253\u6270\uFF1A{range}",
  quietOffToast: "\u514D\u6253\u6270\u5DF2\u5173\u95ED",
  settingsContext: "\u{1F9E0} \u4E0A\u4E0B\u6587",
  contextTitle: "\u{1F9E0} \u81EA\u52A8\u538B\u7F29",
  contextHint: "\u5728\u53D1\u9001\u6D88\u606F\u524D\uFF0C\u5982\u679C\u4F30\u7B97\u7684\u4E0A\u4E0B\u6587\u8D1F\u8F7D\u8D85\u8FC7\u9608\u503C\uFF0C\u5C31\u81EA\u52A8\u538B\u7F29\u5386\u53F2\u8BB0\u5F55\u3002",
  contextOff: "\u5173\u95ED",
  contextApplied: "\u8D1F\u8F7D\u8FBE\u5230 {percent}% \u65F6\u81EA\u52A8\u538B\u7F29",
  ttsDigestToggle: "\u{1F50A} \u6717\u8BFB\u6458\u8981",
  ttsDigestEnabled: "\u6458\u8981\u6717\u8BFB\u5DF2\u5F00\u542F",
  ttsDigestDisabled: "\u6458\u8981\u6717\u8BFB\u5DF2\u5173\u95ED",
  scheduleRepeatButton: "\u{1F501} \u91CD\u590D",
  scheduleRepeatTitle: "\u{1F501} \u91CD\u590D \xB7 {text}",
  scheduleRepeatHint: "\u4EFB\u52A1\u6BCF\u6B21\u8FD0\u884C\u540E\u4F1A\u91CD\u65B0\u6392\u961F\u3002",
  scheduleRepeatOffLabel: "\u26D4 \u4E0D\u91CD\u590D",
  scheduleRepeatHourlyLabel: "\u{1F501} \u6BCF\u5C0F\u65F6",
  scheduleRepeatDailyLabel: "\u{1F305} \u6BCF\u5929 09:00",
  scheduleRepeatOffToast: "\u5DF2\u53D6\u6D88\u91CD\u590D",
  scheduleRepeatHourlyToast: "\u6BCF\u5C0F\u65F6\u91CD\u590D",
  scheduleRepeatDailyToast: "\u6BCF\u5929 09:00 \u91CD\u590D",
  scheduleRepeatLine: "\u{1F501} {value}",
  scheduleRepeatsHourly: "\u6BCF\u5C0F\u65F6",
  scheduleRepeatsDaily: "\u6BCF\u5929 09:00",
  // 附件
  attachHint: "\u53D1\u9001\u6587\u4EF6\u524D\uFF0C\u8BF7\u5148\u9009\u62E9\u4F1A\u8BDD\uFF08\u270D\uFE0F \u56DE\u590D\uFF09\u6216\u56DE\u590D\u67D0\u6761\u901A\u77E5\u3002",
  attachOnlyPrompt: "\u{1F4CE} \u9644\u4EF6",
  attachTooBig: "\u6587\u4EF6\u592A\u5927\uFF08Telegram \u673A\u5668\u4EBA\u6700\u591A\u4E0B\u8F7D 20 MB\uFF09\u3002",
  attachFailed: "\u65E0\u6CD5\u4ECE Telegram \u4E0B\u8F7D\u6587\u4EF6\u3002",
  voiceUnsupported: "\u4E0D\u652F\u6301\u8BED\u97F3\u6D88\u606F\u2014\u2014\u8BF7\u53D1\u9001\u6587\u5B57\u6216\u6587\u4EF6\u3002",
  attachSent: "\u{1F4CE} \u6587\u4EF6\u5DF2\u53D1\u9001\u5230 {session}",
  attachHelp: [
    "\u{1F4CE} <b>\u7ED9\u4EE3\u7406\u53D1\u9001\u7167\u7247\u3001\u89C6\u9891\u3001\u8BED\u97F3\u548C\u6587\u4EF6</b>",
    "1. \u76F4\u63A5\u53D1\u9001\u7167\u7247\u3001\u89C6\u9891\u3001\u8BED\u97F3\u6216\u6587\u6863\uFF1A\u5B83\u4F1A\u8FDB\u5165\u6240\u9009\u4F1A\u8BDD\u6216\u6700\u8FD1\u6D3B\u8DC3\u7684\u4F1A\u8BDD\u3002",
    "2. \u5982\u679C\u8FD8\u6CA1\u6709\u4F1A\u8BDD\uFF0C\u673A\u5668\u4EBA\u4F1A\u5728\u6240\u9009\u9879\u76EE\u4E2D\u521B\u5EFA\u65B0\u4EFB\u52A1\u5E76\u628A\u6587\u4EF6\u9644\u7ED9\u5B83\u3002",
    "3. \u56DE\u590D\u67D0\u6761\u901A\u77E5\u6216\u70B9\u6309\u4F1A\u8BDD\u7684\u300C\u270D\uFE0F \u56DE\u590D\u300D\uFF0C\u5373\u53EF\u53D1\u9001\u5230\u90A3\u4E2A\u4F1A\u8BDD\u3002",
    "4. \u4E00\u6B21\u53D1\u9001\u591A\u5F20\u7167\u7247\u6216\u89C6\u9891\u4F1A\u5408\u5E76\u4E3A\u4E00\u4E2A\u76F8\u518C\u4EFB\u52A1\uFF0C\u8BF4\u660E\u6587\u5B57\u4F1A\u6210\u4E3A\u63D0\u793A\u8BCD\u3002",
    "5. \u8BED\u97F3\u6D88\u606F\u4F1A\u5148\u8F6C\u5199\u6210\u6587\u5B57\u518D\u53D1\u7ED9\u4EE3\u7406\u3002",
    "\u9650\u5236\uFF1A\u6700\u5927 20 MB\u3002\u97F3\u9891/\u89C6\u9891\u7406\u89E3\u53D6\u51B3\u4E8E\u6A21\u578B\uFF1B\u5982\u679C\u4E3B\u673A\u62D2\u7EDD\u6587\u4EF6\uFF0C\u8BF7\u6539\u53D1\u6587\u5B57\u6216\u7167\u7247\u3002"
  ].join("\n"),
  attachVoicePrompt: "\u{1F3A4} \u9644\u4EF6\u662F\u8BED\u97F3\u6D88\u606F\u3002\u5982\u679C\u4F60\u80FD\u8BFB\u53D6\u97F3\u9891\uFF0C\u8BF7\u8F6C\u5199\u5E76\u56DE\u7B54\uFF1B\u5426\u5219\u8BF7\u8BF4\u660E\u65E0\u6CD5\u542C\u97F3\u9891\u5E76\u8BA9\u6211\u53D1\u6587\u5B57\u3002",
  attachVideoPrompt: "\u{1F3AC} \u9644\u4EF6\u662F\u89C6\u9891\u3002\u5982\u679C\u4F60\u80FD\u89C2\u770B\u89C6\u9891\uFF0C\u8BF7\u63CF\u8FF0\u91CD\u70B9\u5E76\u56DE\u7B54\uFF1B\u5426\u5219\u8BF7\u8BF4\u660E\u65E0\u6CD5\u89C2\u770B\u5E76\u8BA9\u6211\u53D1\u6587\u5B57\u3002",
  attachRejected: "\u26A0\uFE0F \u4E3B\u673A\u672A\u63A5\u53D7\u6B64\u9644\u4EF6\u2014\u2014\u6240\u9009\u6A21\u578B\u53EF\u80FD\u65E0\u6CD5\u8BFB\u53D6\u97F3\u9891/\u89C6\u9891\u3002\u8BF7\u6539\u53D1\u6587\u5B57\u6216\u7167\u7247\u3002",
  artifactsCaption: "\u{1F4CE} {name}",
  filesButton: "\u{1F4CE} \u6587\u4EF6",
  artifactsEmpty: "\u6700\u540E\u4E00\u6761\u56DE\u590D\u6CA1\u6709\u6587\u4EF6\u3002",
  attachAlbumPrompt: "\u{1F4CE} \u76F8\u518C\uFF1A{count} \u4E2A\u6587\u4EF6",
  transcriptLabel: "\u{1F3A4} \u8F6C\u5199\uFF1A",
  speakButton: "\u{1F50A} \u6717\u8BFB",
  ttsCaption: "\u{1F50A} \u8BED\u97F3\u56DE\u590D",
  ttsPreparing: "\u6B63\u5728\u5408\u6210\u8BED\u97F3\u2026",
  ttsEmpty: "\u6700\u540E\u4E00\u6761\u56DE\u590D\u6CA1\u6709\u53EF\u6717\u8BFB\u7684\u6587\u5B57\u3002",
  ttsFailed: "\u8BED\u97F3\u5408\u6210\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u8BED\u97F3\u8BBE\u7F6E\u3002",
  ttsDisabled: "\u6717\u8BFB\u5DF2\u5173\u95ED\u2014\u2014\u8BF7\u5728 \u8BBE\u7F6E \u2192 \u6717\u8BFB \u4E2D\u5F00\u542F\u3002",
  ttsEnabledToast: "\u6717\u8BFB\u5DF2\u5F00\u542F",
  ttsDisabledToast: "\u6717\u8BFB\u5DF2\u5173\u95ED",
  ttsAutoOn: "\u81EA\u52A8\u6717\u8BFB\u5DF2\u5F00\u542F",
  ttsAutoOff: "\u81EA\u52A8\u6717\u8BFB\u5DF2\u5173\u95ED",
  ttsVoiceApplied: "\u58F0\u97F3\uFF1A{voice}",
  ttsHint: "\u70B9\u51FB\u56DE\u590D\u4E0B\u65B9\u7684\u201C\u{1F50A} \u6717\u8BFB\u201D\uFF0C\u6216\u5F00\u542F\u81EA\u52A8\u6717\u8BFB\u3002\u5F15\u64CE\uFF1A\u672C\u5730\u795E\u7ECF\u7F51\u7EDC Piper\uFF08\u79BB\u7EBF MP3\uFF09\uFF0Cedge-tts \u5907\u7528\uFF0C\u65E0\u9700 ffmpeg\u3002",
  // 实时进度
  progressTitle: "\u23F3 \u6B63\u5728\u5DE5\u4F5C\u2026",
  progressLine: "{session}\n{project} \xB7 {elapsed} \xB7 ${cost}",
  progressSubagents: "\u{1F33F} Subagents: {count} \xB7 ${cost}",
  // 详细摘要
  digestWeeklyHeader: "\u{1F4C5} \u6BCF\u5468\u6458\u8981",
  digestComparedMore: "\u25B2 \u6BD4\u4E0A\u671F {percent}%",
  digestComparedLess: "\u25BC \u6BD4\u4E0A\u671F {percent}%",
  digestNoPrev: "\u6CA1\u6709\u4E0A\u671F\u6570\u636E",
  digestTopHeader: "\u6700\u8D35\u7684\u4F1A\u8BDD\uFF1A",
  digestTopLine: "\u2022 {project}: {title} \u2014 ${cost}",
  // 多选问题
  questionDone: "\u2705 \u5B8C\u6210",
  questionSelected: "\u5DF2\u9009 {count} \u9879",
  questionNeedOne: "\u8BF7\u81F3\u5C11\u9009\u62E9\u4E00\u9879\u3002",
  questionTooMany: "\u9009\u62E9\u7684\u9009\u9879\u8FC7\u591A\u3002",
  questionToggleHint: "\u70B9\u51FB\u9009\u9879\u5207\u6362\uFF0C\u7136\u540E\u6309\u201C\u5B8C\u6210\u201D\u3002",
  // 发送到运行中会话的方式
  settingsDelivery: "\u{1F4E8} \u53D1\u9001\u65B9\u5F0F",
  deliveryTitle: "\u{1F4E8} \u53D1\u9001\u5230\u8FD0\u884C\u4E2D\u7684\u4F1A\u8BDD",
  deliverySteer: "\u26A1 \u7ACB\u5373\u5F15\u5BFC\uFF08\u63D2\u8BDD\uFF09",
  deliveryQueue: "\u{1F550} \u6392\u961F\uFF08\u5F53\u524D\u8F6E\u6B21\u7ED3\u675F\u540E\uFF09",
  deliverySteerShort: "\u7ACB\u5373",
  deliveryQueueShort: "\u6392\u961F",
  deliveryHint: "\u9002\u7528\u4E8E\u53D1\u9001\u7ED9\u6B63\u5728\u8FD0\u884C\u7684\u4F1A\u8BDD\u7684\u6D88\u606F\u3002\u201C\u7ACB\u5373\u5F15\u5BFC\u201D\u5728\u4E0B\u4E00\u6B21\u6A21\u578B\u8C03\u7528\u65F6\u9001\u8FBE\u5E76\u6253\u65AD\u5F53\u524D\u8F6E\u6B21\uFF0C\u201C\u6392\u961F\u201D\u7B49\u5F85\u5F53\u524D\u8F6E\u6B21\u7ED3\u675F\u3002",
  deliverySteerSaved: "\u65B9\u5F0F\uFF1A\u7ACB\u5373",
  deliveryQueueSaved: "\u65B9\u5F0F\uFF1A\u6392\u961F",
  // 已保存的任务模板
  menuTemplates: "\u{1F4CB} \u6A21\u677F",
  commandTemplates: "\u5DF2\u4FDD\u5B58\u7684\u4EFB\u52A1\u6A21\u677F",
  templateSaveButton: "\u{1F4BE} \u5B58\u4E3A\u6A21\u677F",
  templateAskName: "\u8BF7\u53D1\u9001\u6B64\u6A21\u677F\u7684\u540D\u79F0\u3002",
  templateSaved: "\u6A21\u677F\u5DF2\u4FDD\u5B58\uFF1A{name}",
  templatesTitle: "\u{1F4CB} \u5DF2\u4FDD\u5B58\u7684\u6A21\u677F",
  templatesEmpty: "\u8FD8\u6CA1\u6709\u6A21\u677F\u3002\u521B\u5EFA\u4EFB\u52A1\u540E\u5728\u786E\u8BA4\u6D88\u606F\u4E2D\u70B9\u51FB\u201C\u5B58\u4E3A\u6A21\u677F\u201D\u3002",
  templateCardTitle: "\u{1F4CB} {name}",
  templateRunNow: "\u25B6\uFE0F \u7ACB\u5373\u8FD0\u884C",
  templateIn1h: "\u23F0 \u4E00\u5C0F\u65F6\u540E",
  templateDelete: "\u{1F5D1} \u5220\u9664",
  templateDeleted: "\u6A21\u677F\u5DF2\u5220\u9664",
  templateListButton: "\u{1F4CB} \u6A21\u677F\u5217\u8868",
  scheduledPage: "\u7B2C {page}/{pages} \u9875",
  scheduleRunNow: "\u25B6\uFE0F \u7ACB\u5373\u8FD0\u884C",
  scheduleSnooze1h: "\u23F0 +1 \u5C0F\u65F6",
  scheduleSnoozed: "\u5DF2\u63A8\u8FDF 1 \u5C0F\u65F6",
  templateRenameButton: "\u270F\uFE0F \u91CD\u547D\u540D",
  templateAskRename: "\u8BF7\u53D1\u9001 {name} \u7684\u65B0\u540D\u79F0\u3002",
  templateRenamed: "\u6A21\u677F\u5DF2\u91CD\u547D\u540D\uFF1A{name}",
  menuDigest: "\u{1F4CA} \u6458\u8981",
  commandDigest: "\u8D39\u7528\u6458\u8981\uFF08\u5F53\u5929\u6216\u4E00\u5468\uFF09",
  digestDayButton: "\u{1F4C5} \u4ECA\u5929",
  digestWeekButton: "\u{1F5D3} \u4E00\u5468",
  scheduleSnooze3h: "\u23F0 +3 \u5C0F\u65F6",
  scheduleSnoozeTomorrow: "\u{1F305} \u660E\u5929 09:00",
  scheduleSnoozed3h: "\u5DF2\u63A8\u8FDF 3 \u5C0F\u65F6",
  scheduleSnoozedTomorrow: "\u5DF2\u63A8\u8FDF\u5230\u660E\u5929 09:00",
  scheduleEditButton: "\u270F\uFE0F \u4FEE\u6539\u5185\u5BB9",
  scheduleEditAsk: "\u270F\uFE0F \u53D1\u9001\u65B0\u7684\u4EFB\u52A1\u5185\u5BB9\u3002",
  templateEditButton: "\u270F\uFE0F \u4FEE\u6539\u5185\u5BB9",
  templateAskEdit: "\u8BF7\u53D1\u9001\u6A21\u677F {name} \u7684\u65B0\u5185\u5BB9\u3002",
  digestYesterdayHeader: "\u{1F4C5} \u6628\u65E5\u6458\u8981",
  digestYesterdayButton: "\u23EA \u6628\u5929",
  templateTomorrow: "\u{1F305} \u660E\u5929 09:00"
};

// src2/i18n/index.ts
var CATALOGS = { en, it, ru, zh };
var MESSAGE_KEYS = Object.keys(en);
function t(lang, key, vars = {}) {
  let out = CATALOGS[lang][key];
  for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(v);
  return out;
}
function decisionLabel(lang, decision) {
  const key = decision === "reject" ? "decisionReject" : decision === "always" ? "decisionAlways" : "decisionOnce";
  return t(lang, key);
}

// src2/msgmap.ts
import fs3 from "node:fs";
import path3 from "node:path";

// src2/storage.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { randomBytes } from "node:crypto";
function writeFileAtomic(target, data) {
  fs2.mkdirSync(path2.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    fs2.writeFileSync(tmp, data);
    for (let attempt = 0; ; attempt++) {
      try {
        fs2.renameSync(tmp, target);
        break;
      } catch (error) {
        const code = error.code;
        if (attempt < 4 && (code === "EPERM" || code === "EACCES" || code === "EBUSY")) {
          sleepSync(10);
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    try {
      fs2.unlinkSync(tmp);
    } catch {
    }
    throw error;
  }
}
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
function withFileLock(lockDir, name, work, options = {}) {
  const lockFile = path2.join(lockDir, `${name}.lock`);
  const timeoutMs = options.timeoutMs ?? 1500;
  const staleMs = options.staleMs ?? 1e4;
  const started = Date.now();
  let acquired = false;
  try {
    fs2.mkdirSync(lockDir, { recursive: true });
  } catch {
  }
  while (!acquired && Date.now() - started <= timeoutMs) {
    try {
      const fd = fs2.openSync(lockFile, "wx");
      try {
        fs2.writeFileSync(fd, String(process.pid));
      } catch {
      } finally {
        fs2.closeSync(fd);
      }
      acquired = true;
    } catch (error) {
      const code = error.code;
      if (code !== "EEXIST") break;
      try {
        const stat = fs2.statSync(lockFile);
        if (Date.now() - stat.mtimeMs > staleMs) {
          try {
            fs2.unlinkSync(lockFile);
          } catch {
          }
          continue;
        }
      } catch {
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
        fs2.unlinkSync(lockFile);
      } catch {
      }
    }
  }
}

// src2/msgmap.ts
var FILE = "reply-targets.ndjson";
var MAX_AGE_MS = 14 * 864e5;
var COMPACT_BYTES = 256 * 1024;
var KEEP_ENTRIES = 400;
function targetFile(ctx) {
  return path3.join(ctx.lockDir, FILE);
}
function validEntry(value) {
  const entry = value;
  return entry !== null && typeof entry === "object" && Number.isInteger(entry.m) && Number(entry.m) > 0 && typeof entry.s === "string" && entry.s !== "" && typeof entry.t === "number";
}
function readEntries(ctx) {
  try {
    return fs3.readFileSync(targetFile(ctx), "utf8").split("\n").map((line) => {
      if (line.trim() === "") return void 0;
      try {
        return JSON.parse(line);
      } catch {
        return void 0;
      }
    }).filter(validEntry);
  } catch {
    return [];
  }
}
function compact(ctx, now) {
  const kept = readEntries(ctx).filter((entry) => now - entry.t <= MAX_AGE_MS).slice(-KEEP_ENTRIES);
  const body = kept.map((entry) => JSON.stringify(entry)).join("\n");
  try {
    writeFileAtomic(targetFile(ctx), kept.length > 0 ? `${body}
` : "");
  } catch {
  }
}
function rememberReplyTarget(ctx, messageId, sessionID) {
  if (messageId === void 0 || !Number.isInteger(messageId) || messageId <= 0) return;
  if (sessionID === "") return;
  const now = Date.now();
  try {
    withFileLock(ctx.lockDir, "msgmap", () => {
      try {
        if (fs3.statSync(targetFile(ctx)).size > COMPACT_BYTES) compact(ctx, now);
      } catch {
      }
      const entry = { m: messageId, s: sessionID, t: now };
      fs3.appendFileSync(targetFile(ctx), `${JSON.stringify(entry)}
`);
    });
  } catch (error) {
    ctx.logError(`reply target save failed: ${String(error)}`);
  }
}
function replyTargetOf(ctx, messageId) {
  if (messageId === void 0) return void 0;
  const now = Date.now();
  const entries = readEntries(ctx);
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.m !== messageId) continue;
    if (now - entry.t > MAX_AGE_MS) return void 0;
    return entry.s;
  }
  return void 0;
}

// src2/sessions.ts
import { basename } from "node:path";

// src2/format.ts
var ELLIPSIS = "\u2026";
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function truncate(value, max) {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - ELLIPSIS.length))}${ELLIPSIS}`;
}
function truncateHtml(value, max) {
  if (value.length <= max) return value;
  const build = (limit2) => {
    let out = "";
    let i = 0;
    const open = [];
    while (i < limit2) {
      if (value[i] === "<") {
        const end = value.indexOf(">", i);
        if (end === -1 || end + 1 > limit2) break;
        const tag = value.slice(i, end + 1);
        const name = /^<\/?([a-z0-9]+)/i.exec(tag)?.[1]?.toLowerCase();
        if (name) {
          if (tag.startsWith("</")) {
            const at = open.lastIndexOf(name);
            if (at !== -1) open.splice(at, 1);
          } else if (!tag.endsWith("/>")) {
            open.push(name);
          }
        }
        out += tag;
        i = end + 1;
        continue;
      }
      if (value[i] === "&") {
        const end = value.indexOf(";", i);
        if (end === -1 || end - i > 10 || end + 1 > limit2) break;
        out += value.slice(i, end + 1);
        i = end + 1;
        continue;
      }
      out += value[i];
      i++;
    }
    out = `${out.trimEnd()}${ELLIPSIS}`;
    for (let j = open.length - 1; j >= 0; j--) out += `</${open[j]}>`;
    return out;
  };
  let limit = Math.max(1, max - ELLIPSIS.length);
  for (; ; ) {
    const candidate = build(limit);
    if (candidate.length <= max || limit <= 1) return candidate;
    limit = Math.max(1, limit - (candidate.length - max) - 1);
  }
}
function bullets(items, max = 3) {
  const shown = items.slice(0, max).map((s) => `<code>${escapeHtml(truncate(s, 120))}</code>`);
  if (items.length > max) shown.push(`<i>+${items.length - max}</i>`);
  return shown.join("\n");
}
function header(title, ctx, sessionID) {
  const lines = [`<b>${title}</b>`];
  const who = [];
  if (ctx.project) who.push(`${t(ctx.language, "project")}: ${escapeHtml(ctx.project)}`);
  const st = sessionID ? ctx.sessionTitle?.(sessionID) : void 0;
  if (st) who.push(`${t(ctx.language, "session")}: ${escapeHtml(truncate(st, 80))}`);
  if (who.length > 0) lines.push(who.join(" \xB7 "));
  return lines.join("\n");
}
function formatPermission(data, ctx, mode = "plain") {
  const head = header(t(ctx.language, "permission"), ctx, data.sessionID);
  const resources = ctx.hideCommands ? `<i>[${data.resources?.length ?? 0}]</i>` : bullets(data.resources ?? []);
  const body = [head, `<b>${escapeHtml(data.action)}</b>`, resources];
  if (mode === "plain") body.push("", t(ctx.language, "permissionAnswerInTerminal"));
  return truncateHtml(body.join("\n"), ctx.maxBody);
}
function formatQuestion(data, ctx, mode = "plain") {
  const form = data.form;
  const head = header(t(ctx.language, "question"), ctx, form.sessionID);
  const body = [head, `<b>${escapeHtml(truncate(form.title ?? "", 120))}</b>`];
  const fields = form.fields ?? [];
  for (const field of fields.slice(0, 5)) {
    const options = (field.options ?? []).slice(0, 5).map((o) => `  \u2022 ${escapeHtml(truncate(o.label ?? o.value, 60))}`).join("\n");
    const description = typeof field.description === "string" && field.description !== "" ? `<i>${escapeHtml(truncate(field.description, 300))}</i>` : void 0;
    body.push(
      [
        `<b>${escapeHtml(truncate(field.title ?? field.key, 80))}</b>`,
        description,
        options.length > 0 ? options : `<i>${escapeHtml(field.type)}</i>`
      ].filter((line) => line !== void 0).join("\n")
    );
  }
  if (fields.length > 5) body.push(`<i>+${fields.length - 5}</i>`);
  body.push("");
  body.push(
    mode === "buttons" ? t(ctx.language, "answerWithButtons") : t(ctx.language, "answerInTerminal")
  );
  return truncateHtml(body.join("\n"), ctx.maxBody);
}
function formatCompleted(sessionID, ctx, info) {
  const head = header(t(ctx.language, "completed"), ctx, sessionID);
  const usage = info ? formatUsage(info.tokens, info.cost, ctx.language) : void 0;
  return truncateHtml(usage ? `${head}
${usage}` : head, ctx.maxBody);
}
function compactTokens(n) {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 999500) return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 995) return `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(n));
}
function formatCost(n) {
  if (!Number.isFinite(n) || n <= 0) return "0";
  return n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}
function formatUsage(tokens, cost, lang) {
  const input = Math.max(0, tokens?.input ?? 0) + Math.max(0, tokens?.cache?.read ?? 0) + Math.max(0, tokens?.cache?.write ?? 0);
  const output = Math.max(0, tokens?.output ?? 0) + Math.max(0, tokens?.reasoning ?? 0);
  const c = Math.max(0, cost ?? 0);
  if (input === 0 && output === 0 && c === 0) return void 0;
  const label = t(lang, "usageLabel");
  const costStr = formatCost(c);
  if (!tokens && costStr !== "0") return `${label} $${costStr}`;
  const line = `${label} ${compactTokens(input)} ${t(lang, "usageIn")} \xB7 ${compactTokens(output)} ${t(lang, "usageOut")}`;
  return costStr === "0" ? line : `${line} \xB7 $${costStr}`;
}
function limitLabel(type, lang) {
  switch (type) {
    case "provider.free-limit":
      return t(lang, "limitFree");
    case "provider.quota":
      return t(lang, "limitQuota");
    case "provider.rate-limit":
      return t(lang, "limitRate");
    case "provider.budget-limit":
      return t(lang, "limitBudget");
    case "provider.model-budget-limit":
      return t(lang, "limitModelBudget");
    default:
      return void 0;
  }
}
function formatFailed(error, ctx) {
  const label = error?.type ? limitLabel(error.type, ctx.language) : void 0;
  const kind = label ?? (error?.type ? ` <code>${escapeHtml(error.type)}</code>` : "");
  const msg = error?.message ? escapeHtml(truncate(error.message, 400)) : t(ctx.language, "empty");
  return truncateHtml([header(t(ctx.language, "failed"), ctx), kind, msg].join("\n"), ctx.maxBody);
}
function formatCancelled(sessionID, ctx) {
  return truncateHtml(header(t(ctx.language, "cancelled"), ctx, sessionID), ctx.maxBody);
}
function formatElapsed(ms, lang = "en") {
  const total = Math.max(0, Math.floor(ms / 1e3));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total % 3600 / 60);
  const seconds = total % 60;
  const pad = (value) => String(value).padStart(2, "0");
  if (lang === "ru") {
    if (hours > 0) return `${hours} \u0447 ${pad(minutes)} \u043C\u0438\u043D`;
    if (minutes > 0) return `${minutes} \u043C\u0438\u043D ${pad(seconds)} \u0441`;
    return `${seconds} \u0441`;
  }
  if (lang === "zh") {
    if (hours > 0) return `${hours} \u5C0F\u65F6 ${pad(minutes)} \u5206`;
    if (minutes > 0) return `${minutes} \u5206 ${pad(seconds)} \u79D2`;
    return `${seconds} \u79D2`;
  }
  if (hours > 0) return `${hours}h ${pad(minutes)}m`;
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}
function formatProgress(lang, title, project, startedAt, cost, subagents) {
  const lines = [
    `<b>${t(lang, "progressTitle")}</b>`,
    t(lang, "progressLine", {
      session: `<b>${escapeHtml(truncate(title, 80))}</b>`,
      project: escapeHtml(project),
      elapsed: formatElapsed(Date.now() - startedAt, lang),
      cost: formatCost(cost)
    })
  ];
  if (subagents && subagents.count > 0) {
    lines.push(
      t(lang, "progressSubagents", {
        count: String(subagents.count),
        cost: formatCost(subagents.cost)
      })
    );
  }
  return lines.join("\n");
}
function formatDiffSummary(lang, files) {
  if (files.length === 0) return void 0;
  const additions = files.reduce((sum, file) => sum + Math.max(0, file.additions), 0);
  const deletions = files.reduce((sum, file) => sum + Math.max(0, file.deletions), 0);
  return t(lang, "diffHeader", {
    files: String(files.length),
    additions: String(additions),
    deletions: String(deletions)
  });
}

// src2/sessions.ts
function dirKey(directory) {
  return directory.trim().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/\/$/, "").toLowerCase();
}
function projectLabel(directory) {
  const cleaned = directory.replace(/[\\/]+$/, "");
  return basename(cleaned.replace(/\\/g, "/")) || cleaned || directory;
}
async function listProjects(ctx) {
  const out = /* @__PURE__ */ new Map();
  const add = (directory, alias) => {
    if (!directory) return;
    const key = dirKey(directory);
    if (out.has(key)) {
      if (alias && !out.get(key)?.alias) out.set(key, { ...out.get(key), alias });
      return;
    }
    out.set(key, { directory, label: alias ?? projectLabel(directory), alias });
  };
  add(ctx.root);
  for (const [alias, directory] of Object.entries(ctx.config.projects)) add(directory, alias);
  const list = ctx.client.project?.list;
  if (list) {
    try {
      const page = await list();
      const projects = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
      for (const project of projects) {
        if (typeof project?.canonical === "string") add(project.canonical);
      }
    } catch (error) {
      ctx.logError(`project.list failed: ${String(error)}`);
    }
  }
  return [...out.values()];
}
async function resolveProject(ctx, token) {
  let trimmed = (token ?? "").trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (trimmed === "") {
    return { directory: ctx.root, label: projectLabel(ctx.root) };
  }
  const key = trimmed.toLowerCase();
  const configured = ctx.config.projects[key];
  if (configured) {
    return { directory: configured, label: key, alias: key };
  }
  const projects = await listProjects(ctx);
  const normalizedToken = dirKey(trimmed);
  const byAlias = projects.find((p) => p.alias?.toLowerCase() === key);
  if (byAlias) return byAlias;
  const byPath = projects.find((p) => dirKey(p.directory) === normalizedToken);
  if (byPath) return byPath;
  const byLabel = projects.find((p) => p.label.toLowerCase() === key);
  if (byLabel) return byLabel;
  const bySubstring = projects.find((p) => dirKey(p.directory).includes(normalizedToken));
  return bySubstring;
}
function unwrapArray(page) {
  if (Array.isArray(page)) return page;
  if (Array.isArray(page?.data)) return page.data;
  return [];
}
async function listSessions(ctx, limit = 500) {
  const list = ctx.client.session?.list;
  if (!list) return [];
  try {
    const page = await list({ limit, archived: false });
    return unwrapArray(page).filter((s) => typeof s?.id === "string");
  } catch (error) {
    ctx.logError(`session.list failed: ${String(error)}`);
    return [];
  }
}
async function listAllSessions(ctx, limit = 500) {
  const map = /* @__PURE__ */ new Map();
  const add = (items) => {
    for (const session of items) {
      if (typeof session?.id === "string") map.set(session.id, session);
    }
  };
  add(await listSessions(ctx, limit));
  const list = ctx.client.session?.list;
  if (!list) return [...map.values()];
  const covered = new Set(
    [...map.values()].map((s) => dirKey(s.location?.directory ?? s.directory ?? ""))
  );
  const projects = await listProjects(ctx);
  const pending = projects.filter((p) => !covered.has(dirKey(p.directory)));
  await Promise.allSettled(
    pending.map(async (project) => {
      try {
        const page = await list({ limit, archived: false, directory: project.directory });
        add(unwrapArray(page));
      } catch (error) {
        ctx.logError(`session.list failed for ${project.directory}: ${String(error)}`);
      }
    })
  );
  return [...map.values()];
}
async function activeSessionIDs(ctx) {
  const active = ctx.client.session?.active;
  if (!active) return /* @__PURE__ */ new Set();
  try {
    const result = await active({});
    const data = result && !Array.isArray(result) && typeof result === "object" && "data" in result ? result.data : result;
    if (Array.isArray(data)) {
      return new Set(
        data.map((item) => item?.id).filter((id) => typeof id === "string")
      );
    }
    if (data && typeof data === "object") {
      return new Set(
        Object.entries(data).filter(([, value]) => value?.type !== "idle").map(([id]) => id)
      );
    }
    return /* @__PURE__ */ new Set();
  } catch (error) {
    ctx.logError(`session.active failed: ${String(error)}`);
    return /* @__PURE__ */ new Set();
  }
}
function runningSessionView(sessions, active) {
  const byID = /* @__PURE__ */ new Map();
  for (const session of sessions) {
    if (typeof session.id === "string") byID.set(session.id, session);
  }
  const running = /* @__PURE__ */ new Set();
  const children = /* @__PURE__ */ new Map();
  const orphans = [];
  for (const session of sessions) {
    if (typeof session.id !== "string") continue;
    const busy = session.time?.busy ?? 0;
    const idle = session.time?.idle ?? 0;
    if (!active.has(session.id) && !(busy > 0 && busy > idle)) continue;
    running.add(session.id);
    if (!session.parentID) continue;
    const list = children.get(session.parentID) ?? [];
    list.push(session);
    children.set(session.parentID, list);
    if (!byID.has(session.parentID)) orphans.push(session);
  }
  for (const parentID of children.keys()) {
    if (byID.has(parentID)) running.add(parentID);
  }
  return { running, children, orphans };
}
function sessionsOf(sessions, directory) {
  const key = dirKey(directory);
  return sessions.filter((s) => dirKey(s.location?.directory ?? s.directory ?? "") === key).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0));
}
function activeSession(sessions, directory, active) {
  const running = runningSessionView(sessions, active ?? /* @__PURE__ */ new Set()).running;
  return sessionsOf(sessions, directory).find((s) => !s.parentID && running.has(s.id));
}
function extractFileParts(parts) {
  const out = [];
  const seen2 = /* @__PURE__ */ new Set();
  const visit = (value, depth) => {
    if (value === null || typeof value !== "object" || depth > 6) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (seen2.has(value)) return;
    seen2.add(value);
    const obj = value;
    if (obj.type === "file" || obj.type === "image") {
      const raw = typeof obj.uri === "string" ? obj.uri : typeof obj.url === "string" ? obj.url : void 0;
      if (raw && raw !== "") out.push(value);
    }
    if (Array.isArray(obj.content)) visit(obj.content, depth + 1);
    if (obj.state && typeof obj.state === "object") {
      const state = obj.state;
      if (Array.isArray(state.content)) visit(state.content, depth + 1);
    }
    if (Array.isArray(obj.parts)) visit(obj.parts, depth + 1);
  };
  visit(parts, 0);
  return out;
}
async function lastAssistantContent(ctx, sessionID) {
  const read2 = ctx.client.session?.context;
  if (!read2) return { parts: [], artifacts: [] };
  try {
    const page = await read2({ sessionID });
    const messages = unwrapArray(page);
    let lastAssistant = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if ((message?.type ?? message?.role) === "assistant") {
        lastAssistant = i;
        break;
      }
    }
    if (lastAssistant < 0) return { parts: [], artifacts: [] };
    const last = messages[lastAssistant];
    const parts = last.content ?? last.parts ?? [];
    let text2;
    for (let j = parts.length - 1; j >= 0; j--) {
      const part = parts[j];
      if (part?.type === "text" && typeof part.text === "string" && part.text.trim() !== "") {
        text2 = part.text.trim();
        break;
      }
    }
    let turnStart = lastAssistant;
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if ((message?.type ?? message?.role) === "user") {
        turnStart = i + 1;
        break;
      }
    }
    if (turnStart > lastAssistant) turnStart = lastAssistant;
    const artifacts = [];
    const seen2 = /* @__PURE__ */ new Set();
    for (let i = turnStart; i < messages.length; i++) {
      const message = messages[i];
      if (!message || (message.type ?? message.role) !== "assistant") continue;
      for (const part of extractFileParts(message.content ?? message.parts ?? [])) {
        const raw = part.uri ?? part.url ?? "";
        if (!raw || seen2.has(raw)) continue;
        seen2.add(raw);
        artifacts.push(part);
      }
    }
    return { text: text2, parts, artifacts };
  } catch (error) {
    ctx.logError(`session.context failed: ${String(error)}`);
    return { parts: [], artifacts: [] };
  }
}
async function lastAssistantText(ctx, sessionID) {
  return (await lastAssistantContent(ctx, sessionID)).text;
}
async function estimateContext(ctx, sessionID) {
  const read2 = ctx.client.session?.context;
  if (!read2) return void 0;
  try {
    const page = await read2({ sessionID });
    const messages = unwrapArray(page);
    let chars = 0;
    for (const message of messages) {
      if (typeof message.text === "string") chars += message.text.length;
      const parts = message.content ?? message.parts ?? [];
      for (const part of parts) {
        if (typeof part?.text === "string") chars += part.text.length;
        else if (typeof part?.name === "string") chars += part.name.length + 24;
      }
    }
    return {
      tokens: Math.ceil(chars / 4) + messages.length * 12,
      messages: messages.length,
      chars
    };
  } catch (error) {
    ctx.logError(`context estimate failed: ${String(error)}`);
    return void 0;
  }
}
async function modelContextLimit(ctx, sessionID) {
  const get = ctx.client.session?.get;
  const list = ctx.client.model?.list;
  if (!get || !list) return void 0;
  try {
    const info = await get({ sessionID });
    const model = info?.model;
    if (!model?.id || !model.providerID) return void 0;
    const directory = info.location?.directory ?? info.directory;
    const page = await list({ directory, type: "chat" });
    const items = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    const found = items.find(
      (item) => item.modelID === model.id && item.providerID === model.providerID
    );
    const limit = found?.limit?.context;
    return typeof limit === "number" && limit > 0 ? limit : void 0;
  } catch (error) {
    ctx.logError(`model limit lookup failed: ${String(error)}`);
    return void 0;
  }
}
async function renderTranscript(ctx, sessionID, title) {
  const read2 = ctx.client.session?.context;
  if (!read2) return void 0;
  try {
    const page = await read2({ sessionID });
    const messages = unwrapArray(page);
    const lines = [
      `# ${title}`,
      "",
      `- Session: \`${sessionID}\``,
      `- Exported: ${(/* @__PURE__ */ new Date()).toISOString()}`,
      ""
    ];
    for (const message of messages) {
      const role = (message.type ?? message.role ?? "message").toUpperCase();
      const when = typeof message.time?.created === "number" ? new Date(message.time.created).toISOString() : "";
      lines.push(`## ${role}${when ? ` \xB7 ${when}` : ""}`, "");
      if (typeof message.text === "string" && message.text.trim() !== "") {
        lines.push(message.text.trim(), "");
      }
      const parts = message.content ?? message.parts ?? [];
      for (const part of parts) {
        if (typeof part?.text === "string" && part.text.trim() !== "") {
          lines.push(part.text.trim(), "");
        } else if (typeof part?.name === "string" || typeof part?.filename === "string") {
          lines.push(`> Attachment: ${part.name ?? part.filename}`, "");
        }
      }
    }
    return lines.join("\n");
  } catch (error) {
    ctx.logError(`transcript export failed: ${String(error)}`);
    return void 0;
  }
}
function tokenSums(tokens) {
  const input = Math.max(0, tokens?.input ?? 0) + Math.max(0, tokens?.cache?.read ?? 0) + Math.max(0, tokens?.cache?.write ?? 0);
  const output = Math.max(0, tokens?.output ?? 0) + Math.max(0, tokens?.reasoning ?? 0);
  return { input, output };
}
async function collectStats(ctx, since, until = Number.POSITIVE_INFINITY, directory) {
  const scope = directory ? dirKey(directory) : void 0;
  const all = await listAllSessions(ctx);
  const aliasByDir = /* @__PURE__ */ new Map();
  for (const [alias, directory2] of Object.entries(ctx.config.projects)) {
    aliasByDir.set(dirKey(directory2), alias);
  }
  const snapshot = {
    sessions: 0,
    cost: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    avgMs: 0,
    medianMs: 0,
    durationCount: 0,
    longCount: 0,
    lifeCost: 0,
    lifeSessions: 0,
    projects: [],
    models: [],
    agents: [],
    top: []
  };
  const byProject = /* @__PURE__ */ new Map();
  const byModel = /* @__PURE__ */ new Map();
  const byAgent = /* @__PURE__ */ new Map();
  const durations = [];
  const top = [];
  for (const session of all) {
    const updated = session.time?.updated ?? 0;
    const directory2 = session.location?.directory ?? session.directory ?? ctx.root;
    const key = dirKey(directory2);
    if (scope && key !== scope) continue;
    snapshot.lifeCost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) snapshot.lifeSessions += 1;
    if (updated < since || updated >= until) continue;
    const cost = Math.max(0, session.cost ?? 0);
    const tokens = tokenSums(session.tokens);
    snapshot.cost += cost;
    snapshot.input += tokens.input;
    snapshot.output += tokens.output;
    snapshot.cacheRead += Math.max(0, session.tokens?.cache?.read ?? 0);
    if (!session.parentID) {
      snapshot.sessions += 1;
      const created = session.time?.created ?? 0;
      if (created > 0 && updated >= created) {
        const duration = updated - created;
        durations.push(duration);
        if (duration > 36e5) snapshot.longCount += 1;
      }
    }
    const label = aliasByDir.get(key) ?? projectLabel(directory2);
    const entry = byProject.get(key) ?? { label, cost: 0, sessions: 0, input: 0, output: 0 };
    entry.cost += cost;
    entry.input += tokens.input;
    entry.output += tokens.output;
    if (!session.parentID) entry.sessions += 1;
    byProject.set(key, entry);
    const modelLabel = session.model?.id ?? session.model?.providerID;
    if (modelLabel) {
      const model = byModel.get(modelLabel) ?? { label: modelLabel, cost: 0, sessions: 0 };
      model.cost += cost;
      if (!session.parentID) model.sessions += 1;
      byModel.set(modelLabel, model);
    }
    const agentLabel = session.agent;
    if (agentLabel) {
      const agent = byAgent.get(agentLabel) ?? { label: agentLabel, cost: 0, sessions: 0 };
      agent.cost += cost;
      if (!session.parentID) agent.sessions += 1;
      byAgent.set(agentLabel, agent);
    }
    if (!session.parentID && cost > 0) {
      top.push({
        sessionID: session.id,
        title: session.title ?? session.id,
        project: label,
        cost
      });
    }
  }
  durations.sort((a, b) => a - b);
  snapshot.durationCount = durations.length;
  snapshot.avgMs = durations.length > 0 ? durations.reduce((sum, value) => sum + value, 0) / durations.length : 0;
  snapshot.medianMs = durations.length > 0 ? durations[Math.floor(durations.length / 2)] : 0;
  snapshot.projects = [...byProject.values()].sort(
    (a, b) => b.cost - a.cost || b.sessions - a.sessions
  );
  snapshot.models = [...byModel.values()].sort((a, b) => b.cost - a.cost || b.sessions - a.sessions).slice(0, 3);
  snapshot.agents = [...byAgent.values()].sort((a, b) => b.cost - a.cost || b.sessions - a.sessions).slice(0, 4);
  snapshot.top = top.sort((a, b) => b.cost - a.cost).slice(0, 3);
  return snapshot;
}
async function collectTimeline(ctx, days = 7, directory) {
  const all = await listAllSessions(ctx);
  const scope = directory ? dirKey(directory) : void 0;
  const now = /* @__PURE__ */ new Date();
  const buckets = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    buckets.push({
      key: `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`,
      label: String(day.getDate()).padStart(2, "0"),
      cost: 0,
      sessions: 0
    });
  }
  const indexByKey = new Map(buckets.map((bucket, index) => [bucket.key, index]));
  for (const session of all) {
    const updated = session.time?.updated ?? 0;
    if (updated <= 0) continue;
    const directory2 = session.location?.directory ?? session.directory ?? ctx.root;
    if (scope && dirKey(directory2) !== scope) continue;
    const date = new Date(updated);
    const index = indexByKey.get(`${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`);
    if (index === void 0) continue;
    const bucket = buckets[index];
    bucket.cost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) bucket.sessions += 1;
  }
  return buckets.map(({ label, cost, sessions }) => ({ label, cost, sessions }));
}
function sparkline(buckets, maxOverride) {
  const marks = ["\u2581", "\u2582", "\u2583", "\u2584", "\u2585", "\u2586", "\u2587", "\u2588"];
  const max = maxOverride ?? Math.max(...buckets.map((bucket) => bucket.cost), 0);
  if (max <= 0) return "\u2581".repeat(Math.max(1, buckets.length));
  return buckets.map((bucket) => {
    const index = Math.min(marks.length - 1, Math.round(bucket.cost / max * (marks.length - 1)));
    return marks[Math.max(0, index)];
  }).join("");
}
async function collectHours(ctx, days = 7, directory) {
  const all = await listAllSessions(ctx);
  const scope = directory ? dirKey(directory) : void 0;
  const since = Date.now() - days * 864e5;
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    label: String(hour).padStart(2, "0"),
    cost: 0,
    sessions: 0
  }));
  for (const session of all) {
    const updated = session.time?.updated ?? 0;
    if (updated < since) continue;
    const directory2 = session.location?.directory ?? session.directory ?? ctx.root;
    if (scope && dirKey(directory2) !== scope) continue;
    const hour = new Date(updated).getHours();
    const bucket = buckets[hour];
    bucket.cost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) bucket.sessions += 1;
  }
  return buckets;
}
function statsCsv(snapshot) {
  const escape = (value) => /[;"\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const rows = [["project", "sessions", "cost_usd", "input_tokens", "output_tokens"]];
  for (const project of snapshot.projects) {
    rows.push([
      project.label,
      String(project.sessions),
      project.cost.toFixed(4),
      String(project.input),
      String(project.output)
    ]);
  }
  rows.push([
    "TOTAL",
    String(snapshot.sessions),
    snapshot.cost.toFixed(4),
    String(snapshot.input),
    String(snapshot.output)
  ]);
  return `\uFEFF${rows.map((row) => row.map(escape).join(";")).join("\n")}
`;
}
function bar(value, max, width = 10) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) {
    return "\u2591".repeat(width);
  }
  const filled = Math.max(value > 0 ? 1 : 0, Math.round(value / max * width));
  return "\u2588".repeat(Math.min(width, filled)) + "\u2591".repeat(Math.max(0, width - filled));
}
function formatStats(snapshot, lang, header2, options = {}) {
  const lines = [`<b>${escapeHtml(header2)}</b>`];
  if (snapshot.projects.length === 0) {
    lines.push(t(lang, "statsEmpty"));
    return lines.join("\n");
  }
  const average = snapshot.sessions > 0 ? snapshot.cost / snapshot.sessions : 0;
  lines.push(
    t(lang, "statsTotals", {
      sessions: String(snapshot.sessions),
      cost: formatCost(snapshot.cost),
      avg: formatCost(Number(average.toFixed(3)))
    })
  );
  lines.push(
    t(lang, "statsTokens", {
      input: compactTokens(snapshot.input),
      output: compactTokens(snapshot.output)
    })
  );
  if (snapshot.cacheRead > 0) {
    lines.push(t(lang, "statsCache", { cache: compactTokens(snapshot.cacheRead) }));
  }
  if (snapshot.durationCount > 0 && snapshot.avgMs > 0) {
    lines.push(
      t(lang, "statsDurations", {
        avg: formatElapsed(snapshot.avgMs, lang),
        median: formatElapsed(snapshot.medianMs, lang)
      })
    );
  }
  if (snapshot.longCount > 0) {
    lines.push(t(lang, "statsLong", { count: String(snapshot.longCount) }));
  }
  const previous = options.previous;
  if (previous && previous.cost > 0) {
    const diff = snapshot.cost - previous.cost;
    const percent = Math.round(Math.abs(diff) / previous.cost * 100);
    lines.push(
      percent < 3 ? t(lang, "statsTrendFlat") : t(lang, diff >= 0 ? "statsTrendMore" : "statsTrendLess", {
        percent: String(percent)
      })
    );
  } else if (previous && snapshot.cost <= 0) {
    lines.push(t(lang, "statsTrendFlat"));
  } else if (previous) {
    lines.push(`<i>${t(lang, "statsNoPrev")}</i>`);
  }
  const budget = options.budget;
  if (budget && budget.limit > 0) {
    const spent = Math.max(0, budget.limit - Math.max(0, budget.left));
    const percent = Math.max(
      0,
      Math.min(100, Math.round(spent / budget.limit * 100))
    );
    lines.push(
      t(lang, "statsBudgetLeft", {
        spent: formatCost(spent),
        limit: formatCost(budget.limit),
        percent: String(percent)
      }),
      `${bar(percent, 100)}`
    );
  }
  const forecast = options.forecast;
  if (forecast && forecast.projected > 0) {
    lines.push(
      forecast.percent === void 0 ? t(lang, "statsForecast", { cost: formatCost(forecast.projected) }) : t(lang, "statsForecastBudget", {
        cost: formatCost(forecast.projected),
        percent: String(forecast.percent)
      })
    );
  }
  const timeline = options.timeline;
  if (timeline && timeline.length > 1) {
    const peak = Math.max(...timeline.map((bucket) => bucket.cost), 0);
    if (peak > 0) {
      lines.push(
        t(lang, "statsSpark", {
          bars: `<code>${sparkline(timeline)}</code>`,
          peak: formatCost(peak)
        })
      );
    }
  }
  const hours = options.hours;
  if (hours && hours.length > 0) {
    const peak = hours.reduce(
      (best, bucket) => bucket.cost > best.cost ? bucket : best,
      hours[0]
    );
    if (peak.cost > 0) {
      lines.push(
        t(lang, "statsHeat", {
          bars: `<code>${sparkline(hours)}</code>`,
          hour: `${String(peak.label).padStart(2, "0")}:00`,
          cost: formatCost(peak.cost),
          sessions: String(peak.sessions)
        })
      );
    }
  }
  const lifetime = options.lifetime;
  if (lifetime && lifetime.cost > 0) {
    lines.push(
      t(lang, "statsLifetime", {
        cost: formatCost(lifetime.cost),
        sessions: String(lifetime.sessions)
      })
    );
  }
  const previousProjects = new Map(
    (options.previous?.projects ?? []).map((project) => [project.label, project.cost])
  );
  const trendOf = (project) => {
    const before = previousProjects.get(project.label);
    if (!options.previous || before === void 0 || before <= 0) return "";
    const percent = Math.round((project.cost - before) / before * 100);
    if (Math.abs(percent) < 10) return "";
    return ` \xB7 ${percent > 0 ? "\u25B2" : "\u25BC"}${Math.abs(percent)}%`;
  };
  const maxProject = Math.max(...snapshot.projects.map((p) => p.cost), 0);
  lines.push("", `<b>${t(lang, "statsProjectsHeader")}</b>`);
  const shown = snapshot.projects.slice(0, 6);
  for (const project of shown) {
    lines.push(
      t(lang, "statsProjectLine", {
        bar: bar(project.cost, maxProject),
        project: escapeHtml(project.label),
        cost: formatCost(project.cost),
        sessions: String(project.sessions),
        trend: trendOf(project)
      })
    );
  }
  if (snapshot.projects.length > shown.length) {
    lines.push(`<i>+${snapshot.projects.length - shown.length}</i>`);
  }
  if (snapshot.models.length > 1) {
    const maxModel = Math.max(...snapshot.models.map((m) => m.cost), 0);
    lines.push("", `<b>${t(lang, "statsModelsHeader")}</b>`);
    for (const model of snapshot.models) {
      lines.push(
        t(lang, "statsModelLine", {
          bar: bar(model.cost, maxModel, 6),
          model: `<code>${escapeHtml(truncate(model.label, 38))}</code>`,
          cost: formatCost(model.cost)
        })
      );
    }
  }
  if (snapshot.agents.length > 1) {
    const maxAgent = Math.max(...snapshot.agents.map((agent) => agent.cost), 0);
    lines.push("", `<b>${t(lang, "statsAgentsHeader")}</b>`);
    for (const agent of snapshot.agents) {
      lines.push(
        t(lang, "statsAgentLine", {
          bar: bar(agent.cost, maxAgent, 6),
          agent: `<code>${escapeHtml(truncate(agent.label, 24))}</code>`,
          cost: formatCost(agent.cost)
        })
      );
    }
  }
  if (snapshot.top.length > 0) {
    const medals = ["\u{1F947}", "\u{1F948}", "\u{1F949}"];
    lines.push("", `<b>${t(lang, "statsTopHeader")}</b>`);
    snapshot.top.forEach((item, index) => {
      lines.push(
        `${medals[index] ?? "\u2022"} ${t(lang, "statsTopLine", {
          project: escapeHtml(item.project),
          title: escapeHtml(truncate(item.title, 60)),
          cost: formatCost(item.cost)
        })}`
      );
    });
  }
  return lines.join("\n");
}
function formatDigest(snapshot, previous, lang, header2) {
  return formatStats(snapshot, lang, header2, { previous });
}
async function lastUserText(ctx, sessionID) {
  const read2 = ctx.client.session?.context;
  if (!read2) return void 0;
  try {
    const page = await read2({ sessionID });
    const messages = unwrapArray(page);
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      const type = message.type ?? message.role;
      if (type !== "user") continue;
      const parts = message.content ?? message.parts ?? [];
      const text2 = parts.filter((part) => part?.type === "text" && typeof part.text === "string").map((part) => part.text.trim()).filter((part) => part !== "").join("\n").trim();
      if (text2) return text2;
    }
    return void 0;
  } catch (error) {
    ctx.logError(`session.context failed: ${String(error)}`);
    return void 0;
  }
}
async function searchSessions(ctx, query, limit = 8) {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return (await listAllSessions(ctx)).filter((session) => typeof session.id === "string" && !session.parentID).filter((session) => (session.title ?? "").toLowerCase().includes(needle)).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0)).slice(0, limit);
}
async function sessionDiff(ctx, sessionID) {
  const diff = ctx.client.session?.diff;
  if (!diff) return [];
  try {
    const page = await diff({ sessionID });
    const files = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    return files.filter((item) => typeof item?.file === "string");
  } catch (error) {
    ctx.logError(`session.diff failed: ${String(error)}`);
    return [];
  }
}
function localMidnight(now = Date.now()) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}
function truncateTitle(text2) {
  return truncate(text2.replace(/\s+/g, " ").trim(), 60);
}
async function sessionMessages(ctx, sessionID) {
  const read2 = ctx.client.session?.context;
  if (!read2) return [];
  try {
    return unwrapArray(await read2({ sessionID }));
  } catch (error) {
    ctx.logError(`session.context failed: ${String(error)}`);
    return [];
  }
}
function messageText(message) {
  if (typeof message.text === "string" && message.text.trim() !== "") {
    return message.text.trim();
  }
  const parts = message.content ?? message.parts ?? [];
  return parts.filter((part) => part?.type === "text" && typeof part.text === "string").map((part) => part.text.trim()).filter((text2) => text2 !== "").join("\n");
}
async function lastUserMessage(ctx, sessionID) {
  const messages = await sessionMessages(ctx, sessionID);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if ((message.type ?? message.role) !== "user") continue;
    const text2 = messageText(message);
    if (text2 !== "" && typeof message.id === "string") return { id: message.id, text: text2 };
  }
  return void 0;
}
async function searchTranscripts(ctx, query, sessions, limit = 8, maxSessions = 12) {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  const recent = sessions.filter((session) => typeof session.id === "string" && !session.parentID).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0)).slice(0, maxSessions);
  const matches = await Promise.allSettled(
    recent.map(async (session) => {
      const messages = await sessionMessages(ctx, session.id);
      for (let i = messages.length - 1; i >= 0; i--) {
        const text2 = messageText(messages[i]);
        const at = text2.toLowerCase().indexOf(needle);
        if (at < 0) continue;
        const start2 = Math.max(0, at - 60);
        const end = Math.min(text2.length, at + needle.length + 90);
        const snippet = `${start2 > 0 ? "\u2026" : ""}${text2.slice(start2, end).replace(/\s+/g, " ").trim()}${end < text2.length ? "\u2026" : ""}`;
        return { session, snippet };
      }
      return void 0;
    })
  );
  return matches.filter(
    (result) => result.status === "fulfilled" && result.value !== void 0
  ).map((result) => result.value).slice(0, limit);
}
async function updateSession(ctx, sessionID, patch) {
  const update = ctx.client.session?.update ?? ctx.client.session?.patch;
  if (!update) throw new Error("session.update is not available on this host");
  await update({ sessionID, ...patch });
}
async function deleteSession(ctx, sessionID) {
  const remove = ctx.client.session?.remove ?? ctx.client.session?.delete;
  if (!remove) throw new Error("session.delete is not available on this host");
  await remove({ sessionID });
}
async function compactSession(ctx, sessionID) {
  const compact3 = ctx.client.session?.compact;
  if (!compact3) throw new Error("session.compact is not available on this host");
  await compact3({ sessionID });
}
async function forkSession(ctx, sessionID) {
  const fork = ctx.client.session?.fork;
  if (!fork) throw new Error("session.fork is not available on this host");
  const result = await fork({ sessionID });
  return result?.data ?? result;
}
async function undoLastTurn(ctx, sessionID) {
  const revert = ctx.client.session?.revert;
  const stage = revert?.stage ?? ctx.client.session?.stageRevert;
  const commit = revert?.commit ?? ctx.client.session?.commitRevert;
  if (!stage || !commit) throw new Error("session revert is not available on this host");
  const last = await lastUserMessage(ctx, sessionID);
  if (!last) throw new Error("no user message to undo");
  await stage({ sessionID, messageID: last.id, files: false });
  await commit({ sessionID });
  return last.id;
}

// src2/artifacts.ts
var MAX_FILE_BYTES = 20 * 1024 * 1024;
var MAX_SENT = 10;
var IMAGE_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp"
};
var LINKED_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|pdf|md|markdown|txt|csv|json|zip|patch|log|diff)$/i;
var MARKDOWN_LINK = /!?\[[^\]]*\]\(\s*<?([^)>\s]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
function cleanName(value) {
  const base = value.split(/[\\/]/).pop()?.trim();
  return base || value.trim() || "file";
}
function artifactName(part, raw) {
  if (part.name) return cleanName(part.name);
  if (part.filename) return cleanName(part.filename);
  if (part.path) return cleanName(part.path);
  if (raw.startsWith("data:")) {
    const mime = raw.slice(5).split(/[;,]/, 1)[0] ?? "";
    const ext = mime.startsWith("image/") ? mime.slice(6) : "bin";
    return `file.${ext === "jpeg" ? "jpg" : ext}`;
  }
  const clean2 = raw.split(/[?#]/)[0] ?? "file";
  return cleanName(clean2);
}
function readArtifact(raw) {
  if (raw.startsWith("data:")) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(raw);
    if (!match) return void 0;
    try {
      return {
        data: match[2] ? Buffer.from(match[3], "base64") : Buffer.from(decodeURIComponent(match[3]), "utf8"),
        mime: match[1]
      };
    } catch {
      return void 0;
    }
  }
  if (raw.startsWith("file:")) {
    try {
      return { data: readFileSync(fileURLToPath(raw)) };
    } catch {
      return void 0;
    }
  }
  if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith("/")) {
    try {
      return { data: readFileSync(raw) };
    } catch {
      return void 0;
    }
  }
  return void 0;
}
function countArtifacts(parts) {
  return extractFileParts(parts).length;
}
function linkedArtifactPaths(text2, limit = MAX_SENT) {
  const out = [];
  for (const match of text2.matchAll(MARKDOWN_LINK)) {
    const raw = (match[1] ?? "").replace(/^<|>$/g, "").trim();
    if (raw === "" || raw.startsWith("#")) continue;
    let target = raw;
    try {
      target = decodeURI(raw);
    } catch {
    }
    if (/^https?:\/\//i.test(target)) {
      const clean2 = target.split(/[?#]/)[0]?.toLowerCase() ?? "";
      if (!IMAGE_MIME[path4.extname(clean2)]) continue;
    } else {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      if (!LINKED_EXT.test(target)) continue;
    }
    if (!out.includes(target)) out.push(target);
    if (out.length >= limit) break;
  }
  return out;
}
function countLinkedArtifacts(text2, limit = MAX_SENT) {
  return linkedArtifactPaths(text2, limit).length;
}
function sessionDir(ctx, sessionID) {
  const tracked = ctx.sessionDirs.get(sessionID);
  return tracked !== void 0 && tracked !== "" ? tracked : ctx.root;
}
async function sendLinkedArtifacts(ctx, sessionID, text2, options = {}) {
  const limit = Math.max(0, Math.min(options.limit ?? MAX_SENT, MAX_SENT));
  if (limit === 0) return 0;
  let sent = 0;
  for (const raw of linkedArtifactPaths(text2, limit)) {
    const clean2 = raw.split(/[?#]/)[0] ?? raw;
    const name = clean2.split(/[\\/]/).pop() || "file";
    const ext = path4.extname(name).toLowerCase();
    const imageMime = IMAGE_MIME[ext];
    const caption = t(ctx.config.language, "artifactsCaption", { name });
    try {
      let messageId;
      if (/^https?:\/\//i.test(raw)) {
        messageId = await ctx.telegram.sendPhoto(raw, caption);
      } else {
        const file = path4.isAbsolute(raw) ? raw : path4.resolve(sessionDir(ctx, sessionID), raw);
        const stat = statSync(file);
        if (!stat.isFile() || stat.size === 0 || stat.size > MAX_FILE_BYTES) continue;
        const data = readFileSync(file);
        if (data.length === 0) continue;
        const mime = imageMime ?? "application/octet-stream";
        messageId = imageMime ? await ctx.telegram.sendPhotoUpload(data, name, mime, caption) : await ctx.telegram.sendDocumentUpload(data, name, mime, caption);
      }
      if (messageId === void 0) continue;
      rememberReplyTarget(ctx, messageId, sessionID);
      sent++;
    } catch (error) {
      ctx.logError(`linked artifact send failed (${name}): ${String(error)}`);
    }
  }
  return sent;
}
async function sendArtifacts(ctx, sessionID, parts) {
  const content = parts ?? (await lastAssistantContent(ctx, sessionID)).artifacts;
  if (content.length === 0) return 0;
  let sent = 0;
  for (const part of content) {
    if (sent >= MAX_SENT) break;
    if (part.type !== "file" && part.type !== "image") continue;
    const raw = part.uri ?? part.url;
    if (typeof raw !== "string" || raw === "") continue;
    const name = artifactName(part, raw);
    const mime = part.mime ?? (part.type === "image" ? "image/png" : "application/octet-stream");
    const caption = t(ctx.config.language, "artifactsCaption", { name });
    try {
      let messageId;
      if (/^https?:\/\//i.test(raw)) {
        messageId = mime.startsWith("image/") ? await ctx.telegram.sendPhoto(raw, caption) : await ctx.telegram.sendDocument(raw, caption);
        rememberReplyTarget(ctx, messageId, sessionID);
        sent++;
        continue;
      }
      const file = readArtifact(raw);
      if (!file || file.data.length === 0 || file.data.length > MAX_FILE_BYTES) continue;
      const type = file.mime ?? mime;
      if (type.startsWith("image/")) {
        messageId = await ctx.telegram.sendPhotoUpload(file.data, name, type, caption);
      } else {
        messageId = await ctx.telegram.sendDocumentUpload(file.data, name, type, caption);
      }
      rememberReplyTarget(ctx, messageId, sessionID);
      sent++;
    } catch (error) {
      ctx.logError(`artifact send failed (${name}): ${String(error)}`);
    }
  }
  return sent;
}

// src2/budget.ts
import fs4 from "node:fs";
import path5 from "node:path";
var FILE2 = "budget-alerts.json";
var LEVELS = [50, 80];
var FORECAST = 101;
function read(lockDir) {
  try {
    const raw = JSON.parse(fs4.readFileSync(path5.join(lockDir, FILE2), "utf8"));
    const levels = raw?.levels && typeof raw.levels === "object" && Array.isArray(raw.levels.sent) ? {
      day: typeof raw.levels.day === "string" ? raw.levels.day : "",
      sent: raw.levels.sent.filter((n) => typeof n === "number")
    } : void 0;
    return {
      sessions: raw?.sessions && typeof raw.sessions === "object" ? raw.sessions : {},
      day: typeof raw?.day === "string" ? raw.day : void 0,
      ...levels ? { levels } : {}
    };
  } catch {
    return { sessions: {} };
  }
}
function write(lockDir, state) {
  try {
    writeFileAtomic(path5.join(lockDir, FILE2), JSON.stringify(state));
  } catch {
  }
}
function today() {
  const now = /* @__PURE__ */ new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}
async function checkSessionBudget(ctx, sessionID, cost, title) {
  const limit = ctx.config.budget.sessionUsd;
  if (limit <= 0 || !Number.isFinite(cost) || cost < limit) return;
  const firstAlert = withFileLock(ctx.lockDir, "budget", () => {
    const state = read(ctx.lockDir);
    if (state.sessions[sessionID] !== void 0) return false;
    state.sessions[sessionID] = Date.now();
    for (const [id, at] of Object.entries(state.sessions)) {
      if (Date.now() - at > 30 * 864e5) delete state.sessions[id];
    }
    write(ctx.lockDir, state);
    return true;
  });
  if (!firstAlert) return;
  await ctx.telegram.sendMessage(
    t(ctx.config.language, "budgetSessionAlert", {
      cost: formatCost(cost),
      limit: formatCost(limit),
      session: `<b>${escapeHtml(title)}</b>`
    })
  );
}
async function checkDailyBudget(ctx, total) {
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
      limit: formatCost(limit)
    })
  );
}
async function checkDailyThresholds(ctx, spent, projected) {
  const limit = ctx.config.budget.dailyUsd;
  if (limit <= 0 || !Number.isFinite(spent) || spent < 0) return;
  const day = today();
  const planned = withFileLock(ctx.lockDir, "budget", () => {
    const state = read(ctx.lockDir);
    const sent = state.levels?.day === day ? [...state.levels.sent] : [];
    const percent = Math.floor(spent / limit * 100);
    let level;
    for (const candidate of LEVELS) {
      if (percent >= candidate && percent < 100 && !sent.includes(candidate)) level = candidate;
    }
    const forecast = level === void 0 && projected !== void 0 && Number.isFinite(projected) && projected >= limit && spent < limit && !sent.includes(FORECAST);
    if (level === void 0 && !forecast) return void 0;
    sent.push(level ?? FORECAST);
    state.levels = { day, sent };
    write(ctx.lockDir, state);
    return level ?? FORECAST;
  });
  if (planned === void 0) return;
  if (planned !== FORECAST) {
    await ctx.telegram.sendMessage(
      t(ctx.config.language, "budgetThresholdAlert", {
        percent: String(planned),
        cost: formatCost(spent),
        limit: formatCost(limit)
      })
    );
    return;
  }
  await ctx.telegram.sendMessage(
    t(ctx.config.language, "budgetForecastAlert", {
      cost: formatCost(projected ?? 0),
      limit: formatCost(limit)
    })
  );
}

// src2/buttons.ts
function notificationButtons(lang, sessionID, options = {}) {
  const extra = [];
  if (options.artifacts === true) {
    extra.push({ text: t(lang, "filesButton"), callback_data: `files:${sessionID}` });
  }
  if (options.speak === true) {
    extra.push({ text: t(lang, "speakButton"), callback_data: `speak:${sessionID}` });
  }
  const rows = [
    [
      { text: t(lang, "viewAnswerButton"), callback_data: `last:${sessionID}` },
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` }
    ],
    [
      { text: t(lang, "doItButton"), callback_data: `doit:${sessionID}` },
      { text: t(lang, "continueButton"), callback_data: `cont:${sessionID}` }
    ],
    [
      { text: t(lang, "retryButton"), callback_data: `retry:${sessionID}` },
      { text: t(lang, "diffButton"), callback_data: `diff:${sessionID}:0` }
    ],
    [
      { text: t(lang, "quickTests"), callback_data: `act:t:${sessionID}` },
      { text: t(lang, "quickCommit"), callback_data: `act:c:${sessionID}` },
      { text: t(lang, "quickReview"), callback_data: `act:r:${sessionID}` }
    ],
    ...extra.length > 0 ? [extra] : []
  ];
  return rows;
}
function replyButton(lang, sessionID, withTemplate = true) {
  return [
    [
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
      ...withTemplate ? [{ text: t(lang, "templateSaveButton"), callback_data: "tpl:s" }] : []
    ]
  ];
}
function questionButtons(lang, choices, withSkip, options = {}) {
  const rows = options.multi === true ? choices.map((choice, index) => [
    {
      text: `${options.selected?.has(choice.value) ? "\u2705 " : "\u2B1C "}${choice.label.slice(0, 56)}`,
      callback_data: `qm:${index}`
    }
  ]) : choices.map((choice, index) => [
    { text: choice.label.slice(0, 60), callback_data: `q:${index}` }
  ]);
  if (options.multi === true) rows.push([{ text: t(lang, "questionDone"), callback_data: "qdone" }]);
  if (withSkip) rows.push([{ text: t(lang, "questionSkip"), callback_data: "qskip" }]);
  return rows;
}

// src2/answerlog.ts
import fs5 from "node:fs";
import path6 from "node:path";
var FILE3 = "telegram-answers.ndjson";
var MAX_AGE_MS2 = 864e5;
var COMPACT_BYTES2 = 64 * 1024;
var KEEP_ENTRIES2 = 300;
function markFile(ctx) {
  return path6.join(ctx.lockDir, FILE3);
}
function validMark(value) {
  const mark = value;
  return mark !== null && typeof mark === "object" && typeof mark.f === "string" && mark.f !== "" && typeof mark.t === "number";
}
function readMarks(ctx) {
  try {
    return fs5.readFileSync(markFile(ctx), "utf8").split("\n").map((line) => {
      if (line.trim() === "") return void 0;
      try {
        return JSON.parse(line);
      } catch {
        return void 0;
      }
    }).filter(validMark);
  } catch {
    return [];
  }
}
function compact2(ctx, now) {
  const kept = readMarks(ctx).filter((mark) => now - mark.t <= MAX_AGE_MS2).slice(-KEEP_ENTRIES2);
  const body = kept.map((mark) => JSON.stringify(mark)).join("\n");
  try {
    fs5.writeFileSync(markFile(ctx), kept.length > 0 ? `${body}
` : "");
  } catch {
  }
}
function rememberTelegramAnswer(ctx, formID) {
  if (formID === "") return;
  const now = Date.now();
  try {
    fs5.mkdirSync(ctx.lockDir, { recursive: true });
    try {
      if (fs5.statSync(markFile(ctx)).size > COMPACT_BYTES2) compact2(ctx, now);
    } catch {
    }
    fs5.appendFileSync(markFile(ctx), `${JSON.stringify({ f: formID, t: now })}
`);
  } catch (error) {
    ctx.logError(`telegram answer save failed: ${String(error)}`);
  }
}
function answeredViaTelegram(ctx, formID) {
  const now = Date.now();
  const marks = readMarks(ctx);
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = marks[i];
    if (mark.f !== formID) continue;
    return now - mark.t <= MAX_AGE_MS2;
  }
  return false;
}

// src2/markdown.ts
var DEFAULTS = {
  codeWidth: 42,
  codeLines: 38,
  maxBlockChars: 1200,
  language: "en"
};
var ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
var TOKEN = "\0";
function markdownToBlocks(source, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const text2 = source.replace(/\r\n?/g, "\n").replace(ANSI, "").replace(/\u0000/g, "").replace(/\t/g, "  ");
  const lines = text2.split("\n");
  const blocks = [];
  let paragraph = [];
  let i = 0;
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const joined = paragraph.join("\n").trim();
    paragraph = [];
    if (joined) blocks.push(...renderParagraph(joined, opts));
  };
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*(`{3,}|~{3,})\s*([A-Za-z0-9_+#.-]*)\s*$/.exec(line);
    if (fence) {
      flushParagraph();
      const marker = fence[1][0];
      const closing = new RegExp(`^\\s*${marker === "`" ? "`" : "~"}{3,}\\s*$`);
      const code = [];
      i += 1;
      while (i < lines.length && !closing.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(...renderCode(code.join("\n"), fence[2] ?? "", opts));
      continue;
    }
    if (/^\s*$/.test(line)) {
      flushParagraph();
      i += 1;
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      flushParagraph();
      const body = inline(heading[2] ?? "", opts);
      blocks.push(heading[1].length <= 2 ? `<b>${body}</b>` : `<b><i>${body}</i></b>`);
      i += 1;
      continue;
    }
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      flushParagraph();
      blocks.push("<i>\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500</i>");
      i += 1;
      continue;
    }
    if (/^\s*>/.test(line)) {
      flushParagraph();
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      const rendered = quote.map((part) => inline(part, opts)).join("\n").trim();
      if (rendered) blocks.push(`<blockquote>${rendered}</blockquote>`);
      continue;
    }
    if (isTableStart(lines, i)) {
      flushParagraph();
      i = parseTable(lines, i, opts, blocks);
      continue;
    }
    if (/^(\s*)([-*+]|\d+[.)])\s+/.test(line)) {
      flushParagraph();
      i = parseList(lines, i, opts, blocks);
      continue;
    }
    paragraph.push(line);
    i += 1;
  }
  flushParagraph();
  return blocks.filter((block) => block.trim() !== "");
}
function paginateBlocks(blocks, maxChars) {
  const limit = Math.max(400, maxChars);
  const pages = [];
  let current = "";
  const push = () => {
    if (current.trim() !== "") pages.push(current);
    current = "";
  };
  for (const block of blocks) {
    const parts = block.length > limit ? splitHtmlBlock(block, limit) : [block];
    for (const part of parts) {
      const candidate = current === "" ? part : `${current}

${part}`;
      if (candidate.length > limit && current !== "") {
        push();
        current = part;
      } else {
        current = candidate;
      }
    }
  }
  push();
  return pages.length > 0 ? pages : [""];
}
function inline(text2, opts) {
  const saved = [];
  const keep = (html) => {
    saved.push(html);
    return `${TOKEN}${saved.length - 1}${TOKEN}`;
  };
  let work = escapeHtml(text2);
  work = work.replace(
    /(`+)([\s\S]*?)\1/g,
    (_match, _ticks, body) => keep(`<code>${body.trim()}</code>`)
  );
  work = work.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g,
    (_match, alt, url) => keep(`<a href="${safeUrl(url)}">\u{1F5BC} ${escapeHtml(alt.trim()) || "image"}</a>`)
  );
  work = work.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|tg:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
    (_match, label, url) => keep(
      `<a href="${safeUrl(url)}">${escapeHtml(
        label.replace(new RegExp(`${TOKEN}\\d+${TOKEN}`, "g"), "")
      )}</a>`
    )
  );
  work = work.replace(/~~([^~]+)~~/g, "<s>$1</s>");
  work = work.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  work = work.replace(/__([^_]+)__/g, "<b>$1</b>");
  work = work.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<i>$2</i>");
  work = work.replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<i>$2</i>");
  work = work.replace(/\|\|([^|]+)\|\|/g, '<span class="tg-spoiler">$1</span>');
  return work.replace(new RegExp(`${TOKEN}(\\d+)${TOKEN}`, "g"), (_match, index) => {
    return saved[Number(index)] ?? "";
  });
}
function safeUrl(url) {
  const trimmed = url.replace(/"/g, "%22").replace(/</g, "%3C").replace(/>/g, "%3E");
  return /^(https?:|tg:|mailto:)/i.test(trimmed) ? trimmed : "#";
}
function renderParagraph(text2, opts) {
  const chunks = [];
  let rest = text2;
  while (rest.length > opts.maxBlockChars) {
    let cut = rest.lastIndexOf("\n\n", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = rest.lastIndexOf(". ", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = rest.lastIndexOf("\n", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = rest.lastIndexOf(" ", opts.maxBlockChars);
    if (cut < opts.maxBlockChars * 0.3) cut = opts.maxBlockChars;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks.filter((chunk2) => chunk2 !== "").map((chunk2) => chunk2.split("\n").map((line) => inline(line, opts)).join("\n"));
}
function parseList(lines, start2, opts, blocks) {
  const items = [];
  let baseIndent = -1;
  let i = start2;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) {
      const next = lines[i + 1];
      if (next !== void 0 && (/^(\s*)([-*+]|\d+[.)])\s+/.test(next) || /^\s{2,}\S/.test(next))) {
        i += 1;
        continue;
      }
      break;
    }
    const match = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (!match) {
      const last = items.at(-1);
      if (last && /^\s{2,}\S/.test(line)) {
        last.continuation.push(line.trim());
        i += 1;
        continue;
      }
      break;
    }
    const indent = (match[1] ?? "").length;
    if (baseIndent < 0) baseIndent = indent;
    let marker = match[2];
    let body = match[3];
    const checkbox = /^\[([ xX])\]\s+(.*)$/.exec(body);
    if (checkbox) {
      marker = checkbox[1].toLowerCase() === "x" ? "\u2611" : "\u2610";
      body = checkbox[2];
    } else if (/^[-*+]$/.test(marker)) {
      marker = "\u2022";
    }
    items.push({
      level: Math.max(0, Math.floor((indent - baseIndent) / 2)),
      marker,
      text: body,
      continuation: []
    });
    i += 1;
  }
  let chunk2 = [];
  const flush = () => {
    if (chunk2.length > 0) blocks.push(chunk2.join("\n"));
    chunk2 = [];
  };
  for (const item of items) {
    const pad = "  ".repeat(item.level);
    const rendered = [`${pad}${item.marker} ${inline(item.text, opts)}`];
    for (const extra of item.continuation) {
      rendered.push(`${pad}  ${inline(extra, opts)}`);
    }
    const candidate = chunk2.length > 0 ? `${chunk2.join("\n")}
${rendered.join("\n")}` : rendered.join("\n");
    if (candidate.length > opts.maxBlockChars || chunk2.length >= 12) flush();
    chunk2.push(rendered.join("\n"));
  }
  flush();
  return i;
}
function splitRow(line) {
  let body = line.trim();
  if (body.startsWith("|")) body = body.slice(1);
  if (body.endsWith("|")) body = body.slice(0, -1);
  const cells = [];
  let current = "";
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];
    if (char === "\\" && body[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (char === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}
function isSeparatorRow(line) {
  return /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-") && line.includes("|");
}
function isTableStart(lines, index) {
  const head = lines[index] ?? "";
  const next = lines[index + 1] ?? "";
  return head.includes("|") && isSeparatorRow(next) && splitRow(head).length > 1;
}
function parseTable(lines, start2, opts, blocks) {
  const header2 = splitRow(lines[start2]);
  let i = start2 + 2;
  const rows = [];
  while (i < lines.length && lines[i].includes("|") && !/^\s*$/.test(lines[i])) {
    rows.push(splitRow(lines[i]));
    i += 1;
  }
  const plain = (cell) => cell.replace(/`+/g, "").replace(/\*\*|__|~~|\|\|/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
  const widths = header2.map(
    (cell, column) => Math.max(plain(cell).length, ...rows.map((row) => plain(row[column] ?? "").length))
  );
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + 3 * (widths.length - 1);
  const fits = totalWidth <= 38 && rows.length <= 20 && rows.every((row) => row.length === header2.length);
  if (fits) {
    const pad = (value, width) => value + " ".repeat(Math.max(0, width - value.length));
    const render = (row) => row.map((cell, index) => pad(plain(cell), widths[index])).join(" | ").trimEnd();
    blocks.push(
      `<pre>${escapeHtml([render(header2), ...rows.map(render)].join("\n"))}</pre>`
    );
    return i;
  }
  const label = header2.map((cell) => inline(cell, opts)).join(" \xB7 ");
  let chunk2 = [];
  const flush = () => {
    if (chunk2.length > 0) {
      blocks.push([`<b>${label}</b>`, ...chunk2].join("\n"));
    }
    chunk2 = [];
  };
  for (const row of rows) {
    const cells = row.map((cell) => inline(cell, opts));
    const line = `\u2022 ${cells.join(" \xB7 ")}`;
    if (chunk2.join("\n").length + line.length > opts.maxBlockChars || chunk2.length >= 12) flush();
    chunk2.push(line);
  }
  flush();
  return i;
}
function wrapCodeLine(line, width) {
  if (line.length <= width) return [line];
  const indent = /^\s*/.exec(line)?.[0] ?? "";
  const continuation = `${indent.slice(0, 8)}  `;
  const out = [];
  let rest = line;
  let first = true;
  while (rest.length > width) {
    let cut = rest.lastIndexOf(" ", width);
    if (cut < width / 2) cut = width;
    out.push(first ? rest.slice(0, cut) : `${continuation}${rest.slice(0, cut)}`);
    rest = rest.slice(cut).replace(/^\s+/, "");
    first = false;
  }
  out.push(first ? rest : `${continuation}${rest}`);
  return out;
}
function renderCode(code, lang, opts) {
  const clean2 = code.replace(/\s+$/, "");
  if (clean2.trim() === "") return [];
  const lines = [];
  for (const raw of clean2.split("\n")) {
    lines.push(...wrapCodeLine(raw, opts.codeWidth));
  }
  const maxChunks = 3;
  const chunks = [];
  for (let start2 = 0; start2 < lines.length; start2 += opts.codeLines) {
    chunks.push(lines.slice(start2, start2 + opts.codeLines));
  }
  const shown = chunks.slice(0, maxChunks);
  const hidden = chunks.slice(maxChunks).reduce((sum, chunk2) => sum + chunk2.length, 0);
  const language = lang.toLowerCase().replace(/[^a-z0-9+#._-]/g, "");
  const open = language ? `<pre><code class="language-${language}">` : "<pre><code>";
  const blocks = shown.map((chunk2) => `${open}${escapeHtml(chunk2.join("\n"))}</code></pre>`);
  if (hidden > 0) {
    blocks.push(`<i>${t(opts.language, "answerCodeCut", { count: String(hidden) })}</i>`);
  }
  return blocks;
}
function markdownPreview(source, maxChars, language) {
  const cleaned = source.replace(/\r\n?/g, "\n").replace(ANSI, "");
  const lines = [];
  for (const raw of cleaned.split("\n")) {
    let line = raw.trim();
    if (line === "" || /^(`{3,}|~{3,})/.test(line)) continue;
    if (/^([-*_])(?:\s*\1){2,}$/.test(line)) continue;
    if (/^\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-")) continue;
    if (line.startsWith("|") && line.endsWith("|") && line.length > 2) {
      line = line.slice(1, -1).split("|").map((cell) => cell.trim()).filter((cell) => cell !== "").join(" \xB7 ");
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      line = `**${heading[1].replace(/\s*#*$/, "")}**`;
    } else {
      line = line.replace(/^>\s?/, "");
    }
    lines.push(line);
    if (lines.length >= 6) break;
  }
  if (lines.length === 0) return "";
  let text2 = lines.join("\n");
  if (text2.length > maxChars) {
    text2 = `${text2.slice(0, maxChars).replace(/\s+\S*$/, "")}\u2026`;
  }
  const opts = { ...DEFAULTS, language };
  return text2.split("\n").map((line) => inline(line, opts)).join("\n");
}
function htmlToPlain(html) {
  return html.replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#\d+);/g, (_match, entity) => {
    if (entity === "amp") return "&";
    if (entity === "lt") return "<";
    if (entity === "gt") return ">";
    if (entity === "quot") return '"';
    return String.fromCodePoint(Number(entity.slice(1)));
  });
}
function tagName(tag) {
  return /^<\s*\/?\s*([A-Za-z0-9-]+)/.exec(tag)?.[1] ?? "";
}
function splitHtmlBlock(block, limit) {
  const out = [];
  let rest = block;
  while (rest.length > limit) {
    let open = [];
    let lastBreak = -1;
    let breakOpen = [];
    let i = 0;
    while (i < rest.length && i < limit) {
      if (rest[i] === "<") {
        const end = rest.indexOf(">", i);
        if (end === -1) break;
        const tag = rest.slice(i, end + 1);
        if (tag.startsWith("</")) {
          open = open.slice(0, -1);
        } else if (!tag.endsWith("/>") && tagName(tag) !== "br") {
          open = [...open, tag];
        }
        i = end + 1;
        continue;
      }
      if (rest[i] === "\n" || rest[i] === " ") {
        lastBreak = i;
        breakOpen = [...open];
      }
      i += 1;
    }
    if (lastBreak < 0) {
      let cut = limit;
      const openBracket = rest.lastIndexOf("<", cut);
      if (openBracket > rest.lastIndexOf(">", cut)) cut = openBracket;
      out.push(rest.slice(0, cut));
      rest = rest.slice(cut);
      continue;
    }
    const head = rest.slice(0, lastBreak);
    const close = breakOpen.slice().reverse().map((tag) => `</${tagName(tag)}>`).join("");
    out.push(head + close);
    const reopen = breakOpen.join("");
    rest = `${reopen}${rest.slice(lastBreak).replace(/^\n/, "")}`;
  }
  out.push(rest);
  return out;
}

// src2/tts.ts
import fs7 from "node:fs";
import os2 from "node:os";
import path8 from "node:path";

// src2/transcribe.ts
import { spawn } from "node:child_process";
import fs6 from "node:fs";
import os from "node:os";
import path7 from "node:path";
var override;
var queue = Promise.resolve();
var MAX_TOTAL_BYTES = 20 * 1024 * 1024;
function killTree(child) {
  if (child.pid === void 0) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore"
      });
    } catch {
    }
    return;
  }
  try {
    child.kill("SIGKILL");
  } catch {
  }
}
function quoteShellArg(value) {
  if (process.platform === "win32") {
    if (!/[\s"&|<>^()]/.test(value)) return value;
    return `"${value.replace(/"/g, '""')}"`;
  }
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
function replaceCommandPath(template, placeholder, value) {
  let out = "";
  let from = 0;
  while (from <= template.length) {
    const at = template.indexOf(placeholder, from);
    if (at < 0) {
      out += template.slice(from);
      break;
    }
    out += template.slice(from, at);
    const before = template[at - 1];
    const after = template[at + placeholder.length];
    const inDouble = before === '"' && after === '"';
    const inSingle = process.platform !== "win32" && before === "'" && after === "'";
    if (inSingle) out += value.replace(/'/g, `'\\''`);
    else if (inDouble) {
      out += process.platform === "win32" ? value : value.replace(/(["\\$`])/g, "\\$1");
    } else out += quoteShellArg(value);
    from = at + placeholder.length;
  }
  return out;
}
function runProcess(command, args, options) {
  return new Promise((resolve) => {
    let done = false;
    let timer2;
    const finish = (code) => {
      if (done) return;
      done = true;
      if (timer2 !== void 0) clearTimeout(timer2);
      resolve({ code, stdout, stderr });
    };
    let stdout = "";
    let stderr = "";
    let child;
    try {
      const shellArgs = options.shell === true && process.platform === "win32" && args.length > 0 ? [[command, ...args].map(quoteShellArg).join(" ")] : args;
      child = spawn(
        options.shell === true && process.platform === "win32" && args.length > 0 ? shellArgs[0] : command,
        options.shell === true && process.platform === "win32" && args.length > 0 ? [] : shellArgs,
        {
          env: options.env,
          shell: options.shell === true,
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"]
        }
      );
    } catch (error) {
      resolve({ code: -1, stdout: "", stderr: String(error) });
      return;
    }
    timer2 = setTimeout(() => {
      killTree(child);
      finish(-1);
    }, options.timeoutMs);
    timer2.unref?.();
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk2) => {
      stdout += chunk2;
      if (stdout.length > 2e6) stdout = stdout.slice(-2e6);
    });
    child.stderr?.on("data", (chunk2) => {
      stderr += chunk2;
      if (stderr.length > 2e6) stderr = stderr.slice(-2e6);
    });
    child.on("error", (error) => {
      stderr += String(error);
      finish(-1);
    });
    child.on("close", (code) => finish(code ?? -1));
  });
}
function existingFile(candidate) {
  if (!candidate) return void 0;
  try {
    return fs6.statSync(candidate).isFile() ? candidate : void 0;
  } catch {
    return void 0;
  }
}
function findUvx(explicit) {
  const direct = existingFile(explicit);
  if (direct) return direct;
  const envUv = process.env.UVX || process.env.UV;
  if (envUv) {
    const candidate = /uv(?:x)?\.exe$/i.test(envUv) ? envUv.replace(/uv\.exe$/i, "uvx.exe") : path7.join(path7.dirname(envUv), process.platform === "win32" ? "uvx.exe" : "uvx");
    const found = existingFile(candidate);
    if (found) return found;
  }
  const names = process.platform === "win32" ? ["uvx.exe", "uvx.cmd", "uvx.bat", "uvx"] : ["uvx"];
  for (const dir of (process.env.PATH ?? "").split(path7.delimiter)) {
    if (dir.trim() === "") continue;
    for (const name of names) {
      const found = existingFile(path7.join(dir, name));
      if (found) return found;
    }
  }
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA ?? "";
  const candidates = [
    path7.join(home, ".local", "bin", "uvx.exe"),
    path7.join(home, ".local", "bin", "uvx"),
    path7.join(home, ".cargo", "bin", "uvx.exe"),
    path7.join(local, "Programs", "uv", "uvx.exe"),
    path7.join(local, "uv", "uvx.exe"),
    path7.join(local, "Microsoft", "WinGet", "Links", "uvx.exe")
  ];
  for (const candidate of candidates) {
    const found = existingFile(candidate);
    if (found) return found;
  }
  return void 0;
}
function extensionFor(file) {
  const byMime = {
    "audio/ogg": ".ogg",
    "audio/opus": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/webm": ".webm",
    "audio/flac": ".flac"
  };
  return byMime[file.mime.toLowerCase()] ?? (path7.extname(file.name) || ".ogg");
}
function tempDir() {
  try {
    return fs6.mkdtempSync(path7.join(os.tmpdir(), "opencode-tg-voice-"));
  } catch {
    const dir = path7.join(os.tmpdir(), `opencode-tg-voice-${Date.now()}`);
    fs6.mkdirSync(dir, { recursive: true });
    return dir;
  }
}
async function transcribeEndpoint(ctx, file) {
  const cfg = ctx.config.transcription;
  if (!cfg.endpoint) return void 0;
  if (typeof fetch !== "function" || typeof FormData !== "function" || typeof Blob !== "function") {
    return void 0;
  }
  try {
    const body = new FormData();
    body.append("file", new Blob([file.data], { type: file.mime }), file.name);
    body.append("model", cfg.endpointModel);
    if (cfg.language && cfg.language !== "auto") body.append("language", cfg.language);
    const response = await fetch(cfg.endpoint, {
      method: "POST",
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : void 0,
      body
    });
    if (!response.ok) return void 0;
    const payload = await response.json().catch(() => void 0);
    const text2 = typeof payload?.text === "string" ? payload.text.trim() : "";
    return text2 === "" ? void 0 : text2;
  } catch (error) {
    ctx.logError(`transcription endpoint failed: ${String(error)}`);
    return void 0;
  }
}
async function transcribeCommand(ctx, file) {
  const cfg = ctx.config.transcription;
  if (!cfg.command) return void 0;
  const dir = tempDir();
  try {
    const audio = path7.join(dir, `voice${extensionFor(file)}`);
    fs6.writeFileSync(audio, file.data);
    const command = replaceCommandPath(cfg.command, "{file}", audio);
    const result = await runProcess(command, [], {
      env: process.env,
      shell: true,
      timeoutMs: cfg.timeoutMs
    });
    if (result.code !== 0) {
      ctx.logError(`transcription command failed: ${result.stderr.slice(-400)}`);
      return void 0;
    }
    const output = result.stdout.trim();
    if (output === "") return void 0;
    if (output.startsWith("{")) {
      try {
        const parsed = JSON.parse(output);
        if (typeof parsed.text === "string" && parsed.text.trim() !== "") {
          return parsed.text.trim();
        }
      } catch {
      }
    }
    return output;
  } finally {
    try {
      fs6.rmSync(dir, { recursive: true, force: true });
    } catch {
    }
  }
}
async function transcribeLocal(ctx, file) {
  const cfg = ctx.config.transcription;
  const uvx = findUvx(cfg.uvxPath);
  if (!uvx) return void 0;
  const dir = tempDir();
  try {
    const audio = path7.join(dir, `voice${extensionFor(file)}`);
    fs6.writeFileSync(audio, file.data);
    const outDir = path7.join(dir, "out");
    fs6.mkdirSync(outDir, { recursive: true });
    const args = [
      "--from",
      "whisper-ctranslate2",
      "whisper-ctranslate2",
      audio,
      "--model",
      cfg.model,
      "--device",
      cfg.device,
      "--compute_type",
      cfg.computeType,
      "--output_format",
      "txt",
      "--output_dir",
      outDir,
      "--verbose",
      "False"
    ];
    if (cfg.language && cfg.language !== "auto") args.push("--language", cfg.language);
    const env = { ...process.env };
    if (cfg.cacheDir) env.UV_CACHE_DIR = cfg.cacheDir;
    if (cfg.hfHome) env.HF_HOME = cfg.hfHome;
    const result = await runProcess(uvx, args, {
      env,
      // A `.cmd`/`.bat` shim is only executable through the shell.
      shell: /\.(cmd|bat)$/i.test(uvx),
      timeoutMs: cfg.timeoutMs
    });
    if (result.code !== 0) {
      ctx.logError(`local transcription failed: ${result.stderr.slice(-400)}`);
      return void 0;
    }
    const textFile = path7.join(outDir, "voice.txt");
    const text2 = fs6.readFileSync(textFile, "utf8").trim();
    return text2 === "" ? void 0 : text2;
  } catch (error) {
    ctx.logError(`local transcription failed: ${String(error)}`);
    return void 0;
  } finally {
    try {
      fs6.rmSync(dir, { recursive: true, force: true });
    } catch {
    }
  }
}
async function runBackends(ctx, file) {
  if (file.data.length === 0 || file.data.length > MAX_TOTAL_BYTES) return void 0;
  return await transcribeEndpoint(ctx, file) ?? await transcribeCommand(ctx, file) ?? await transcribeLocal(ctx, file);
}
function canTranscribe(ctx) {
  if (override) return true;
  const cfg = ctx.config.transcription;
  if (!cfg.enabled) return false;
  if (cfg.endpoint || cfg.command) return true;
  return findUvx(cfg.uvxPath) !== void 0;
}
function transcribeAudio(ctx, file) {
  if (override) return override(ctx, file);
  const cfg = ctx.config.transcription;
  if (!cfg.enabled) return Promise.resolve(void 0);
  const current = queue.then(() => runBackends(ctx, file));
  queue = current.then(
    () => void 0,
    () => void 0
  );
  return current.catch((error) => {
    ctx.logError(`transcription failed: ${String(error)}`);
    return void 0;
  });
}

// src2/tts.ts
var override2;
var queue2 = Promise.resolve();
var queueVersion = 0;
var MAX_AUDIO_BYTES = 45 * 1024 * 1024;
function voiceFor(language) {
  switch (language) {
    case "ru":
      return "ru-RU-DmitryNeural";
    case "it":
      return "it-IT-DiegoNeural";
    case "zh":
      return "zh-CN-YunxiNeural";
    default:
      return "en-US-AndrewNeural";
  }
}
function ttsVoiceChoices(language) {
  switch (language) {
    case "ru":
      return [
        { id: "ru-RU-DmitryNeural", label: "\u0414\u043C\u0438\u0442\u0440\u0438\u0439" },
        { id: "ru-RU-SvetlanaNeural", label: "\u0421\u0432\u0435\u0442\u043B\u0430\u043D\u0430" }
      ];
    case "it":
      return [
        { id: "it-IT-DiegoNeural", label: "Diego" },
        { id: "it-IT-ElsaNeural", label: "Elsa" }
      ];
    case "zh":
      return [
        { id: "zh-CN-YunxiNeural", label: "\u4E91\u5E0C" },
        { id: "zh-CN-XiaoxiaoNeural", label: "\u6653\u6653" }
      ];
    default:
      return [
        { id: "en-US-AndrewNeural", label: "Andrew" },
        { id: "en-US-AvaNeural", label: "Ava" }
      ];
  }
}
function ttsVoice(ctx) {
  return ctx.config.tts.voice || voiceFor(ctx.config.language);
}
function canSpeak(ctx) {
  if (override2) return true;
  const cfg = ctx.config.tts;
  if (!cfg.enabled) return false;
  if (cfg.command) return true;
  return findUvx(cfg.uvxPath) !== void 0;
}
function tempDir2() {
  try {
    return fs7.mkdtempSync(path8.join(os2.tmpdir(), "opencode-tg-tts-"));
  } catch {
    const dir = path8.join(os2.tmpdir(), `opencode-tg-tts-${Date.now()}`);
    fs7.mkdirSync(dir, { recursive: true });
    return dir;
  }
}
function decodeEntities(value) {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|nbsp|amp|lt|gt|quot|apos);/gi,
    (match, entity) => {
      const key = entity.toLowerCase();
      if (key === "nbsp") return " ";
      if (key === "amp") return "&";
      if (key === "lt") return "<";
      if (key === "gt") return ">";
      if (key === "quot") return '"';
      if (key === "apos") return "'";
      if (key.startsWith("#x")) {
        const code = Number.parseInt(key.slice(2), 16);
        return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : match;
      }
      if (key.startsWith("#")) {
        const code = Number.parseInt(key.slice(1), 10);
        return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : match;
      }
      return match;
    }
  );
}
function speechText(text2, maxChars) {
  let plain = text2.replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/~~~[\s\S]*?(?:~~~|$)/g, " ").replace(/`([^`\n]*)`/g, "$1").replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(
    /<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|a|span|blockquote|tg-spoiler|br)\b[^>]*>/gi,
    " "
  ).replace(/^#{1,6}\s+/gm, "").replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/gm, " ").replace(/^\s*[-*+]\s+/gm, "").replace(/^\s*\d+[.)]\s+/gm, "").replace(/\|/g, ", ").replace(/(?:https?:\/\/|www\.)\S+/gi, " ").replace(/[*~]{1,3}/g, "");
  plain = decodeEntities(plain).replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, " ").replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/([,;:])(?:\s*[,;:])+/g, "$1").trim();
  if (plain.length <= maxChars) return plain;
  let cut = plain.slice(0, maxChars);
  const boundary = Math.max(
    cut.lastIndexOf(". "),
    cut.lastIndexOf("! "),
    cut.lastIndexOf("? "),
    cut.lastIndexOf("; "),
    cut.lastIndexOf(": "),
    cut.lastIndexOf(" ")
  );
  if (boundary > maxChars * 0.55) cut = cut.slice(0, boundary);
  return `${cut.trim().replace(/[.,;:!?-]+$/, "")}\u2026`;
}
function readAudio(file, name) {
  try {
    const stat = fs7.statSync(file);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_AUDIO_BYTES) return void 0;
    return { data: fs7.readFileSync(file), mime: "audio/mpeg", name };
  } catch {
    return void 0;
  }
}
async function speakCommand(ctx, text2) {
  const cfg = ctx.config.tts;
  if (!cfg.command) return void 0;
  const dir = tempDir2();
  try {
    const input = path8.join(dir, "answer.txt");
    const output = path8.join(dir, "answer.mp3");
    fs7.writeFileSync(input, text2, "utf8");
    let command = cfg.command;
    for (const placeholder of ["{text}", "{input}"]) {
      command = replaceCommandPath(command, placeholder, input);
    }
    for (const placeholder of ["{out}", "{output}"]) {
      command = replaceCommandPath(command, placeholder, output);
    }
    const result = await runProcess(command, [], {
      env: process.env,
      shell: true,
      timeoutMs: cfg.timeoutMs
    });
    if (result.code !== 0) {
      ctx.logError(`tts command failed: ${result.stderr.slice(-400)}`);
      return void 0;
    }
    return readAudio(output, "answer.mp3");
  } finally {
    try {
      fs7.rmSync(dir, { recursive: true, force: true });
    } catch {
    }
  }
}
var EDGE_RETRY_DELAY_MS = 700;
var EDGE_COOLDOWN_MS = 12e4;
var edgeCooldownUntil = 0;
var SAPI_PS1 = `param(
  [Parameter(Mandatory=$true)][string]$InputFile,
  [Parameter(Mandatory=$true)][string]$OutputFile,
  [string]$Culture = "en"
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech
$text = [IO.File]::ReadAllText($InputFile, [Text.Encoding]::UTF8)
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice = $s.GetInstalledVoices() | Where-Object {
  $_.Enabled -and $_.VoiceInfo.Culture.Name.StartsWith($Culture, [System.StringComparison]::OrdinalIgnoreCase)
} | Select-Object -First 1
if ($voice) { $s.SelectVoice($voice.VoiceInfo.Name) }
$s.Rate = 0
$s.Volume = 100
$s.SetOutputToWaveFile($OutputFile)
try { $s.Speak($text) } finally { $s.Dispose() }
`;
var LAME_PY = `import sys, wave, lameenc
src, dst = sys.argv[1], sys.argv[2]
with wave.open(src, "rb") as w:
    channels = w.getnchannels()
    rate = w.getframerate()
    width = w.getsampwidth()
    frames = w.readframes(w.getnframes())
if width != 2:
    raise SystemExit("expected 16-bit wav")
enc = lameenc.Encoder()
enc.set_bit_rate(96)
enc.set_in_sample_rate(rate)
enc.set_channels(channels)
enc.set_quality(2)
with open(dst, "wb") as f:
    f.write(enc.encode(frames))
    f.write(enc.flush())
`;
function powershellExe() {
  if (process.platform !== "win32") return void 0;
  const root = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const candidates = [
    path8.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    path8.join(root, "Sysnative", "WindowsPowerShell", "v1.0", "powershell.exe")
  ];
  return candidates.find((file) => fs7.existsSync(file));
}
var PIPER_BASE_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/";
var PIPER_MODELS = {
  "ru-RU-DmitryNeural": { dir: "ru/ru_RU/dmitri/medium", file: "ru_RU-dmitri-medium" },
  "ru-RU-SvetlanaNeural": { dir: "ru/ru_RU/irina/medium", file: "ru_RU-irina-medium" },
  "en-US-AndrewNeural": { dir: "en/en_US/ryan/medium", file: "en_US-ryan-medium" },
  "en-US-AvaNeural": { dir: "en/en_US/amy/medium", file: "en_US-amy-medium" },
  "it-IT-DiegoNeural": { dir: "it/it_IT/riccardo/x_low", file: "it_IT-riccardo-x_low" },
  "it-IT-ElsaNeural": { dir: "it/it_IT/serena/medium", file: "it_IT-serena-medium" },
  "zh-CN-YunxiNeural": { dir: "zh/zh_CN/chaowen/medium", file: "zh_CN-chaowen-medium" },
  "zh-CN-XiaoxiaoNeural": { dir: "zh/zh_CN/huayan/medium", file: "zh_CN-huayan-medium" }
};
function piperModelFor(ctx) {
  return PIPER_MODELS[ttsVoice(ctx)] ?? PIPER_MODELS[voiceFor(ctx.config.language)] ?? PIPER_MODELS["ru-RU-DmitryNeural"];
}
function validModelFile(file, minBytes) {
  try {
    const stat = fs7.statSync(file);
    return stat.isFile() && stat.size >= minBytes;
  } catch {
    return false;
  }
}
async function fetchModelFile(ctx, url, file, minBytes) {
  if (validModelFile(file, minBytes)) return true;
  const controller = new AbortController();
  const timer2 = setTimeout(() => controller.abort(), 3e5);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length < minBytes) throw new Error(`too small (${data.length} bytes)`);
    const tmp = `${file}.part`;
    fs7.writeFileSync(tmp, data);
    fs7.rmSync(file, { force: true });
    fs7.renameSync(tmp, file);
    return true;
  } catch (error) {
    ctx.logError(`piper model download failed (${url}): ${String(error)}`);
    return false;
  } finally {
    clearTimeout(timer2);
  }
}
async function ensurePiperModel(ctx, model) {
  const dir = path8.join(ctx.lockDir, "piper");
  fs7.mkdirSync(dir, { recursive: true });
  const modelPath = path8.join(dir, `${model.file}.onnx`);
  const configPath = path8.join(dir, `${model.file}.onnx.json`);
  const base = `${PIPER_BASE_URL}${model.dir}/${model.file}`;
  const jsonOk = await fetchModelFile(ctx, `${base}.onnx.json`, configPath, 100);
  if (!jsonOk) return void 0;
  const modelOk = await fetchModelFile(ctx, `${base}.onnx`, modelPath, 2e7);
  if (!modelOk) return void 0;
  return { modelPath, configPath };
}
async function encodeWavToMp3(ctx, uvx, wav, output, dir) {
  const cfg = ctx.config.tts;
  const encoder = path8.join(dir, "lame.py");
  fs7.writeFileSync(encoder, LAME_PY, "utf8");
  const env = { ...process.env };
  if (cfg.cacheDir) env.UV_CACHE_DIR = cfg.cacheDir;
  const converted = await runProcess(
    uvx,
    ["--with", "lameenc", "python", encoder, wav, output],
    {
      env,
      shell: /\.(cmd|bat)$/i.test(uvx),
      timeoutMs: cfg.timeoutMs
    }
  );
  if (converted.code !== 0) {
    ctx.logError(`wav to mp3 failed: ${converted.stderr.slice(-400)}`);
    return false;
  }
  return true;
}
async function speakPiper(ctx, text2) {
  const cfg = ctx.config.tts;
  const uvx = findUvx(cfg.uvxPath);
  if (!uvx) return void 0;
  const model = piperModelFor(ctx);
  const files = await ensurePiperModel(ctx, model);
  if (!files) return void 0;
  const dir = tempDir2();
  try {
    const input = path8.join(dir, "answer.txt");
    const wav = path8.join(dir, "piper.wav");
    const output = path8.join(dir, "answer.mp3");
    fs7.writeFileSync(input, text2, "utf8");
    const env = { ...process.env };
    if (cfg.cacheDir) env.UV_CACHE_DIR = cfg.cacheDir;
    const result = await runProcess(
      uvx,
      [
        "--from",
        "piper-tts",
        "piper",
        "-m",
        files.modelPath,
        "-c",
        files.configPath,
        "-i",
        input,
        "-f",
        wav,
        "--sentence-silence",
        "0.35"
      ],
      {
        env,
        shell: /\.(cmd|bat)$/i.test(uvx),
        timeoutMs: cfg.timeoutMs
      }
    );
    if (result.code !== 0 || !fs7.existsSync(wav)) {
      ctx.logError(`piper failed: ${(result.stderr.trim() || `exit code ${result.code}`).slice(-400)}`);
      return void 0;
    }
    if (!await encodeWavToMp3(ctx, uvx, wav, output, dir)) return void 0;
    return readAudio(output, "answer.mp3");
  } catch (error) {
    ctx.logError(`piper failed: ${String(error)}`);
    return void 0;
  } finally {
    try {
      fs7.rmSync(dir, { recursive: true, force: true });
    } catch {
    }
  }
}
function sleep2(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
async function speakEdge(ctx, text2) {
  const cfg = ctx.config.tts;
  const uvx = findUvx(cfg.uvxPath);
  if (!uvx) return void 0;
  const hasFallback = powershellExe() !== void 0;
  if (hasFallback && Date.now() < edgeCooldownUntil) return void 0;
  const dir = tempDir2();
  let lastError = "";
  const attempts = hasFallback ? 1 : 2;
  try {
    const input = path8.join(dir, "answer.txt");
    const output = path8.join(dir, "answer.mp3");
    fs7.writeFileSync(input, text2, "utf8");
    const args = [
      "--from",
      "edge-tts",
      "edge-tts",
      "--file",
      input,
      "--voice",
      ttsVoice(ctx),
      "--write-media",
      output
    ];
    const env = { ...process.env };
    if (cfg.cacheDir) env.UV_CACHE_DIR = cfg.cacheDir;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        fs7.rmSync(output, { force: true });
      } catch {
      }
      const result = await runProcess(uvx, args, {
        env,
        // A `.cmd`/`.bat` shim is only executable through the shell.
        shell: /\.(cmd|bat)$/i.test(uvx),
        timeoutMs: cfg.timeoutMs
      });
      if (result.code === 0) {
        const audio = readAudio(output, "answer.mp3");
        if (audio) {
          edgeCooldownUntil = 0;
          return audio;
        }
        lastError = "edge-tts produced no audio";
      } else {
        lastError = (result.stderr.trim() || `exit code ${result.code}`).slice(-400);
      }
      ctx.logError(`edge-tts attempt ${attempt}/${attempts} failed: ${lastError}`);
      if (attempt < attempts) await sleep2(EDGE_RETRY_DELAY_MS * attempt);
    }
    ctx.logError(`edge-tts failed: ${lastError}`);
    if (hasFallback) edgeCooldownUntil = Date.now() + EDGE_COOLDOWN_MS;
    return void 0;
  } catch (error) {
    ctx.logError(`edge-tts failed: ${String(error)}`);
    if (hasFallback) edgeCooldownUntil = Date.now() + EDGE_COOLDOWN_MS;
    return void 0;
  } finally {
    try {
      fs7.rmSync(dir, { recursive: true, force: true });
    } catch {
    }
  }
}
async function speakWindows(ctx, text2) {
  const cfg = ctx.config.tts;
  const powershell = powershellExe();
  const uvx = findUvx(cfg.uvxPath);
  if (!powershell || !uvx) return void 0;
  const dir = tempDir2();
  try {
    const input = path8.join(dir, "answer.txt");
    const wav = path8.join(dir, "sapi.wav");
    const output = path8.join(dir, "answer.mp3");
    const script = path8.join(dir, "sapi.ps1");
    fs7.writeFileSync(input, text2, "utf8");
    fs7.writeFileSync(script, SAPI_PS1, "utf8");
    const spoken = await runProcess(
      powershell,
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        script,
        "-InputFile",
        input,
        "-OutputFile",
        wav,
        "-Culture",
        ctx.config.language
      ],
      { env: process.env, timeoutMs: cfg.timeoutMs }
    );
    if (spoken.code !== 0 || !fs7.existsSync(wav)) {
      ctx.logError(`windows speech failed: ${spoken.stderr.slice(-400)}`);
      return void 0;
    }
    if (!await encodeWavToMp3(ctx, uvx, wav, output, dir)) return void 0;
    return readAudio(output, "answer.mp3");
  } catch (error) {
    ctx.logError(`windows speech failed: ${String(error)}`);
    return void 0;
  } finally {
    try {
      fs7.rmSync(dir, { recursive: true, force: true });
    } catch {
    }
  }
}
async function runBackends2(ctx, text2) {
  return await speakCommand(ctx, text2) ?? await speakPiper(ctx, text2) ?? await speakEdge(ctx, text2) ?? await speakWindows(ctx, text2);
}
function speakText(ctx, text2) {
  if (override2) return override2(ctx, text2);
  const cfg = ctx.config.tts;
  if (!cfg.enabled) return Promise.resolve(void 0);
  const plain = speechText(text2, cfg.maxChars);
  if (plain === "") return Promise.resolve(void 0);
  const version = ++queueVersion;
  const current = queue2.then(
    () => version === queueVersion ? runBackends2(ctx, plain) : void 0
  );
  queue2 = current.then(
    () => void 0,
    () => void 0
  );
  return current.catch((error) => {
    ctx.logError(`tts failed: ${String(error)}`);
    return void 0;
  });
}
async function sendSpokenText(ctx, text2, options = {}) {
  const audio = await speakText(ctx, text2);
  if (!audio) return false;
  const messageId = await ctx.telegram.sendAudioUpload(
    audio.data,
    audio.name,
    audio.mime,
    t(ctx.config.language, "ttsCaption"),
    { silent: options.silent }
  );
  return messageId !== void 0;
}
async function sendSpokenAnswer(ctx, sessionID, text2, options = {}) {
  const audio = await speakText(ctx, text2);
  if (!audio) return false;
  const messageId = await ctx.telegram.sendAudioUpload(
    audio.data,
    audio.name,
    audio.mime,
    t(ctx.config.language, "ttsCaption"),
    { silent: options.silent }
  );
  if (messageId === void 0) return false;
  rememberReplyTarget(ctx, messageId, sessionID);
  return true;
}

// src2/settings.ts
import fs8 from "node:fs";
import path9 from "node:path";
var SETTINGS_FILE = "settings.json";
var EVENT_KEYS = ["permission", "question", "idle", "error", "usage"];
var LANGUAGES2 = ["en", "ru", "it", "zh"];
function filePath(lockDir) {
  return path9.join(lockDir, SETTINGS_FILE);
}
function finiteNumber(value, min, max) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return void 0;
  return Math.min(max, Math.max(min, n));
}
function bool(value) {
  return typeof value === "boolean" ? value : void 0;
}
function validTaskLike(value) {
  const task = value;
  if (!task || typeof task !== "object") return void 0;
  if (typeof task.alias !== "string" || typeof task.project !== "string" || typeof task.directory !== "string" || typeof task.text !== "string" || typeof task.at !== "number") {
    return void 0;
  }
  return {
    alias: task.alias,
    project: task.project,
    directory: task.directory,
    text: task.text,
    ...typeof task.agent === "string" ? { agent: task.agent } : {},
    ...task.model && typeof task.model.id === "string" && typeof task.model.providerID === "string" ? {
      model: {
        id: task.model.id,
        providerID: task.model.providerID,
        name: typeof task.model.name === "string" ? task.model.name : task.model.id,
        ...typeof task.model.variant === "string" && task.model.variant ? { variant: task.model.variant } : {}
      }
    } : {},
    at: task.at
  };
}
function validLastTask(value) {
  return validTaskLike(value);
}
function validTemplates(value) {
  if (!Array.isArray(value)) return void 0;
  const out = [];
  for (const raw of value) {
    const base = validTaskLike(raw);
    const item = raw;
    if (!base || !item || typeof item.id !== "string" || typeof item.name !== "string") continue;
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(item.id) || item.name.trim() === "") continue;
    out.push({ id: item.id, name: item.name.slice(0, 60), ...base });
    if (out.length >= 50) break;
  }
  return out;
}
function loadRuntimeSettings(lockDir) {
  let raw;
  try {
    raw = JSON.parse(fs8.readFileSync(filePath(lockDir), "utf8"));
  } catch {
    return {};
  }
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  const events = {};
  for (const key of EVENT_KEYS) {
    const value = bool(raw.events?.[key]);
    if (value !== void 0) events[key] = value;
  }
  if (Object.keys(events).length > 0) out.events = events;
  if (raw.budget && typeof raw.budget === "object") {
    const budget = {};
    const sessionUsd = finiteNumber(raw.budget.sessionUsd, 0, 1e6);
    const dailyUsd = finiteNumber(raw.budget.dailyUsd, 0, 1e6);
    if (sessionUsd !== void 0) budget.sessionUsd = sessionUsd;
    if (dailyUsd !== void 0) budget.dailyUsd = dailyUsd;
    if (Object.keys(budget).length > 0) out.budget = budget;
  }
  if (raw.digest && typeof raw.digest === "object") {
    const digest = {};
    if (bool(raw.digest.enabled) !== void 0) digest.enabled = bool(raw.digest.enabled);
    if (bool(raw.digest.weekly) !== void 0) digest.weekly = bool(raw.digest.weekly);
    if (typeof raw.digest.at === "string" && /^\d{2}:\d{2}$/.test(raw.digest.at)) {
      digest.at = raw.digest.at;
    }
    if (Object.keys(digest).length > 0) out.digest = digest;
  }
  if (raw.progress && typeof raw.progress === "object") {
    const progress = {};
    if (bool(raw.progress.enabled) !== void 0) progress.enabled = bool(raw.progress.enabled);
    const afterMs = finiteNumber(raw.progress.afterMs, 5e3, 36e5);
    const everyMs = finiteNumber(raw.progress.everyMs, 1e4, 36e5);
    if (afterMs !== void 0) progress.afterMs = afterMs;
    if (everyMs !== void 0) progress.everyMs = everyMs;
    if (Object.keys(progress).length > 0) out.progress = progress;
  }
  if (raw.tts && typeof raw.tts === "object") {
    const tts = {};
    if (bool(raw.tts.enabled) !== void 0) tts.enabled = bool(raw.tts.enabled);
    if (bool(raw.tts.auto) !== void 0) tts.auto = bool(raw.tts.auto);
    if (bool(raw.tts.digest) !== void 0) tts.digest = bool(raw.tts.digest);
    if (typeof raw.tts.voice === "string" && raw.tts.voice.trim() !== "") {
      tts.voice = raw.tts.voice.trim();
    }
    if (Object.keys(tts).length > 0) out.tts = tts;
  }
  if (raw.context && typeof raw.context === "object") {
    const context = {};
    const percent = finiteNumber(raw.context.autoCompactPercent, 0, 95);
    if (percent !== void 0) context.autoCompactPercent = Math.round(percent);
    if (Object.keys(context).length > 0) out.context = context;
  }
  if (raw.quiet && typeof raw.quiet === "object") {
    const start2 = raw.quiet.start;
    const end = raw.quiet.end;
    if (typeof start2 === "string" && typeof end === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(start2) && /^([01]\d|2[0-3]):[0-5]\d$/.test(end)) {
      out.quiet = { start: start2, end };
    }
  }
  if (typeof raw.language === "string" && LANGUAGES2.includes(raw.language)) {
    out.language = raw.language;
  }
  const cooldown = finiteNumber(raw.idleCooldownMs, 0, 864e5);
  if (cooldown !== void 0) out.idleCooldownMs = cooldown;
  if (raw.delivery === "steer" || raw.delivery === "queue") out.delivery = raw.delivery;
  const templates = validTemplates(raw.templates);
  if (templates && templates.length > 0) out.templates = templates;
  if (raw.mutes && typeof raw.mutes === "object") {
    const now = Date.now();
    const mutes = {};
    for (const [key, value] of Object.entries(raw.mutes)) {
      if (typeof value === "number" && value > now) mutes[key] = value;
    }
    if (Object.keys(mutes).length > 0) out.mutes = mutes;
  }
  const lastTask = validLastTask(raw.lastTask);
  if (lastTask) out.lastTask = lastTask;
  if (raw.history && typeof raw.history === "object") {
    const history = {};
    for (const [day, value] of Object.entries(raw.history)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const entry = value;
      const cost = finiteNumber(entry?.cost, 0, 1e9);
      if (cost === void 0) continue;
      const sessions = finiteNumber(entry?.sessions, 0, 1e6);
      history[day] = { cost, sessions: Math.round(sessions ?? 0) };
    }
    if (Object.keys(history).length > 0) out.history = history;
  }
  if (raw.live && typeof raw.live === "object") {
    const live = {};
    if (bool(raw.live.enabled) !== void 0) live.enabled = bool(raw.live.enabled);
    const messageId = finiteNumber(raw.live.messageId, 1, Number.MAX_SAFE_INTEGER);
    if (messageId !== void 0) live.messageId = Math.round(messageId);
    const last = raw.live.last;
    if (last && typeof last === "object" && typeof last.at === "number") {
      live.last = {
        ...typeof last.title === "string" && last.title !== "" ? { title: last.title } : {},
        at: last.at,
        ok: last.ok !== false
      };
    }
    if (Object.keys(live).length > 0) out.live = live;
  }
  return out;
}
function saveRuntimeSettings(lockDir, settings) {
  try {
    writeFileAtomic(filePath(lockDir), JSON.stringify(settings, null, 2));
  } catch {
  }
}
function updateRuntimeSettings(lockDir, patch) {
  return withFileLock(lockDir, "settings", () => {
    const current = loadRuntimeSettings(lockDir);
    const merged = {
      ...current,
      ...patch,
      events: { ...current.events, ...patch.events },
      budget: { ...current.budget, ...patch.budget },
      digest: { ...current.digest, ...patch.digest },
      progress: { ...current.progress, ...patch.progress },
      context: { ...current.context, ...patch.context },
      tts: { ...current.tts, ...patch.tts },
      mutes: { ...current.mutes, ...patch.mutes },
      history: { ...current.history, ...patch.history }
    };
    if (patch.lastTask !== void 0) merged.lastTask = patch.lastTask;
    saveRuntimeSettings(lockDir, merged);
    return merged;
  });
}
function applyRuntimeConfig(lockDir, config) {
  const saved = loadRuntimeSettings(lockDir);
  if (saved.events) config.events = { ...config.events, ...saved.events };
  if (saved.budget) config.budget = { ...config.budget, ...saved.budget };
  if (saved.digest) config.digest = { ...config.digest, ...saved.digest };
  if (saved.progress) config.progress = { ...config.progress, ...saved.progress };
  if (saved.context) config.context = { ...config.context, ...saved.context };
  if (saved.tts) config.tts = { ...config.tts, ...saved.tts };
  if (saved.language) config.language = saved.language;
  if (saved.idleCooldownMs !== void 0) config.idleCooldownMs = saved.idleCooldownMs;
  if (saved.delivery) config.delivery = saved.delivery;
}
function sessionMuteKey(sessionID) {
  return `s:${sessionID}`;
}
function projectMuteKey(directory) {
  return `d:${directory.replace(/\\/g, "/").toLowerCase()}`;
}
function mutedBy(lockDir, keys) {
  const mutes = loadRuntimeSettings(lockDir).mutes;
  if (!mutes) return void 0;
  const now = Date.now();
  let until;
  for (const key of keys) {
    const value = mutes[key];
    if (typeof value === "number" && value > now) {
      until = until === void 0 ? value : Math.max(until, value);
    }
  }
  return until;
}
function quietActive(lockDir, now = Date.now()) {
  const quiet = loadRuntimeSettings(lockDir).quiet;
  if (!quiet) return false;
  const parse = (value) => {
    const [h, m] = value.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const start2 = parse(quiet.start);
  const end = parse(quiet.end);
  if (start2 === end) return false;
  const date = new Date(now);
  const minutes = date.getHours() * 60 + date.getMinutes();
  return start2 < end ? minutes >= start2 && minutes < end : minutes >= start2 || minutes < end;
}
function addMute(lockDir, key, until) {
  updateRuntimeSettings(lockDir, { mutes: { [key]: until } });
}
function clearMute(lockDir, key) {
  withFileLock(lockDir, "settings", () => {
    const current = loadRuntimeSettings(lockDir);
    const mutes = { ...current.mutes };
    delete mutes[key];
    saveRuntimeSettings(lockDir, { ...current, mutes });
  });
}
function localDayKey(now = Date.now()) {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}
function recordDaily(lockDir, day, cost, sessions) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  if (!Number.isFinite(cost) || cost < 0) return;
  withFileLock(lockDir, "settings", () => {
    const current = loadRuntimeSettings(lockDir);
    const previous = current.history?.[day];
    const nextCost = Math.max(previous?.cost ?? 0, cost);
    const nextSessions = Math.max(previous?.sessions ?? 0, Math.round(sessions));
    if (previous && previous.cost === nextCost && previous.sessions === nextSessions) return;
    const cutoff = localDayKey(Date.now() - 400 * 864e5);
    const history = {};
    for (const [key, value] of Object.entries(current.history ?? {})) {
      if (key >= cutoff && key !== day) history[key] = value;
    }
    history[day] = { cost: nextCost, sessions: nextSessions };
    saveRuntimeSettings(lockDir, { ...current, history });
  });
}
function lifetimeTotals(lockDir) {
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
function formatMuteUntil(until, language) {
  const locale = { en: "en-GB", it: "it-IT", ru: "ru-RU", zh: "zh-CN" };
  try {
    return new Date(until).toLocaleString(locale[language] ?? "en-GB", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return new Date(until).toISOString().slice(0, 16).replace("T", " ");
  }
}

// src2/live.ts
var MIN_GAP_MS = 4e3;
var MAX_ROWS = 3;
var timer;
var lastEditAt = 0;
var activeRefresh;
function isMessageGone(error) {
  if (!(error instanceof TelegramError)) return false;
  if (error.code !== 400) return false;
  return /message to edit not found|message not found|message_id_invalid|message identifier/i.test(
    error.message
  );
}
function liveSettings(ctx) {
  return loadRuntimeSettings(ctx.lockDir).live;
}
function saveLive(ctx, patch) {
  const next = { ...liveSettings(ctx) ?? {}, ...patch };
  updateRuntimeSettings(ctx.lockDir, { live: next });
  return next;
}
function liveEnabled(ctx) {
  return liveSettings(ctx)?.enabled === true;
}
function clock(now) {
  const d = new Date(now);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
}
function elapsedOf(lang, session, now) {
  const busy = session.time?.busy ?? session.time?.updated ?? now;
  const idle = session.time?.idle ?? 0;
  return formatElapsed((idle > busy ? idle : now) - busy, lang);
}
async function liveBody(ctx) {
  const lang = ctx.config.language;
  const lines = [t(lang, "liveTitle")];
  let sessions = [];
  let top = [];
  let subagents = 0;
  try {
    sessions = await listAllSessions(ctx);
    const active = await activeSessionIDs(ctx);
    const view = runningSessionView(sessions, active);
    const all = sessions.filter((session) => view.running.has(session.id));
    top = all.filter((session) => !session.parentID).sort((a, b) => (a.time?.busy ?? 0) - (b.time?.busy ?? 0));
    subagents = all.filter((session) => session.parentID).length;
  } catch (error) {
    ctx.logError(`live status list failed: ${String(error)}`);
  }
  const now = Date.now();
  if (top.length > 0) {
    lines.push(
      t(lang, "liveRunning", {
        count: String(top.length),
        subs: subagents > 0 ? ` \xB7 \u{1F33F} ${subagents}` : ""
      })
    );
    for (const session of top.slice(0, MAX_ROWS)) {
      lines.push(
        `\u25B6 <b>${escapeHtml(truncate(session.title ?? session.id, 60))}</b> \xB7 ${elapsedOf(
          lang,
          session,
          now
        )}`
      );
    }
    if (top.length > MAX_ROWS) {
      lines.push(t(lang, "liveMore", { count: String(top.length - MAX_ROWS) }));
    }
  } else {
    lines.push(t(lang, "liveIdle"));
  }
  const permissions = ctx.pending.size;
  const questions = ctx.pendingForms.size;
  if (permissions > 0 || questions > 0) {
    lines.push(
      t(lang, "liveWaiting", {
        permissions: String(permissions),
        questions: String(questions)
      })
    );
  }
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  let cost = 0;
  let count = 0;
  for (const session of sessions) {
    if ((session.time?.updated ?? 0) < midnight.getTime()) continue;
    cost += Math.max(0, session.cost ?? 0);
    if (!session.parentID) count += 1;
  }
  lines.push(t(lang, "liveToday", { cost: formatCost(cost), sessions: String(count) }));
  const last = liveSettings(ctx)?.last;
  if (last) {
    lines.push(
      t(lang, last.ok ? "liveLastOk" : "liveLastFail", {
        title: escapeHtml(truncate(last.title ?? "\u2014", 50)),
        time: clock(last.at)
      })
    );
  }
  lines.push(t(lang, "liveUpdated", { time: clock(now) }));
  return lines.join("\n");
}
async function refreshLiveNow(ctx) {
  if (!ctx.interactive) return void 0;
  const lang = ctx.config.language;
  const settings = liveSettings(ctx);
  if (!settings?.enabled) return void 0;
  const text2 = await liveBody(ctx);
  if (!ctx.interactive) return void 0;
  const buttons = [
    [
      { text: t(lang, "menuButton"), callback_data: "m:menu" },
      { text: t(lang, "menuStats"), callback_data: "m:stats" }
    ]
  ];
  lastEditAt = Date.now();
  if (settings.messageId !== void 0) {
    try {
      await ctx.telegram.editMessageText(settings.messageId, text2, { buttons });
      return void 0;
    } catch (error) {
      if (!isMessageGone(error)) {
        ctx.logError(`live card edit failed: ${String(error)}`);
        return t(lang, "liveFailed", {
          error: escapeHtml(truncate(String(error), 160))
        });
      }
      ctx.log(`live card missing, recreating: ${String(error)}`);
    }
  }
  try {
    const messageId = await ctx.telegram.sendMessage(text2, { buttons });
    if (messageId === void 0) {
      return t(lang, "liveFailed", { error: "no message id" });
    }
    saveLive(ctx, { enabled: true, messageId });
    try {
      await ctx.telegram.pinChatMessage(messageId);
    } catch (error) {
      ctx.logError(`live card pin failed: ${String(error)}`);
      return t(lang, "liveFailed", {
        error: escapeHtml(truncate(String(error), 160))
      });
    }
    return void 0;
  } catch (error) {
    ctx.logError(`live card send failed: ${String(error)}`);
    return t(lang, "liveFailed", {
      error: escapeHtml(truncate(String(error), 160))
    });
  }
}
function refreshLive(ctx) {
  if (activeRefresh) return activeRefresh;
  const run2 = refreshLiveNow(ctx).finally(() => {
    if (activeRefresh === run2) activeRefresh = void 0;
  });
  activeRefresh = run2;
  return run2;
}
async function enableLive(ctx) {
  saveLive(ctx, { enabled: true });
  return refreshLive(ctx);
}
async function disableLive(ctx) {
  const settings = liveSettings(ctx);
  saveLive(ctx, { enabled: false });
  if (settings?.messageId !== void 0) {
    try {
      await ctx.telegram.unpinChatMessage(settings.messageId);
    } catch (error) {
      ctx.logError(`live card unpin failed: ${String(error)}`);
    }
    await ctx.telegram.deleteMessage(settings.messageId);
    saveLive(ctx, { messageId: void 0 });
  }
}
function noteLiveCompletion(ctx, sessionID, ok, title) {
  if (!ctx.interactive || !liveEnabled(ctx)) return;
  const name = title ?? ctx.sessionTitles.get(sessionID);
  saveLive(ctx, {
    last: { ...name ? { title: name } : {}, at: Date.now(), ok }
  });
  scheduleLiveUpdate(ctx);
}
function scheduleLiveUpdate(ctx) {
  if (!ctx.interactive || timer !== void 0) return;
  if (!liveEnabled(ctx)) return;
  const wait = Math.max(0, MIN_GAP_MS - (Date.now() - lastEditAt));
  timer = setTimeout(() => {
    timer = void 0;
    void refreshLive(ctx).catch(
      (error) => ctx.logError(`live status failed: ${String(error)}`)
    );
  }, wait);
  timer.unref?.();
}

// src2/events.ts
var SEEN_SYMBOL = Symbol.for("opencode-telegram-notify/seen-events");
var SEEN_MAX = 2e3;
var MAX_PARENT_NODES = 8;
function seenSet() {
  const store = globalThis;
  let set = store[SEEN_SYMBOL];
  if (!set) {
    set = /* @__PURE__ */ new Set();
    store[SEEN_SYMBOL] = set;
  }
  return set;
}
var seen = seenSet();
function toFormCreatedData(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const item = raw;
  if (typeof item.form?.id === "string") return raw;
  if (typeof item.id === "string" && typeof item.sessionID === "string") {
    return {
      form: {
        id: item.id,
        sessionID: item.sessionID,
        title: typeof item.title === "string" ? item.title : "",
        fields: Array.isArray(item.fields) ? item.fields : []
      }
    };
  }
  return void 0;
}
var ACTIVITY_TYPES = /* @__PURE__ */ new Set([
  "session.execution.started",
  "session.step.started",
  "session.tool.called",
  "session.tool.input.started",
  "session.tool.input.ended",
  "session.tool.progress",
  "session.tool.success",
  "session.tool.failed",
  "session.text.delta",
  "session.reasoning.delta",
  "session.inbox.enqueued"
]);
function dataSessionID(data) {
  if (!data || typeof data !== "object") return void 0;
  const sid = data.sessionID;
  return typeof sid === "string" ? sid : void 0;
}
function permissionButtons(lang) {
  return [
    [
      { text: t(lang, "answerOnce"), callback_data: "allow" },
      { text: t(lang, "answerReject"), callback_data: "reject" }
    ],
    [{ text: t(lang, "answerAlways"), callback_data: "always" }]
  ];
}
function createRouter(ctx, options = {}) {
  const state = { idleTimers: /* @__PURE__ */ new Map(), idleSentAt: /* @__PURE__ */ new Map() };
  const cfg = ctx.config;
  const canTap = () => cfg.interactions && ctx.interactive;
  const ignoreTitles = cfg.ignore.titles.map((needle) => needle.toLowerCase()).filter((needle) => needle !== "");
  const ignoreAgents = cfg.ignore.agents.map((needle) => needle.toLowerCase()).filter((needle) => needle !== "");
  const ignoreActive = ignoreTitles.length > 0 || ignoreAgents.length > 0;
  const fctx = {
    language: cfg.language,
    hideCommands: cfg.hideCommands,
    maxBody: cfg.maxMessageChars,
    project: ctx.project,
    sessionTitle: (sessionID) => ctx.sessionTitles.get(sessionID)
  };
  function owns(envelope) {
    const dir = envelope.location?.directory;
    if (dir) {
      const resolved = resolvePath(dir);
      const sid2 = dataSessionID(envelope.data) ?? formSessionID(envelope.data);
      if (sid2) {
        ctx.sessionDirs.set(sid2, resolved);
        trimMap(ctx.sessionDirs);
      }
      return resolved === ctx.root;
    }
    const sid = dataSessionID(envelope.data) ?? formSessionID(envelope.data);
    if (!sid) return false;
    const attributed = ctx.sessionDirs.get(sid);
    return attributed === ctx.root;
  }
  function ignoredReason(sessionID) {
    const title = ctx.sessionTitles.get(sessionID);
    if (title) {
      const haystack = title.toLowerCase();
      const hit = ignoreTitles.find((needle) => haystack.includes(needle));
      if (hit) return `title "${title}" matches "${hit}"`;
    }
    const agent = ctx.sessionAgents.get(sessionID);
    if (agent && ignoreAgents.includes(agent.toLowerCase())) return `agent "${agent}" is ignored`;
    return void 0;
  }
  function needsLookup(sessionID) {
    if (ctx.sessionLookups.has(sessionID) || !ctx.client.session?.get) return false;
    return ignoreTitles.length > 0 && !ctx.sessionTitles.has(sessionID) || ignoreAgents.length > 0 && !ctx.sessionAgents.has(sessionID);
  }
  async function ignoredSessionReason(sessionID) {
    let reason = ignoredReason(sessionID);
    if (reason === void 0 && needsLookup(sessionID)) {
      await sessionInfo(ctx, sessionID);
      reason = ignoredReason(sessionID);
    }
    return reason;
  }
  async function isSubagent(sessionID) {
    const parent = ctx.sessionParents.get(sessionID);
    if (parent !== void 0) return parent !== null;
    if (!ctx.client.session?.get || ctx.sessionLookups.has(sessionID)) return false;
    await sessionInfo(ctx, sessionID);
    return typeof ctx.sessionParents.get(sessionID) === "string";
  }
  async function muted(sessionID, allowQuiet = true) {
    if (!sessionID) return false;
    if (allowQuiet && quietActive(ctx.lockDir)) {
      ctx.log(`session ${sessionID} quiet hours`);
      return true;
    }
    const dir = ctx.sessionDirs.get(sessionID);
    const keys = [sessionMuteKey(sessionID)];
    if (dir) keys.push(projectMuteKey(dirKey(dir)));
    const until = mutedBy(ctx.lockDir, keys);
    if (until !== void 0) {
      ctx.log(`session ${sessionID} muted until ${new Date(until).toISOString()}`);
      return true;
    }
    if (!ignoreActive) return false;
    const visited = /* @__PURE__ */ new Set();
    let current = sessionID;
    for (let depth = 0; current && depth < MAX_PARENT_NODES; depth++) {
      if (visited.has(current)) break;
      visited.add(current);
      const reason = await ignoredSessionReason(current);
      if (reason !== void 0) {
        const via = current === sessionID ? "" : ` via parent ${current}`;
        ctx.log(`ignoring session ${sessionID}${via}: ${reason}`);
        return true;
      }
      current = ctx.sessionParents.get(current);
    }
    return false;
  }
  function formSessionID(data) {
    if (!data || typeof data !== "object") return void 0;
    const form = data.form?.sessionID;
    return typeof form === "string" ? form : data.sessionID;
  }
  function markSeen(id) {
    if (seen.has(id)) return false;
    if (seen.size >= SEEN_MAX) {
      const oldest = seen.values().next().value;
      if (oldest !== void 0) seen.delete(oldest);
    }
    seen.add(id);
    return true;
  }
  function cancelIdle(sessionID) {
    const t2 = state.idleTimers.get(sessionID);
    if (t2 === void 0) return;
    clearTimeout(t2);
    state.idleTimers.delete(sessionID);
  }
  async function notifyPermission(data) {
    if (ctx.silenced || !cfg.events.permission) return;
    const req = data;
    if (!req || typeof req.id !== "string") return;
    if (ctx.permMsgs.has(req.id)) return;
    if (await muted(req.sessionID, false)) return;
    if (ctx.silenced) return;
    ctx.permMsgs.set(req.id, -1);
    const buttons = canTap() ? permissionButtons(cfg.language) : void 0;
    const body = formatPermission(req, fctx, buttons ? "buttons" : "plain");
    try {
      const messageId = await ctx.telegram.sendMessage(body, { buttons });
      ctx.permMsgs.set(req.id, messageId ?? -1);
      if (messageId !== void 0 && buttons) {
        ctx.pending.set(messageId, {
          sessionID: req.sessionID,
          requestID: req.id,
          action: req.action
        });
        trimMap(ctx.pending);
      }
      trimMap(ctx.permMsgs);
    } catch (error) {
      ctx.permMsgs.delete(req.id);
      ctx.logError(`permission notify failed: ${String(error)}`);
    }
  }
  async function closePermission(data) {
    const reply = data;
    if (!reply || typeof reply.requestID !== "string") return;
    const messageId = ctx.permMsgs.get(reply.requestID);
    if (messageId === void 0) return;
    ctx.permMsgs.delete(reply.requestID);
    if (messageId < 0) return;
    ctx.pending.delete(messageId);
    try {
      const text2 = reply.reply === "reject" ? t(cfg.language, "doneRejected") : t(cfg.language, "doneAllowed", {
        decision: decisionLabel(cfg.language, reply.reply ?? "once")
      });
      await ctx.telegram.editMessageText(messageId, escapeHtml(text2));
    } catch (error) {
      ctx.logError(`permission close edit failed: ${String(error)}`);
    }
  }
  function singleQuestionChoices(form) {
    const fields = form.fields ?? [];
    if (fields.length !== 1) return void 0;
    const field = fields[0];
    const options2 = field?.options ?? [];
    if (!field || field.type !== "string" && field.type !== "multiselect") return void 0;
    if (field.type === "multiselect") {
      if (options2.length < 2 || options2.length > 8) return void 0;
      if ((field.minItems ?? 0) > options2.length) return void 0;
    } else if (options2.length < 2 || options2.length > 5) {
      return void 0;
    }
    return {
      fieldKey: field.key,
      fieldType: field.type,
      choices: options2.map((o) => ({ value: o.value, label: o.label || o.value })),
      minItems: field.minItems,
      maxItems: field.maxItems
    };
  }
  function questionButtonsFor(choices, withSkip, multi = false) {
    return questionButtons(cfg.language, choices, withSkip, {
      multi,
      selected: /* @__PURE__ */ new Set()
    });
  }
  async function notifyQuestion(data) {
    if (ctx.silenced || !cfg.events.question) return;
    const created = data;
    const form = created?.form;
    if (!form || typeof form.id !== "string") return;
    if (ctx.formMsgs.has(form.id)) return;
    ctx.formMsgs.set(form.id, -1);
    const sessionOwned = isSessionOwnedID(form.sessionID);
    if (sessionOwned && await muted(form.sessionID, false)) {
      ctx.formMsgs.delete(form.id);
      return;
    }
    if (ctx.silenced) {
      ctx.formMsgs.delete(form.id);
      return;
    }
    const question = singleQuestionChoices(form);
    const hasSurface = hasQuestionReplySurface(ctx);
    const buttons = question && sessionOwned && canTap() && hasSurface ? questionButtonsFor(
      question.choices,
      hasQuestionSkipSurface(ctx),
      question.fieldType === "multiselect"
    ) : void 0;
    if (question && !sessionOwned) {
      ctx.log(
        `question form ${form.id} is not session-owned (${form.sessionID}), sending notify-only`
      );
    } else if (question && canTap() && !hasSurface) {
      ctx.log(`question surface not available for form ${form.id}, sending notify-only`);
    }
    const body = formatQuestion(created, fctx, buttons ? "buttons" : "plain");
    if (question && buttons && question.fieldType === "multiselect") {
      ctx.log(`multiselect form ${form.id}: options toggle until Done`);
    }
    try {
      const messageId = await ctx.telegram.sendMessage(body, buttons ? { buttons } : {});
      ctx.formMsgs.set(form.id, messageId ?? -1);
      if (question && buttons && messageId !== void 0) {
        ctx.pendingForms.set(messageId, {
          formID: form.id,
          sessionID: form.sessionID,
          fieldKey: question.fieldKey,
          fieldType: question.fieldType,
          options: question.choices,
          selected: question.fieldType === "multiselect" ? /* @__PURE__ */ new Set() : void 0,
          minItems: question.minItems,
          maxItems: question.maxItems,
          text: body,
          skip: hasQuestionSkipSurface(ctx)
        });
        trimMap(ctx.pendingForms);
      }
      trimMap(ctx.formMsgs);
    } catch (error) {
      ctx.formMsgs.delete(form.id);
      ctx.logError(`question notify failed: ${String(error)}`);
    }
  }
  async function closeQuestion(data, cancelled) {
    const id = cancelled ? data?.id : data?.id;
    if (typeof id !== "string") return;
    const messageId = ctx.formMsgs.get(id);
    if (messageId === void 0 || messageId < 0) {
      ctx.formMsgs.delete(id);
      return;
    }
    ctx.formMsgs.delete(id);
    ctx.pendingForms.delete(messageId);
    if (answeredViaTelegram(ctx, id)) return;
    try {
      const text2 = cancelled ? t(cfg.language, "doneCancelled") : t(cfg.language, "doneAnsweredElsewhere");
      await ctx.telegram.editMessageText(messageId, `<b>${escapeHtml(text2)}</b>`);
    } catch (error) {
      ctx.logError(`question close edit failed: ${String(error)}`);
    }
  }
  function scheduleIdle(sessionID) {
    if (ctx.silenced || !cfg.events.idle) return;
    if (typeof ctx.sessionParents.get(sessionID) === "string") return;
    cancelIdle(sessionID);
    let handle2;
    const current = () => handle2 !== void 0 && state.idleTimers.get(sessionID) === handle2;
    handle2 = setTimeout(async () => {
      try {
        if (!current()) return;
        if (ctx.silenced || !cfg.events.idle) return;
        if (await muted(sessionID)) return;
        if (!current()) return;
        const last = state.idleSentAt.get(sessionID) ?? 0;
        if (Date.now() - last < cfg.idleCooldownMs) return;
        const info = await sessionInfo(ctx, sessionID);
        if (!current()) return;
        if (await isSubagent(sessionID)) return;
        if (await muted(sessionID)) return;
        if (!current() || ctx.silenced) return;
        state.idleSentAt.set(sessionID, Date.now());
        trimMap(state.idleSentAt);
        const diffs = await sessionDiff(ctx, sessionID);
        if (!current()) return;
        const diffLine = formatDiffSummary(cfg.language, diffs);
        const content = await lastAssistantContent(ctx, sessionID);
        const answer = content.text;
        const preview = answer ? markdownPreview(answer, 320, cfg.language) : "";
        const body = [
          formatCompleted(sessionID, fctx, cfg.events.usage ? info : void 0),
          preview ? `<blockquote>${preview}</blockquote>` : ""
        ].concat(diffLine ? [diffLine] : []).filter((line) => line !== "").join("\n");
        void ctx.telegram.sendMessage(truncateHtml(body, cfg.maxMessageChars), {
          buttons: notificationButtons(cfg.language, sessionID, {
            artifacts: countArtifacts(content.artifacts) + countLinkedArtifacts(answer ?? "") > 0,
            speak: canSpeak(ctx)
          })
        }).then((messageId) => rememberReplyTarget(ctx, messageId, sessionID)).catch((error) => ctx.logError(`completed notify failed: ${String(error)}`));
        if (info?.cost !== void 0 && info.cost > 0) {
          const title = ctx.sessionTitles.get(sessionID) ?? sessionID;
          void checkSessionBudget(ctx, sessionID, info.cost, title).catch(
            (error) => ctx.logError(`session budget check failed: ${String(error)}`)
          );
        }
        void collectStats(ctx, localMidnight()).then((snapshot) => {
          recordDaily(ctx.lockDir, localDayKey(), snapshot.cost, snapshot.sessions);
          if (cfg.budget.dailyUsd <= 0) return;
          const elapsed = Math.max(1, Date.now() - localMidnight());
          const projected = snapshot.cost / elapsed * 864e5;
          return Promise.all([
            checkDailyBudget(ctx, snapshot.cost),
            checkDailyThresholds(ctx, snapshot.cost, projected)
          ]);
        }).catch((error) => ctx.logError(`daily budget check failed: ${String(error)}`));
        if (cfg.artifacts) {
          void (async () => {
            const sent = await sendArtifacts(ctx, sessionID, content.artifacts);
            if (answer && sent < MAX_SENT) {
              await sendLinkedArtifacts(ctx, sessionID, answer, {
                limit: MAX_SENT - sent
              });
            }
          })().catch((error) => ctx.logError(`artifacts failed: ${String(error)}`));
        }
        if (cfg.tts.enabled && cfg.tts.auto && answer && canSpeak(ctx)) {
          void sendSpokenAnswer(ctx, sessionID, answer).catch(
            (error) => ctx.logError(`auto speech failed: ${String(error)}`)
          );
        }
      } catch (error) {
        ctx.logError(`completed notify failed: ${String(error)}`);
      } finally {
        if (current()) state.idleTimers.delete(sessionID);
      }
    }, cfg.idleDebounceMs);
    handle2.unref?.();
    state.idleTimers.set(sessionID, handle2);
  }
  async function handle(envelope) {
    if (!owns(envelope)) return;
    if (!markSeen(envelope.id)) return;
    const type = envelope.type;
    const data = envelope.data;
    if (!ACTIVITY_TYPES.has(type) || type === "session.execution.started") {
      scheduleLiveUpdate(ctx);
    }
    if (ACTIVITY_TYPES.has(type)) {
      const sid = dataSessionID(data);
      if (sid) cancelIdle(sid);
      return;
    }
    try {
      switch (type) {
        case "session.created": {
          const d = data;
          if (d?.sessionID) {
            if (d.parentID) {
              ctx.sessionParents.set(d.sessionID, d.parentID);
              trimMap(ctx.sessionParents);
            }
            const title = d.title ?? d.slug;
            if (title) {
              ctx.sessionTitles.set(d.sessionID, title);
              trimMap(ctx.sessionTitles);
            }
            if (d.agent) {
              ctx.sessionAgents.set(d.sessionID, d.agent);
              trimMap(ctx.sessionAgents);
            }
          }
          return;
        }
        case "session.renamed": {
          const d = data;
          if (d?.sessionID && d.title) {
            ctx.sessionTitles.set(d.sessionID, d.title);
            trimMap(ctx.sessionTitles);
          }
          return;
        }
        case "session.agent.selected": {
          const d = data;
          if (typeof d?.sessionID !== "string") return;
          if (typeof d.agent === "string" && d.agent !== "") {
            ctx.sessionAgents.set(d.sessionID, d.agent);
            trimMap(ctx.sessionAgents);
          } else {
            ctx.sessionAgents.delete(d.sessionID);
            ctx.sessionLookups.delete(d.sessionID);
          }
          return;
        }
        case "session.deleted": {
          const d = data;
          const sid = typeof d?.sessionID === "string" ? d.sessionID : void 0;
          if (!sid) return;
          cancelIdle(sid);
          state.idleSentAt.delete(sid);
          ctx.sessionTitles.delete(sid);
          ctx.sessionAgents.delete(sid);
          ctx.sessionLookups.add(sid);
          trimSet(ctx.sessionLookups);
          ctx.sessionDirs.delete(sid);
          for (const [messageId, pending] of ctx.pending) {
            if (pending.sessionID === sid) ctx.pending.delete(messageId);
          }
          for (const [messageId, pending] of ctx.pendingForms) {
            if (pending.sessionID === sid) ctx.pendingForms.delete(messageId);
          }
          return;
        }
        case "permission.asked":
          return await notifyPermission(data);
        case "permission.replied":
          return await closePermission(data);
        case "form.created":
          return await notifyQuestion(data);
        case "form.replied":
          return await closeQuestion(data, false);
        case "form.cancelled":
          return await closeQuestion(data, true);
        case "session.execution.succeeded": {
          const d = data;
          if (!d?.sessionID) return;
          cancelIdle(d.sessionID);
          if (await muted(d.sessionID)) return;
          noteLiveCompletion(ctx, d.sessionID, true);
          scheduleIdle(d.sessionID);
          return;
        }
        case "session.execution.failed": {
          const d = data;
          if (!d?.sessionID) return;
          cancelIdle(d.sessionID);
          if (ctx.silenced || !cfg.events.error) return;
          if (await isSubagent(d.sessionID)) return;
          if (await muted(d.sessionID)) return;
          if (ctx.silenced) return;
          noteLiveCompletion(ctx, d.sessionID, false);
          try {
            const messageId = await ctx.telegram.sendMessage(formatFailed(d.error, fctx), {
              buttons: notificationButtons(cfg.language, d.sessionID)
            });
            rememberReplyTarget(ctx, messageId, d.sessionID);
          } catch (error) {
            ctx.logError(`failed notify: ${String(error)}`);
          }
          return;
        }
        case "session.execution.interrupted": {
          const d = data;
          if (!d?.sessionID) return;
          cancelIdle(d.sessionID);
          if (ctx.silenced || !cfg.events.error) return;
          if (await isSubagent(d.sessionID)) return;
          if (await muted(d.sessionID)) return;
          if (ctx.silenced) return;
          noteLiveCompletion(ctx, d.sessionID, false);
          try {
            const messageId = await ctx.telegram.sendMessage(formatCancelled(d.sessionID, fctx), {
              silent: true,
              buttons: notificationButtons(cfg.language, d.sessionID)
            });
            rememberReplyTarget(ctx, messageId, d.sessionID);
          } catch (error) {
            ctx.logError(`cancelled notify: ${String(error)}`);
          }
          return;
        }
        default:
          return;
      }
    } catch (error) {
      ctx.logError(`handle ${type} failed: ${String(error)}`);
    }
  }
  function dispose() {
    for (const t2 of state.idleTimers.values()) clearTimeout(t2);
    state.idleTimers.clear();
  }
  async function recoverPendingQuestions() {
    if (ctx.silenced || !cfg.events.question || !ctx.interactive) return;
    try {
      for (const raw of await listPendingQuestions(ctx)) {
        const data = toFormCreatedData(raw);
        if (data) await notifyQuestion(data);
      }
    } catch (error) {
      ctx.logError(`question recovery failed: ${String(error)}`);
    }
  }
  if (options.autoRecover !== false) void recoverPendingQuestions();
  return { handle, dispose, recover: recoverPendingQuestions };
}

// src2/poller2.ts
import { createHash as createHash2 } from "node:crypto";
import fs12 from "node:fs";
import os3 from "node:os";
import path13 from "node:path";

// src2/lock.ts
import { randomUUID } from "node:crypto";
import fs9 from "node:fs";
import path10 from "node:path";
function sameAlive(pid) {
  if (!Number.isInteger(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const err = error;
    return err.code === "EPERM";
  }
}
function openPollerLock(dir, options = {}) {
  const staleMs = options.staleMs ?? 3e4;
  const now = options.now ?? Date.now;
  const log = options.log ?? (() => void 0);
  const lockFile = path10.join(dir, "poller.lock");
  const token = randomUUID();
  let ownerPid = null;
  let ownerToken = null;
  function readBody() {
    try {
      const raw = fs9.readFileSync(lockFile, "utf8");
      const parsed = JSON.parse(raw);
      if (typeof parsed.pid === "number" && typeof parsed.at === "number") return parsed;
    } catch {
    }
    return null;
  }
  function owns(body) {
    return body !== null && ownerPid === process.pid && ownerToken !== null && body.pid === process.pid && body.token === ownerToken;
  }
  function clearOwnership() {
    ownerPid = null;
    ownerToken = null;
  }
  function claim() {
    try {
      fs9.mkdirSync(dir, { recursive: true });
      const body = { pid: process.pid, at: now(), token };
      fs9.writeFileSync(lockFile, JSON.stringify(body), { flag: "wx" });
      ownerPid = process.pid;
      ownerToken = token;
      return true;
    } catch (error) {
      const err = error;
      if (err.code !== "EEXIST") {
        log(`lock: cannot create ${lockFile}: ${String(error)}`);
      }
      return false;
    }
  }
  function stealStale() {
    const body = readBody();
    if (body) {
      if (sameAlive(body.pid) && now() - body.at <= staleMs) return;
      const fresh = readBody();
      if (!fresh || fresh.pid !== body.pid || fresh.at !== body.at || fresh.token !== body.token) {
        return;
      }
      try {
        fs9.unlinkSync(lockFile);
        log(`lock: replaced stale lock (pid=${body.pid})`);
      } catch {
      }
    } else {
      try {
        const raw = fs9.readFileSync(lockFile, "utf8");
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed.pid === "number" && typeof parsed.at === "number") return;
        } catch {
        }
        const age = now() - fs9.statSync(lockFile).mtimeMs;
        if (age <= staleMs) return;
      } catch {
      }
      try {
        fs9.unlinkSync(lockFile);
        log("lock: replaced malformed stale lock");
      } catch {
      }
    }
    claim();
  }
  const lock = {
    file: lockFile,
    get held() {
      return ownerPid === process.pid && ownerToken !== null;
    },
    tryAcquire() {
      if (lock.held) return true;
      if (claim()) return true;
      stealStale();
      return lock.held;
    },
    heartbeat() {
      if (!lock.held) return;
      let fd;
      try {
        fd = fs9.openSync(lockFile, "r+");
        const raw = fs9.readFileSync(fd, "utf8");
        let body = null;
        try {
          body = JSON.parse(raw);
        } catch {
          body = null;
        }
        if (!owns(body)) {
          clearOwnership();
          return;
        }
        const buf = Buffer.from(JSON.stringify({ pid: process.pid, at: now(), token }));
        fs9.ftruncateSync(fd, buf.length);
        fs9.writeSync(fd, buf, 0, buf.length, 0);
        if (!owns(readBody())) clearOwnership();
      } catch (error) {
        if (error.code === "ENOENT") clearOwnership();
      } finally {
        if (fd !== void 0) {
          try {
            fs9.closeSync(fd);
          } catch {
          }
        }
      }
    },
    release() {
      const body = readBody();
      if (owns(body)) {
        try {
          fs9.unlinkSync(lockFile);
        } catch {
        }
      }
      clearOwnership();
    }
  };
  return lock;
}

// src2/schedule.ts
import fs10 from "node:fs";
import path11 from "node:path";
import { randomBytes as randomBytes2 } from "node:crypto";

// src2/taskconfirm.ts
async function confirmTaskCreated(ctx, task) {
  const lang = ctx.config.language;
  const messageId = await ctx.telegram.sendMessage(
    t(lang, "taskCreated", {
      project: escapeHtml(task.project),
      session: `<code>${escapeHtml(task.sessionID)}</code>`
    }),
    { buttons: replyButton(lang, task.sessionID) }
  );
  rememberReplyTarget(ctx, messageId, task.sessionID);
  const snapshot = {
    alias: task.alias,
    project: task.project,
    directory: task.directory,
    text: task.text,
    ...task.agent !== void 0 ? { agent: task.agent } : {},
    ...task.model !== void 0 ? { model: task.model } : {},
    at: Date.now()
  };
  const snapshots = ctx.taskSnapshots ?? /* @__PURE__ */ new Map();
  ctx.taskSnapshots = snapshots;
  snapshots.set(messageId, snapshot);
  if (snapshots.size > 100) {
    const oldest = snapshots.keys().next().value;
    if (oldest !== void 0) snapshots.delete(oldest);
  }
  updateRuntimeSettings(ctx.lockDir, { lastTask: snapshot });
  return messageId;
}

// src2/schedule.ts
var FILE4 = "scheduled.json";
function filePath2(lockDir) {
  return path11.join(lockDir, FILE4);
}
function loadScheduled(lockDir) {
  try {
    const raw = JSON.parse(fs10.readFileSync(filePath2(lockDir), "utf8"));
    if (!Array.isArray(raw)) return [];
    return raw.filter((job) => {
      if (!job || typeof job !== "object") return false;
      const item = job;
      return typeof item.id === "string" && typeof item.at === "number" && typeof item.directory === "string" && typeof item.text === "string" && typeof item.project === "string";
    });
  } catch {
    return [];
  }
}
function saveScheduled(lockDir, jobs) {
  try {
    writeFileAtomic(filePath2(lockDir), JSON.stringify(jobs, null, 2));
  } catch {
  }
}
function addScheduled(lockDir, job) {
  withFileLock(lockDir, "scheduled", () => {
    saveScheduled(lockDir, [...loadScheduled(lockDir), job]);
  });
}
function replaceScheduled(lockDir, job) {
  withFileLock(lockDir, "scheduled", () => {
    saveScheduled(
      lockDir,
      loadScheduled(lockDir).map((item) => item.id === job.id ? job : item)
    );
  });
}
function nextRunAt(job, now = Date.now()) {
  if (!job.repeat) return void 0;
  if (job.repeat.kind === "every") {
    const minutes = Math.max(15, Math.min(10080, Math.round(job.repeat.minutes)));
    return now + minutes * 6e4;
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(job.repeat.at);
  if (!match) return void 0;
  const date = new Date(now);
  date.setHours(Number(match[1]), Number(match[2]), 0, 0);
  let next = date.getTime();
  if (next <= now) next += 864e5;
  return next;
}
function removeScheduled(lockDir, id) {
  withFileLock(lockDir, "scheduled", () => {
    saveScheduled(
      lockDir,
      loadScheduled(lockDir).filter((job) => job.id !== id)
    );
  });
}
function newScheduledJob(input) {
  return {
    ...input,
    id: randomBytes2(6).toString("hex"),
    createdAt: Date.now()
  };
}
function formatWhen(ctx, at) {
  const locale = { en: "en-GB", it: "it-IT", ru: "ru-RU", zh: "zh-CN" };
  try {
    return new Date(at).toLocaleString(locale[ctx.config.language] ?? "en-GB", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return new Date(at).toISOString().slice(0, 16).replace("T", " ");
  }
}
async function runJob(ctx, job) {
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
    ...job.agent ? { agent: job.agent } : {}
  });
  const info = created?.data ?? created;
  const sessionID = info?.id;
  if (!sessionID) throw new Error("session.create returned no session id");
  if (job.model && session.switchModel) {
    await session.switchModel({
      sessionID,
      model: {
        id: job.model.id,
        providerID: job.model.providerID,
        ...job.model.variant ? { variant: job.model.variant } : {}
      }
    });
  }
  await session.prompt({ sessionID, text: job.text });
  await confirmTaskCreated(ctx, {
    sessionID,
    alias: job.alias || job.project,
    project: job.project,
    directory: job.directory,
    text: job.text,
    ...job.agent !== void 0 ? { agent: job.agent } : {},
    ...job.model !== void 0 ? { model: job.model } : {}
  });
}
var activeJobs = /* @__PURE__ */ new Set();
async function runScheduledNow(ctx, id) {
  if (activeJobs.has(id)) return "busy";
  const job = withFileLock(ctx.lockDir, "scheduled", () => {
    if (activeJobs.has(id)) return "busy";
    const jobs = loadScheduled(ctx.lockDir);
    const found = jobs.find((item) => item.id === id);
    if (!found) return "missing";
    if (found.repeat) {
      const next = nextRunAt(found, Date.now());
      saveScheduled(
        ctx.lockDir,
        next !== void 0 ? jobs.map((item) => item.id === found.id ? { ...found, at: next } : item) : jobs.filter((item) => item.id !== found.id)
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
function startScheduler(ctx, lockDir) {
  let stopped = false;
  let running = false;
  const tick = async () => {
    if (stopped || running || !ctx.interactive) return;
    const now = Date.now();
    const jobs = loadScheduled(lockDir);
    const due = jobs.filter((job) => job.at <= now);
    if (due.length === 0) return;
    running = true;
    try {
      for (const planned of due) {
        if (stopped || !ctx.interactive) break;
        const job = withFileLock(lockDir, "scheduled", () => {
          if (activeJobs.has(planned.id)) return void 0;
          const jobs2 = loadScheduled(lockDir);
          const current = jobs2.find((item) => item.id === planned.id);
          if (!current || current.at !== planned.at || current.at > now) return void 0;
          if (current.repeat) {
            const next = nextRunAt(current, now);
            saveScheduled(
              lockDir,
              next !== void 0 ? jobs2.map((item) => item.id === current.id ? { ...current, at: next } : item) : jobs2.filter((item) => item.id !== current.id)
            );
          } else {
            saveScheduled(
              lockDir,
              jobs2.filter((item) => item.id !== current.id)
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
          await ctx.telegram.sendMessage(
            t(ctx.config.language, "commandFailed", {
              error: escapeHtml(truncate(String(error), 200))
            })
          ).catch(() => {
          });
        } finally {
          activeJobs.delete(job.id);
        }
      }
      withFileLock(lockDir, "scheduled", () => {
        const current = loadScheduled(lockDir);
        const rest = current.filter((job) => job.at > now - 7 * 864e5);
        if (rest.length !== current.length) saveScheduled(lockDir, rest);
      });
    } finally {
      running = false;
    }
  };
  const timer2 = setInterval(() => void tick(), 3e4);
  timer2.unref?.();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer2);
  };
}

// src2/git.ts
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs11 from "node:fs";
import path12 from "node:path";
import { promisify } from "node:util";
var run = promisify(execFile);
var TIMEOUT_MS = 2e4;
var MAX_BUFFER = 2 * 1024 * 1024;
async function git(cwd, args) {
  const { stdout } = await run("git", ["-c", "core.quotepath=false", ...args], {
    cwd,
    timeout: TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    windowsHide: true,
    encoding: "utf8"
  });
  return String(stdout ?? "");
}
function clean(error) {
  const item = error;
  const text2 = typeof item?.stderr === "string" && item.stderr.trim() !== "" && item.stderr || typeof item?.stdout === "string" && item.stdout.trim() !== "" && item.stdout || String(item?.message ?? error);
  return text2.trim().slice(0, 1500);
}
function unquoteGitPath(value) {
  if (!(value.startsWith('"') && value.endsWith('"'))) return value;
  const body = value.slice(1, -1);
  const parts = [];
  let literal = "";
  const flushLiteral = () => {
    if (literal === "") return;
    parts.push(Buffer.from(literal, "utf8"));
    literal = "";
  };
  const escapes = {
    n: "\n",
    r: "\r",
    t: "	",
    a: "\x07",
    b: "\b",
    f: "\f",
    v: "\v",
    "\\": "\\",
    '"': '"'
  };
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch !== "\\") {
      literal += ch;
      continue;
    }
    flushLiteral();
    const next = body[i + 1];
    if (next === void 0) break;
    if (/[0-7]/.test(next)) {
      let oct = next;
      i += 1;
      for (let k = 0; k < 2 && i + 1 < body.length && /[0-7]/.test(body[i + 1]); k += 1) {
        oct += body[i + 1];
        i += 1;
      }
      parts.push(Buffer.from([Number.parseInt(oct, 8) & 255]));
      continue;
    }
    const mapped = escapes[next];
    if (mapped !== void 0) {
      parts.push(Buffer.from(mapped, "utf8"));
      i += 1;
      continue;
    }
    parts.push(Buffer.from(next, "utf8"));
    i += 1;
  }
  flushLiteral();
  return Buffer.concat(parts).toString("utf8");
}
async function gitStatus(cwd) {
  const porcelain = await git(cwd, [
    "status",
    "--porcelain=v1",
    "--branch",
    "--untracked-files=normal"
  ]);
  const lines = porcelain.split(/\r?\n/).filter((line) => line !== "");
  const header2 = lines[0]?.startsWith("## ") ? lines.shift().slice(3) : "";
  let branch = header2;
  let ahead = 0;
  let behind = 0;
  const tracking = /^(.*?)(?:\.\.\.[^\s[]+)?(?:\s+\[(.*?)\])?$/.exec(header2);
  if (tracking) {
    branch = tracking[1] ?? header2;
    const flags = tracking[2] ?? "";
    ahead = Number(/ahead (\d+)/.exec(flags)?.[1] ?? 0);
    behind = Number(/behind (\d+)/.exec(flags)?.[1] ?? 0);
  }
  const files = lines.map((line) => ({
    code: line.slice(0, 2).trim() || "?",
    path: line.slice(3).split(" -> ").map((part) => unquoteGitPath(part)).join(" -> ")
  }));
  let lastCommit;
  try {
    lastCommit = (await git(cwd, ["log", "-1", "--format=%h %s"])).trim() || void 0;
  } catch {
  }
  let diffStat = "";
  try {
    diffStat = (await git(cwd, ["diff", "--stat"])).trim();
  } catch {
  }
  return {
    branch: branch || "(detached)",
    ahead,
    behind,
    files,
    lastCommit,
    diffStat
  };
}
async function gitResult(cwd, args) {
  try {
    const output = await git(cwd, args);
    return { ok: true, output: output.trim() };
  } catch (error) {
    return { ok: false, output: clean(error) };
  }
}
function gitCommit(cwd, message) {
  return (async () => {
    const added = await gitResult(cwd, ["add", "-A"]);
    if (!added.ok) return added;
    return gitResult(cwd, ["commit", "-m", message]);
  })();
}
function gitPush(cwd) {
  return gitResult(cwd, ["push"]);
}
async function gitRemote(cwd, name = "origin") {
  try {
    const url = (await git(cwd, ["remote", "get-url", name])).trim();
    return url === "" ? void 0 : url;
  } catch {
    return void 0;
  }
}
var WORKTREE_BAD_BRANCH = "__bad_branch__";
var WORKTREE_PATH_EXISTS = "__path_exists__";
function samePath(a, b) {
  const norm = (value) => path12.resolve(value).replace(/\\/g, "/").replace(/\/+$/, "");
  const left = norm(a);
  const right = norm(b);
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}
function parseWorktrees(text2, cwd) {
  const out = [];
  let cur = {};
  const flush = () => {
    const current = cur;
    cur = {};
    if (!current.path) return;
    out.push({
      path: current.path,
      ...current.head ? { head: current.head } : {},
      ...current.branch ? { branch: current.branch } : {},
      detached: current.detached === true,
      bare: current.bare === true,
      ...current.locked !== void 0 ? { locked: current.locked } : {},
      ...current.prunable !== void 0 ? { prunable: current.prunable } : {},
      main: out.length === 0,
      current: samePath(current.path, cwd)
    });
  };
  for (const line of text2.split(/\r?\n/)) {
    if (line.trim() === "") {
      flush();
      continue;
    }
    const space = line.indexOf(" ");
    const key = space === -1 ? line : line.slice(0, space);
    const value = space === -1 ? "" : line.slice(space + 1).trim();
    if (key === "worktree") {
      if (cur.path) flush();
      cur.path = value;
    } else if (key === "HEAD") cur.head = value;
    else if (key === "branch") cur.branch = value.replace(/^refs\/heads\//, "");
    else if (key === "detached") cur.detached = true;
    else if (key === "bare") cur.bare = true;
    else if (key === "locked") cur.locked = value;
    else if (key === "prunable") cur.prunable = value;
  }
  flush();
  return out;
}
async function gitWorktrees(cwd) {
  const list = parseWorktrees(await git(cwd, ["worktree", "list", "--porcelain"]), cwd);
  const targets = list.filter((wt) => !wt.bare && wt.prunable === void 0);
  let cursor = 0;
  const worker = async () => {
    while (cursor < targets.length) {
      const wt = targets[cursor];
      cursor += 1;
      if (!wt) return;
      try {
        const changes = await git(wt.path, ["status", "--porcelain", "--untracked-files=normal"]);
        wt.dirty = changes.split(/\r?\n/).filter((line) => line !== "").length;
      } catch {
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(3, targets.length) }, () => worker())
  );
  return list;
}
function worktreeTargetPath(cwd, branch) {
  const repo = path12.resolve(cwd);
  const base = path12.basename(repo) || "repo";
  const slug = branch.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 40) || "worktree";
  const suffix = slug === branch ? "" : `-${createHash("sha1").update(branch).digest("hex").slice(0, 6)}`;
  return path12.join(path12.dirname(repo), `${base}-wt-${slug}${suffix}`);
}
async function gitWorktreeAdd(cwd, rawBranch) {
  const branch = rawBranch.trim();
  if (branch === "" || branch.startsWith("-") || /[\s~^:?*[\]\\]/.test(branch) || branch === "@") {
    return { ok: false, output: WORKTREE_BAD_BRANCH };
  }
  const check = await gitResult(cwd, ["check-ref-format", "--branch", branch]);
  if (!check.ok || check.output === "") return { ok: false, output: WORKTREE_BAD_BRANCH };
  const target = worktreeTargetPath(cwd, branch);
  if (fs11.existsSync(target)) return { ok: false, output: WORKTREE_PATH_EXISTS, path: target };
  const listed = await gitResult(cwd, ["branch", "--list", branch]);
  const exists = listed.ok && listed.output.trim() !== "";
  const args = exists ? ["worktree", "add", target, branch] : ["worktree", "add", "-b", branch, target, "HEAD"];
  try {
    const output = await git(cwd, args);
    return { ok: true, output: output.trim(), path: target };
  } catch (error) {
    return { ok: false, output: clean(error), path: target };
  }
}
async function gitWorktreeRemove(cwd, target) {
  let list;
  try {
    list = parseWorktrees(await git(cwd, ["worktree", "list", "--porcelain"]), cwd);
  } catch (error) {
    return { ok: false, output: clean(error) };
  }
  const found = list.find((wt) => samePath(wt.path, target));
  if (!found) return { ok: false, output: "worktree not found" };
  if (found.main) return { ok: false, output: "cannot remove the main worktree" };
  return gitResult(cwd, ["worktree", "remove", found.path]);
}
function gitWorktreePrune(cwd) {
  return gitResult(cwd, ["worktree", "prune"]);
}

// src2/github.ts
var API = "https://api.github.com";
var USER_AGENT = "opencode-telegram-notify";
var TIMEOUT_MS2 = 12e3;
var MAX_ITEMS = 20;
function text(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : void 0;
}
function parseGithubRepo(value) {
  const cleaned = value.trim();
  if (cleaned === "") return void 0;
  const match = /^(?:git@|ssh:\/\/git@)github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(cleaned) ?? /^https?:\/\/(?:[^@/\s]+@)?github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(cleaned) ?? /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(cleaned);
  if (!match) return void 0;
  const owner = match[1] ?? "";
  const repo = (match[2] ?? "").replace(/\.git$/i, "");
  if (owner === "" || repo === "" || owner === "." || repo === ".") return void 0;
  return { owner, repo };
}
async function githubRepoFor(directory, override3) {
  const configured = override3 ? parseGithubRepo(override3) : void 0;
  if (configured) return configured;
  const remote = await gitRemote(directory);
  return remote ? parseGithubRepo(remote) : void 0;
}
async function api(path15, token) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetch(`${API}${path15}`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS2)
    });
    if (!response.ok) {
      let message = response.statusText;
      try {
        const body = await response.json();
        if (typeof body.message === "string" && body.message.trim() !== "") message = body.message;
      } catch {
      }
      return { ok: false, status: response.status, error: `${response.status} ${message}`.trim() };
    }
    return { ok: true, data: await response.json() };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message.slice(0, 300) };
  }
}
function issueInfo(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const item = raw;
  if (typeof item.number !== "number" || !Number.isFinite(item.number)) return void 0;
  const title = text(item.title) ?? `#${item.number}`;
  return {
    number: item.number,
    title,
    url: text(item.html_url) ?? "",
    author: text(item.user?.login),
    labels: (item.labels ?? []).map((label) => typeof label === "string" ? label : text(label?.name)).filter((label) => label !== void 0),
    body: typeof item.body === "string" ? item.body : "",
    comments: typeof item.comments === "number" ? item.comments : 0,
    pull: item.pull_request !== void 0,
    draft: item.draft === true,
    updatedAt: text(item.updated_at)
  };
}
async function fetchGithubSnapshot(ref, token) {
  const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  const [summary, issues, pulls] = await Promise.all([
    api(base, token),
    api(`${base}/issues?state=open&sort=updated&per_page=${MAX_ITEMS}`, token),
    api(`${base}/pulls?state=open&sort=updated&per_page=${MAX_ITEMS}`, token)
  ]);
  if (!summary.ok) return summary;
  const body = summary.data;
  const repo = {
    fullName: text(body.full_name) ?? `${ref.owner}/${ref.repo}`,
    url: text(body.html_url) ?? `https://github.com/${ref.owner}/${ref.repo}`,
    description: text(body.description),
    stars: typeof body.stargazers_count === "number" ? body.stargazers_count : 0,
    openIssues: typeof body.open_issues_count === "number" ? body.open_issues_count : 0,
    private: body.private === true,
    branch: text(body.default_branch)
  };
  const parse = (list) => list.ok ? list.data.map(issueInfo).filter((item) => item !== void 0).slice(0, MAX_ITEMS) : [];
  return {
    ok: true,
    data: {
      repo,
      // The issues endpoint returns pull requests too; keep the lists disjoint.
      issues: parse(issues).filter((item) => !item.pull),
      pulls: parse(pulls)
    }
  };
}

// src2/chart.ts
import { deflateSync } from "node:zlib";
var SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
var CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let c = 4294967295;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 255] ^ c >>> 8;
  return (c ^ 4294967295) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}
function encodePng(width, height, rgb) {
  const header2 = Buffer.alloc(13);
  header2.writeUInt32BE(width, 0);
  header2.writeUInt32BE(height, 4);
  header2[8] = 8;
  header2[9] = 2;
  header2[10] = 0;
  header2[11] = 0;
  header2[12] = 0;
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1
    );
  }
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header2),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}
function mix(a, b, t2) {
  return Math.round(a + (b - a) * t2);
}
function renderBarChart(bars, options = {}) {
  const width = Math.max(120, Math.round(options.width ?? 720));
  const height = Math.max(80, Math.round(options.height ?? 360));
  const bg = options.background ?? [248, 250, 252];
  const pixels = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    pixels[i * 3] = bg[0];
    pixels[i * 3 + 1] = bg[1];
    pixels[i * 3 + 2] = bg[2];
  }
  const set = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const offset = (y * width + x) * 3;
    pixels[offset] = r;
    pixels[offset + 1] = g;
    pixels[offset + 2] = b;
  };
  const rect = (x, y, w, h, r, g, b) => {
    for (let yy = y; yy < y + h; yy += 1) {
      for (let xx = x; xx < x + w; xx += 1) set(xx, yy, r, g, b);
    }
  };
  const pad = Math.round(width * 0.04);
  const plotTop = pad;
  const plotBottom = height - pad;
  const plotLeft = pad;
  const plotRight = width - pad;
  const plotHeight = Math.max(1, plotBottom - plotTop);
  const plotWidth = Math.max(1, plotRight - plotLeft);
  for (let step = 1; step <= 4; step += 1) {
    const y = plotBottom - Math.round(plotHeight * step / 4);
    rect(plotLeft, y, plotWidth, 1, 226, 232, 240);
  }
  rect(plotLeft, plotBottom, plotWidth, 2, 148, 163, 184);
  const max = Math.max(...bars.map((bar2) => Math.max(0, bar2.cost)), 0);
  const gap = Math.max(3, Math.round(plotWidth * 0.015));
  const slot = bars.length > 0 ? plotWidth / bars.length : plotWidth;
  const barWidth = Math.max(2, Math.floor(slot - gap));
  bars.forEach((bar2, index) => {
    const value = Math.max(0, bar2.cost);
    if (value <= 0 || max <= 0) return;
    const barHeight = Math.max(3, Math.round(value / max * (plotHeight - 2)));
    const x = Math.round(plotLeft + index * slot + gap / 2);
    const y = plotBottom - barHeight;
    const t2 = Math.min(1, value / max);
    const peak = value === max;
    const r = peak ? 245 : mix(34, 14, t2);
    const g = peak ? 158 : mix(197, 165, t2);
    const b = peak ? 11 : mix(94, 233, t2);
    rect(x, y, Math.min(barWidth, plotRight - x), barHeight, r, g, b);
    rect(x, y, Math.min(barWidth, plotRight - x), Math.min(2, barHeight), 255, 255, 255);
  });
  return encodePng(width, height, pixels);
}

// src2/poller2.ts
var POLL_ACQUIRE_DELAY_MS = 15e3;
var STANDSTILL_MS = 45e3;
var FAILURE_DELAY_MS = 5e3;
var STATE_FILE = "poller.offset.json";
var SEEN_MAX2 = 2e3;
function tokenNamespace(token) {
  return createHash2("sha256").update(token).digest("hex").slice(0, 16);
}
var SEEN_SYMBOL2 = Symbol.for("opencode-telegram-notify/seen-updates");
function seenSet2() {
  const store = globalThis;
  let set = store[SEEN_SYMBOL2];
  if (!set) {
    set = /* @__PURE__ */ new Set();
    store[SEEN_SYMBOL2] = set;
  }
  return set;
}
var seenUpdates = seenSet2();
function offsetFilePath(lockDir) {
  return path13.join(lockDir, STATE_FILE);
}
function readState(lockDir) {
  try {
    const raw = fs12.readFileSync(offsetFilePath(lockDir), "utf8");
    const parsed = JSON.parse(raw);
    return {
      offset: typeof parsed.offset === "number" && Number.isInteger(parsed.offset) && parsed.offset >= 0 ? parsed.offset : 0,
      silenced: parsed.silenced === true
    };
  } catch {
  }
  return { offset: 0, silenced: false };
}
function writeState(lockDir, state) {
  try {
    fs12.mkdirSync(lockDir, { recursive: true });
    const tmp = `${offsetFilePath(lockDir)}.tmp`;
    fs12.writeFileSync(tmp, JSON.stringify(state));
    fs12.renameSync(tmp, offsetFilePath(lockDir));
  } catch {
  }
}
function defaultLockDir() {
  const base = process.env.XDG_CACHE_HOME || path13.join(os3.homedir(), ".cache");
  return path13.join(base, "opencode-telegram-notify");
}
function warnOpenGroupChat(ctx) {
  if (ctx.config.telegram.allowedUserIds.length > 0) return;
  const chat = ctx.config.telegram.chatId.trim();
  if (/^-\d+$/.test(chat)) {
    ctx.log(
      `group chat ${chat} has no allowedUserIds: any member can tap buttons or run bot commands \u2014 set options.telegram.allowedUserIds to restrict`
    );
  }
}
function sameChat(ctx, chatId) {
  return chatId !== void 0 && String(chatId) === String(ctx.config.telegram.chatId);
}
function userAllowed(ctx, fromId) {
  if (!fromId) return false;
  const allowed = ctx.config.telegram.allowedUserIds;
  if (allowed.length === 0) return true;
  return allowed.includes(String(fromId));
}
function chatTypeAllowed(ctx, type, chatId) {
  if (!ctx.config.privateOnly) return true;
  if (typeof type === "string") return type === "private";
  return (chatId ?? 0) > 0;
}
var DECISIONS = {
  allow: "once",
  always: "always",
  reject: "reject"
};
function setupSnippet(ctx) {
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
    "}"
  ];
  return lines.join("\n");
}
function projectsHint(ctx, projects) {
  const aliases = Object.keys(ctx.config.projects);
  const list = aliases.length > 0 ? aliases : projects.slice(0, 10).map((p) => p.alias ?? p.label);
  const suffix = aliases.length === 0 && projects.length > list.length ? ", \u2026" : "";
  return list.map((name) => `<code>${escapeHtml(name)}</code>`).join(", ") + suffix;
}
var DRAFT_TTL_MS = 10 * 6e4;
var lastUpdateAt;
function controlKeyboard(ctx) {
  const lang = ctx.config.language;
  return [
    [t(lang, "menuButton"), t(lang, "menuTask"), t(lang, "menuSessions")],
    [t(lang, "menuReply"), t(lang, "runningTitle"), t(lang, "menuStats")],
    [t(lang, "menuSettings"), t(lang, "menuStatus"), t(lang, "menuHelp")],
    [t(lang, "menuNewSession"), t(lang, "menuAttach")]
  ];
}
function menuButton(lang) {
  return { text: t(lang, "menuButton"), callback_data: "m:menu" };
}
function navRow(ctx) {
  const lang = ctx.config.language;
  return [menuButton(lang), { text: t(lang, "menuSessions"), callback_data: "m:sessions" }];
}
function menuAction(ctx, text2) {
  const lang = ctx.config.language;
  const actions = [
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
    [t(lang, "menuHelp"), "help"]
  ];
  return actions.find(([label]) => label === text2)?.[1];
}
function claimAction(ctx, key) {
  const claims = ctx.actionClaims ?? /* @__PURE__ */ new Set();
  ctx.actionClaims = claims;
  if (claims.has(key)) return false;
  claims.add(key);
  if (claims.size > 200) {
    const oldest = claims.values().next().value;
    if (oldest !== void 0) claims.delete(oldest);
  }
  return true;
}
function releaseAction(ctx, key) {
  ctx.actionClaims?.delete(key);
}
function clearDrafts(ctx) {
  ctx.selectedSession = void 0;
  ctx.taskDraft = void 0;
  ctx.searchDraft = void 0;
  ctx.scheduleDraft = void 0;
  ctx.renameDraft = void 0;
  ctx.gitDraft = void 0;
  ctx.commandDraft = void 0;
  ctx.worktreeDraft = void 0;
  ctx.templateDraft = void 0;
  ctx.templateRename = void 0;
  ctx.templateEdit = void 0;
  ctx.scheduleEdit = void 0;
  ctx.fileBrowser = void 0;
  ctx.modelSearchDraft = void 0;
  ctx.taskModelQuery = void 0;
  ctx.sessionModelQueries?.clear();
}
async function projectFor(ctx, token) {
  const trimmed = token.trim();
  if (trimmed !== "") return resolveProject(ctx, trimmed);
  return ctx.activeProject ? {
    directory: ctx.activeProject.directory,
    label: ctx.activeProject.label,
    alias: ctx.activeProject.alias
  } : void 0;
}
async function runMenuAction(ctx, action) {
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
async function sendTaskPicker(ctx, mode = "task") {
  const lang = ctx.config.language;
  const aliases = Object.keys(ctx.config.projects);
  if (aliases.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "taskNoProjects"));
    return;
  }
  const rows = [];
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
async function sendStatsPicker(ctx) {
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "statsPickPeriod"), {
    buttons: [
      [
        { text: t(lang, "periodToday"), callback_data: "st:today" },
        { text: t(lang, "periodDay"), callback_data: "st:24h" }
      ],
      [
        { text: t(lang, "periodWeek"), callback_data: "st:week" },
        { text: t(lang, "periodMonth"), callback_data: "st:month" }
      ],
      [
        { text: t(lang, "periodAll"), callback_data: "st:all" },
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" }
      ],
      [menuButton(lang)]
    ]
  });
}
async function sendProjectPicker(ctx) {
  const lang = ctx.config.language;
  const projects = await listProjects(ctx);
  if (projects.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "taskNoProjects"));
    return;
  }
  const active = ctx.activeProject ? dirKey(ctx.activeProject.directory) : void 0;
  const rows = [];
  let row = [];
  for (const project of projects.slice(0, 10)) {
    const token = project.alias ?? project.label;
    const isActive = active !== void 0 && dirKey(project.directory) === active;
    row.push({
      text: `${isActive ? "\u2705 " : ""}${project.alias ?? project.label}`.slice(0, 30),
      callback_data: `proj:${token}`.slice(0, 64)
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
async function startSearch(ctx) {
  ctx.searchDraft = { at: Date.now(), mode: "title" };
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "searchAsk"), {
    buttons: [
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)]
    ]
  });
}
async function startFind(ctx) {
  ctx.searchDraft = { at: Date.now(), mode: "transcript" };
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "findAsk"), {
    buttons: [
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)]
    ]
  });
}
function deliveryMode(ctx) {
  return ctx.config.delivery === "queue" ? "queue" : "steer";
}
async function sendSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const on = (value) => value ? "\u2705" : "\u2B1C";
  const rows = [
    [
      {
        text: `${on(ctx.config.events.permission)} ${t(lang, "eventPermission")}`,
        callback_data: "evt:permission"
      },
      {
        text: `${on(ctx.config.events.question)} ${t(lang, "eventQuestion")}`,
        callback_data: "evt:question"
      }
    ],
    [
      {
        text: `${on(ctx.config.events.idle)} ${t(lang, "eventIdle")}`,
        callback_data: "evt:idle"
      },
      {
        text: `${on(ctx.config.events.error)} ${t(lang, "eventError")}`,
        callback_data: "evt:error"
      }
    ],
    [
      {
        text: `${on(ctx.config.events.usage)} ${t(lang, "eventUsage")}`,
        callback_data: "evt:usage"
      },
      { text: t(lang, "menuScheduled"), callback_data: "schlist" }
    ],
    [
      { text: `${t(lang, "settingsBudget")}: ${formatCost(ctx.config.budget.dailyUsd)}`, callback_data: "set:budget" },
      { text: t(lang, "settingsDigest"), callback_data: "set:digest" }
    ],
    [
      { text: t(lang, "settingsProgress"), callback_data: "set:progress" },
      { text: t(lang, "settingsLanguage"), callback_data: "set:lang" }
    ],
    [
      { text: t(lang, "settingsIdle"), callback_data: "set:idle" },
      { text: t(lang, "settingsTts"), callback_data: "set:tts" }
    ],
    [
      { text: t(lang, "settingsQuiet"), callback_data: "set:quiet" },
      { text: t(lang, "settingsContext"), callback_data: "set:context" }
    ],
    [
      {
        text: `${t(lang, "settingsDelivery")}: ${t(
          lang,
          deliveryMode(ctx) === "queue" ? "deliveryQueueShort" : "deliverySteerShort"
        )}`,
        callback_data: "set:delivery"
      }
    ],
    [
      { text: t(lang, "settingsNotify"), callback_data: "set:notify" },
      menuButton(lang)
    ]
  ];
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, t(lang, "settingsTitle"), { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(t(lang, "settingsTitle"), { buttons: rows });
  }
}
async function sendDeliverySettings(ctx, messageId) {
  const lang = ctx.config.language;
  const mode = deliveryMode(ctx);
  const buttons = [
    [
      {
        text: `${mode === "steer" ? "\u2705 " : ""}${t(lang, "deliverySteer")}`,
        callback_data: "dlv:steer"
      }
    ],
    [
      {
        text: `${mode === "queue" ? "\u2705 " : ""}${t(lang, "deliveryQueue")}`,
        callback_data: "dlv:queue"
      }
    ],
    [{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)]
  ];
  const text2 = [
    `<b>${t(lang, "deliveryTitle")}</b>`,
    mode === "queue" ? t(lang, "deliveryQueue") : t(lang, "deliverySteer"),
    t(lang, "deliveryHint")
  ].join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons });
  }
}
async function sendBudgetSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const text2 = [
    `<b>${t(lang, "settingsBudgetTitle")}</b>`,
    t(lang, "budgetCurrent", {
      session: formatCost(ctx.config.budget.sessionUsd),
      daily: formatCost(ctx.config.budget.dailyUsd)
    })
  ].join("\n");
  const amounts = [0, 1, 3, 5, 10];
  const row = (prefix, current) => amounts.map((amount) => ({
    text: `${amount === current ? "\u2705 " : ""}${amount === 0 ? t(lang, "budgetOff") : `$${amount}`}`,
    callback_data: `${prefix}:${amount}`
  }));
  const buttons = [
    row("bg:s", ctx.config.budget.sessionUsd),
    row("bg:d", ctx.config.budget.dailyUsd),
    [{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)]
  ];
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons });
  }
}
async function sendDigestSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const times = ["08:00", "09:00", "12:00", "18:00", "21:00"];
  const rows = [];
  let row = [];
  for (const time of times) {
    const active = ctx.config.digest.enabled && ctx.config.digest.at === time;
    row.push({
      text: `${active ? "\u2705 " : ""}${time}`,
      callback_data: `dg:${time}`
    });
    if (row.length === 2) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([
    {
      text: `${!ctx.config.digest.enabled ? "\u2705 " : ""}${t(lang, "budgetOff")}`,
      callback_data: "dg:off"
    },
    { text: t(lang, "backButton"), callback_data: "settings" }
  ]);
  rows.push([menuButton(lang)]);
  const text2 = [
    `<b>${t(lang, "settingsDigestTitle")}</b>`,
    ctx.config.digest.enabled ? t(lang, "digestApplied", { time: ctx.config.digest.at }) : t(lang, "budgetOff")
  ].join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendProgressSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const on = ctx.config.progress.enabled;
  const buttons = [
    [
      { text: `${on ? "\u2705 " : ""}${t(lang, "toggleOn", { label: t(lang, "settingsProgress") })}`, callback_data: "pg:on" },
      { text: `${!on ? "\u2705 " : ""}${t(lang, "toggleOff", { label: t(lang, "settingsProgress") })}`, callback_data: "pg:off" }
    ],
    [{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)]
  ];
  const text2 = `<b>${t(lang, "settingsProgress")}</b>
${on ? t(lang, "progressEnabledToast") : t(lang, "progressDisabledToast")}`;
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons });
  }
}
async function sendQuietSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const saved = loadRuntimeSettings(ctx.lockDir).quiet;
  const active = (start2, end) => saved?.start === start2 && saved?.end === end;
  const presets = [
    ["quiet:night", "22:00", "08:00"],
    ["quiet:late", "23:00", "07:00"],
    ["quiet:midnight", "00:00", "07:00"]
  ];
  const labels = {
    "quiet:night": t(lang, "quietPresetNight"),
    "quiet:late": t(lang, "quietPresetLate"),
    "quiet:midnight": t(lang, "quietPresetMidnight")
  };
  const rows = presets.map(([code, start2, end]) => [
    {
      text: `${active(start2, end) ? "\u2705 " : ""}${labels[code]}`,
      callback_data: code
    }
  ]);
  rows.push([
    {
      text: `${!saved ? "\u2705 " : ""}${t(lang, "quietOff")}`,
      callback_data: "quiet:off"
    },
    { text: t(lang, "backButton"), callback_data: "settings" }
  ]);
  rows.push([menuButton(lang)]);
  const text2 = [
    `<b>${t(lang, "quietTitle")}</b>`,
    saved ? t(lang, "quietApplied", { range: `${saved.start}\u2013${saved.end}` }) : t(lang, "quietOff"),
    t(lang, "quietHint")
  ].join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendContextSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const current = ctx.config.context.autoCompactPercent;
  const choices = [0, 60, 75, 85, 95];
  const rows = [];
  let row = [];
  for (const percent of choices) {
    row.push({
      text: `${current === percent ? "\u2705 " : ""}${percent === 0 ? t(lang, "contextOff") : `${percent}%`}`,
      callback_data: `ctx:${percent}`
    });
    if (row.length === 3) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([
    { text: t(lang, "backButton"), callback_data: "settings" },
    menuButton(lang)
  ]);
  const text2 = [
    `<b>${t(lang, "contextTitle")}</b>`,
    current > 0 ? t(lang, "contextApplied", { percent: String(current) }) : t(lang, "contextOff"),
    t(lang, "contextHint")
  ].join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendTtsSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const cfg = ctx.config.tts;
  const on = (value) => value ? "\u2705" : "\u2B1C";
  const current = ttsVoice(ctx);
  const choices = ttsVoiceChoices(lang);
  if (!choices.some((voice) => voice.id === current) && Buffer.byteLength(`ttv:${current}`) <= 64) {
    choices.unshift({ id: current, label: current });
  }
  const rows = [
    [
      { text: `${on(cfg.enabled)} ${t(lang, "ttsEnabledToast")}`, callback_data: "tts:on" },
      { text: `${on(!cfg.enabled)} ${t(lang, "ttsDisabledToast")}`, callback_data: "tts:off" }
    ],
    [
      { text: `${on(cfg.auto)} ${t(lang, "ttsAutoOn")}`, callback_data: "tts:auto:on" },
      { text: `${on(!cfg.auto)} ${t(lang, "ttsAutoOff")}`, callback_data: "tts:auto:off" }
    ],
    [
      {
        text: `${on(cfg.digest)} ${t(lang, "ttsDigestToggle")}`,
        callback_data: cfg.digest ? "tts:digest:off" : "tts:digest:on"
      }
    ]
  ];
  let row = [];
  for (const voice of choices) {
    if (Buffer.byteLength(`ttv:${voice.id}`) > 64) continue;
    row.push({
      text: `${cfg.voice === voice.id || cfg.voice === "" && current === voice.id ? "\u2705 " : ""}${voice.label}`,
      callback_data: `ttv:${voice.id}`
    });
    if (row.length === 2) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([
    { text: t(lang, "backButton"), callback_data: "settings" },
    menuButton(lang)
  ]);
  const text2 = [
    `<b>${t(lang, "settingsTtsTitle")}</b>`,
    t(lang, "ttsHint"),
    t(lang, "ttsVoiceApplied", { voice: escapeHtml(current) }),
    canSpeak(ctx) ? "" : t(lang, "ttsDisabled")
  ].filter((line) => line !== "").join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendLanguageSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const languages = [
    ["ru", "\u{1F1F7}\u{1F1FA} \u0420\u0443\u0441\u0441\u043A\u0438\u0439"],
    ["en", "\u{1F1EC}\u{1F1E7} English"],
    ["it", "\u{1F1EE}\u{1F1F9} Italiano"],
    ["zh", "\u{1F1E8}\u{1F1F3} \u4E2D\u6587"]
  ];
  const rows = [];
  let row = [];
  for (const [code, label] of languages) {
    row.push({
      text: `${ctx.config.language === code ? "\u2705 " : ""}${label}`,
      callback_data: `lg:${code}`
    });
    if (row.length === 2) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)]);
  const text2 = `<b>${t(lang, "languageTitle")}</b>`;
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendIdleSettings(ctx, messageId) {
  const lang = ctx.config.language;
  const options = [
    ["0", t(lang, "idleOff"), 0],
    ["120000", t(lang, "idle2m"), 12e4],
    ["300000", t(lang, "idle5m"), 3e5],
    ["900000", t(lang, "idle15m"), 9e5]
  ];
  const rows = options.map(([value, label, ms]) => [
    {
      text: `${ctx.config.idleCooldownMs === ms ? "\u2705 " : ""}${label}`,
      callback_data: `idl:${value}`
    }
  ]);
  rows.push([{ text: t(lang, "backButton"), callback_data: "settings" }, menuButton(lang)]);
  const text2 = `<b>${t(lang, "idleTitle")}</b>`;
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
var SCHEDULED_PAGE_SIZE = 8;
async function sendScheduledList(ctx, messageId, page = 0) {
  const lang = ctx.config.language;
  const jobs = loadScheduled(ctx.lockDir).sort((a, b) => a.at - b.at);
  if (jobs.length === 0) {
    if (messageId !== void 0) {
      await ctx.telegram.editMessageText(messageId, t(lang, "scheduledEmpty"), {
        buttons: [navRow(ctx)]
      });
    } else {
      await ctx.telegram.sendMessage(t(lang, "scheduledEmpty"), { buttons: [navRow(ctx)] });
    }
    return;
  }
  const pages = Math.max(1, Math.ceil(jobs.length / SCHEDULED_PAGE_SIZE));
  const current = Math.min(Math.max(0, Math.floor(page) || 0), pages - 1);
  const lines = [`<b>${t(lang, "scheduledTitle")}</b>`];
  const rows = [];
  for (const job of jobs.slice(
    current * SCHEDULED_PAGE_SIZE,
    (current + 1) * SCHEDULED_PAGE_SIZE
  )) {
    const when = formatWhen(ctx, job.at);
    const repeat = job.repeat ? ` ${t(lang, "scheduleRepeatLine", {
      value: job.repeat.kind === "every" ? t(lang, "scheduleRepeatsHourly") : t(lang, "scheduleRepeatsDaily")
    })}` : "";
    lines.push(
      t(lang, "scheduledLine", {
        when: escapeHtml(when),
        project: escapeHtml(job.project),
        text: escapeHtml(truncate(job.text.replace(/\s+/g, " "), 60))
      }) + repeat
    );
    rows.push([{ text: `\u2699\uFE0F ${when} \xB7 ${truncate(job.text, 20)}`, callback_data: `schj:${job.id}` }]);
  }
  if (pages > 1) {
    lines.push(
      t(lang, "scheduledPage", {
        page: String(current + 1),
        pages: String(pages)
      })
    );
  }
  const nav = [];
  if (current > 0) nav.push({ text: "\u25C0", callback_data: `schlist:${current - 1}` });
  nav.push({
    text: t(lang, "refreshButton"),
    callback_data: current > 0 ? `schlist:${current}` : "schlist"
  });
  if (current < pages - 1) nav.push({ text: "\u25B6", callback_data: `schlist:${current + 1}` });
  rows.push([...nav, menuButton(lang)]);
  if (messageId !== void 0) {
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
async function sendScheduledJob(ctx, jobID, messageId) {
  const lang = ctx.config.language;
  const job = loadScheduled(ctx.lockDir).find((item) => item.id === jobID);
  if (!job) {
    await ctx.telegram.sendMessage(t(lang, "scheduledEmpty"), { buttons: [navRow(ctx)] });
    return;
  }
  const repeatLabel = job.repeat ? job.repeat.kind === "every" ? t(lang, "scheduleRepeatsHourly") : t(lang, "scheduleRepeatsDaily") : t(lang, "scheduleRepeatOffLabel");
  const text2 = [
    `<b>${t(lang, "scheduleRepeatTitle", {
      text: escapeHtml(truncate(job.text.replace(/\s+/g, " "), 200))
    })}</b>`,
    `${escapeHtml(formatWhen(ctx, job.at))} \xB7 ${escapeHtml(job.project)}`,
    ...job.agent ? [`\u{1F916} <code>${escapeHtml(job.agent)}</code>`] : [],
    ...job.model ? [`\u{1F9E0} ${escapeHtml(storedModelLabel(lang, job.model))}`] : [],
    `${t(lang, "scheduleRepeatButton")}: ${escapeHtml(repeatLabel)}`,
    t(lang, "scheduleRepeatHint")
  ].join("\n");
  const active = (kind, minutes, at) => {
    const repeat = job.repeat;
    if (!repeat) return kind === "off";
    if (kind === "every" && repeat.kind === "every") return repeat.minutes === minutes;
    if (kind === "daily" && repeat.kind === "daily") return repeat.at === at;
    return false;
  };
  const rows = [
    [
      { text: t(lang, "scheduleRunNow"), callback_data: `schrun:${job.id}` },
      { text: t(lang, "scheduleSnooze1h"), callback_data: `schs:${job.id}` }
    ],
    [
      { text: t(lang, "scheduleSnooze3h"), callback_data: `schs:${job.id}:3h` },
      { text: t(lang, "scheduleSnoozeTomorrow"), callback_data: `schs:${job.id}:tom` }
    ],
    [
      {
        text: `${active("off") ? "\u2705 " : ""}${t(lang, "scheduleRepeatOffLabel")}`,
        callback_data: `schr:${job.id}:off`
      }
    ],
    [
      {
        text: `${active("every", 60) ? "\u2705 " : ""}${t(lang, "scheduleRepeatHourlyLabel")}`,
        callback_data: `schr:${job.id}:1h`
      }
    ],
    [
      {
        text: `${active("daily", void 0, "09:00") ? "\u2705 " : ""}${t(
          lang,
          "scheduleRepeatDailyLabel"
        )}`,
        callback_data: `schr:${job.id}:d9`
      }
    ],
    [
      { text: t(lang, "scheduleEditButton"), callback_data: `sche:${job.id}` }
    ],
    [
      { text: t(lang, "templateSaveButton"), callback_data: `schtpl:${job.id}` }
    ],
    [
      { text: t(lang, "deleteButton"), callback_data: `schd:${job.id}` },
      { text: t(lang, "backButton"), callback_data: "schlist" }
    ]
  ];
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
var EFFORT_LABELS = {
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
  maximum: "effortMax"
};
function variantLabel(lang, variant) {
  if (!variant || variant === "default") return t(lang, "effortDefault");
  const key = EFFORT_LABELS[variant.toLowerCase()];
  if (key) return t(lang, key);
  return variant.split(/[_-]/).filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}
function modelVariantIds(model) {
  const raw = Array.isArray(model?.variants) ? model.variants : [];
  const out = [];
  for (const item of raw) {
    const id = typeof item === "string" ? item : typeof item?.id === "string" ? item.id : void 0;
    if (typeof id === "string" && id.length > 0 && id !== "default" && !out.includes(id)) {
      out.push(id);
    }
  }
  return out;
}
async function providersFor(ctx, directory) {
  const key = directory ?? "";
  ctx.controlProviders ??= /* @__PURE__ */ new Map();
  const cached = ctx.controlProviders.get(key);
  if (cached) return cached;
  const map = /* @__PURE__ */ new Map();
  const list = ctx.client.provider?.list;
  try {
    const page = list ? await list({ directory }) : void 0;
    const raw = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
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
function displayModel(providers, model) {
  if (!model) return "?";
  const provider = model.providerID && providers.get(model.providerID) || model.providerID || "";
  const name = model.name ?? model.modelID ?? model.id ?? "?";
  return provider ? `${provider} / ${name}` : name;
}
function storedModelLabel(lang, model) {
  if (!model) return "";
  return model.variant ? `${model.name} \xB7 ${variantLabel(lang, model.variant)}` : model.name;
}
function matchesModelQuery(providers, model, query) {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  const haystack = [
    displayModel(providers, model),
    model.name,
    model.modelID,
    model.id,
    model.providerID,
    model.providerID ? providers.get(model.providerID) : void 0
  ].filter((part) => typeof part === "string").join(" ").toLowerCase();
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}
async function sendTaskSetup(ctx, messageId) {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  const agent = draft.agent ?? t(lang, "taskAgentDefault");
  const project = draft.directory ? { directory: draft.directory } : await resolveProject(ctx, draft.alias);
  const providers = await providersFor(ctx, project?.directory);
  const model = draft.model ? displayModel(providers, draft.model) : t(lang, "taskAgentDefault");
  const effort = variantLabel(lang, draft.model?.variant);
  const text2 = [
    t(lang, "taskAskText", { project: `<b>${escapeHtml(draft.project ?? draft.alias)}</b>` }),
    "",
    t(lang, "taskAgent", { agent: escapeHtml(agent) }),
    t(lang, "taskModel", { model: escapeHtml(model) }),
    t(lang, "taskEffort", { effort: escapeHtml(effort) }),
    "",
    t(lang, "taskSetupHint")
  ].join("\n");
  const rows = [
    [
      { text: `\u{1F916} ${t(lang, "taskAgent").split(":")[0]}`.slice(0, 30), callback_data: "tsa" },
      { text: `\u{1F9E0} ${t(lang, "taskModel").split(":")[0]}`.slice(0, 30), callback_data: "tsm" }
    ],
    [
      { text: t(lang, "taskEffortButton").slice(0, 30), callback_data: "tse" },
      {
        text: `${draft.askWhen ? "\u2705 " : ""}${t(lang, "scheduleButton")}`,
        callback_data: "tsw"
      }
    ],
    [{ text: t(lang, "cancelButton"), callback_data: "cancel" }]
  ];
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendAgentPicker(ctx) {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  const project = await resolveProject(ctx, draft.alias);
  if (!ctx.taskAgents) {
    const list = ctx.client.agent?.list;
    try {
      const page = list ? await list({ directory: project?.directory }) : void 0;
      const items = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
      ctx.taskAgents = items.filter(
        (agent) => typeof agent?.id === "string" && !agent.hidden && agent.mode !== "subagent"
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
  const rows = [
    [{ text: `\u2705 ${t(lang, "taskAgentDefault")}`, callback_data: "ta:def" }]
  ];
  for (let i = 0; i < Math.min(agents.length, 8); i++) {
    const agent = agents[i];
    rows.push([
      {
        text: `${draft.agent === agent.id ? "\u2705 " : ""}${agent.name ?? agent.id}`.slice(0, 40),
        callback_data: `ta:${i}`
      }
    ]);
  }
  rows.push([{ text: "\u21A9\uFE0E", callback_data: "tsb" }]);
  await ctx.telegram.sendMessage(t(lang, "taskAgentPick"), { buttons: rows });
}
async function sendModelPicker(ctx, page = 0, query) {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  if (query !== void 0) ctx.taskModelQuery = query.trim();
  const filter = (ctx.taskModelQuery ?? "").trim();
  const project = draft.directory ? { directory: draft.directory } : await resolveProject(ctx, draft.alias);
  if (!ctx.taskModels) {
    const list = ctx.client.model?.list;
    try {
      const result = list ? await list({ directory: project?.directory, type: "chat" }) : void 0;
      const items = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
      ctx.taskModels = items.filter(
        (model) => typeof model?.modelID === "string" && typeof model?.providerID === "string" && model.enabled !== false && (model.type === void 0 || model.type === "chat")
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
  const entries = [];
  models.forEach((model, index) => {
    if (matchesModelQuery(providers, model, filter)) entries.push({ model, index });
  });
  const searchRow = [
    { text: t(lang, "modelSearchButton").slice(0, 30), callback_data: "tms" }
  ];
  if (filter) {
    searchRow.push({ text: t(lang, "modelSearchClear").slice(0, 30), callback_data: "tmq" });
  }
  if (entries.length === 0) {
    const emptyRows = [
      searchRow,
      [{ text: "\u21A9\uFE0E", callback_data: "tsb" }]
    ];
    await ctx.telegram.sendMessage(
      [
        t(lang, "taskModelPick"),
        t(lang, "modelSearchActive", { query: `<code>${escapeHtml(truncate(filter, 60))}</code>` }),
        t(lang, "modelSearchEmpty")
      ].join("\n"),
      { buttons: emptyRows }
    );
    return;
  }
  const size = 6;
  const pages = Math.max(1, Math.ceil(entries.length / size));
  const current = Math.max(0, Math.min(page, pages - 1));
  ctx.taskModelPage = current;
  const rows = [
    searchRow,
    [{ text: `\u2705 ${t(lang, "taskAgentDefault")}`, callback_data: "tm:def" }]
  ];
  for (let pos = current * size; pos < Math.min(entries.length, (current + 1) * size); pos++) {
    const { model, index } = entries[pos];
    const active = draft.model?.id === model.modelID && draft.model?.providerID === model.providerID;
    rows.push([
      {
        text: `${active ? "\u2705 " : ""}${displayModel(providers, model)}`.slice(0, 40),
        callback_data: `tm:${index}`
      }
    ]);
  }
  const nav = [];
  if (current > 0) nav.push({ text: "\u25C0", callback_data: `tmp:${current - 1}` });
  nav.push({ text: t(lang, "taskModelPage", { page: current + 1, pages }), callback_data: "tmp:noop" });
  if (current < pages - 1) nav.push({ text: "\u25B6", callback_data: `tmp:${current + 1}` });
  rows.push(nav);
  rows.push([{ text: "\u21A9\uFE0E", callback_data: "tsb" }]);
  const text2 = [
    t(lang, "taskModelPick"),
    ...filter ? [
      t(lang, "modelSearchActive", {
        query: `<code>${escapeHtml(truncate(filter, 60))}</code>`
      })
    ] : []
  ].join("\n");
  await ctx.telegram.sendMessage(text2, { buttons: rows });
}
function selectedTaskModel(ctx) {
  const chosen = ctx.taskDraft?.model;
  if (!chosen) return void 0;
  return (ctx.taskModels ?? []).find(
    (model) => model.modelID === chosen.id && model.providerID === chosen.providerID
  );
}
async function sendTaskEffortPicker(ctx) {
  const lang = ctx.config.language;
  const draft = ctx.taskDraft;
  if (!draft) return;
  const model = selectedTaskModel(ctx);
  const variants = modelVariantIds(model);
  if (!model?.modelID || !model.providerID || variants.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "effortUnavailable"));
    return;
  }
  const project = draft.directory ? { directory: draft.directory } : await resolveProject(ctx, draft.alias);
  const providers = await providersFor(ctx, project?.directory);
  const currentVariant = draft.model?.variant;
  const rows = [
    [
      {
        text: `${currentVariant ? "" : "\u2705 "}${t(lang, "effortDefault")}`.slice(0, 40),
        callback_data: "te:def"
      }
    ]
  ];
  variants.forEach((variant, index) => {
    rows.push([
      {
        text: `${currentVariant === variant ? "\u2705 " : ""}${variantLabel(lang, variant)}`.slice(0, 40),
        callback_data: `te:${index}`
      }
    ]);
  });
  rows.push([{ text: "\u21A9\uFE0E", callback_data: "tsb" }]);
  await ctx.telegram.sendMessage(
    [t(lang, "effortPick"), `<i>${escapeHtml(displayModel(providers, model))}</i>`].join("\n"),
    { buttons: rows }
  );
}
async function sendSchedulePicker(ctx) {
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage(t(lang, "scheduleAsk"), {
    buttons: [
      [
        { text: t(lang, "schedule1h"), callback_data: "sch:1h" },
        { text: t(lang, "schedule3h"), callback_data: "sch:3h" }
      ],
      [
        { text: t(lang, "scheduleTomorrow"), callback_data: "sch:tomorrow" },
        { text: t(lang, "scheduleNow"), callback_data: "sch:now" }
      ],
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }]
    ]
  });
}
async function sendDiff(ctx, sessionID, page) {
  const lang = ctx.config.language;
  const files = await sessionDiff(ctx, sessionID);
  if (files.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "diffEmpty"));
    return;
  }
  const index = Math.max(0, Math.min(page, files.length - 1));
  const file = files[index];
  const header2 = [
    `<b>${escapeHtml(t(lang, "diffHeader", {
      files: String(files.length),
      additions: String(file.additions ?? 0),
      deletions: String(file.deletions ?? 0)
    }))}</b>`,
    `<b>${escapeHtml(file.file)}</b>`
  ].join("\n");
  const patch = truncateHtml(
    `<pre>${escapeHtml(file.patch ?? "")}</pre>`,
    Math.max(500, ctx.config.maxMessageChars - header2.length - 120)
  );
  const note = t(lang, "diffPageNote", {
    from: String(index + 1),
    to: String(index + 1),
    total: String(files.length)
  });
  const rows = [];
  if (index > 0) rows.push([{ text: "\u25C0", callback_data: `diff:${sessionID}:${index - 1}` }]);
  if (index < files.length - 1) {
    rows.push([{ text: "\u25B6", callback_data: `diff:${sessionID}:${index + 1}` }]);
  }
  rows.push([
    { text: t(lang, "fileButton"), callback_data: `sfile:${sessionID}:${index}` },
    { text: t(lang, "patchButton"), callback_data: `pat:${sessionID}` }
  ]);
  await ctx.telegram.sendMessage([header2, patch, `<i>${escapeHtml(note)}</i>`].join("\n\n"), {
    buttons: rows.length > 0 ? rows : void 0
  });
}
async function sendAbortConfirm(ctx) {
  const lang = ctx.config.language;
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : void 0;
  const listed = await listAllSessions(ctx);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const inScope = (item) => scope === void 0 || dirKey(item.location?.directory ?? item.directory ?? "") === scope;
  const byRecent = (a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0);
  const session = listed.filter(
    (item) => typeof item.id === "string" && !item.parentID && view.running.has(item.id)
  ).filter(inScope).sort(byRecent)[0] ?? view.orphans.filter(inScope).sort(byRecent)[0];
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
        [{ text: t(lang, "cancelButton"), callback_data: "cancel" }]
      ]
    }
  );
}
function menuHubButtons(ctx) {
  const lang = ctx.config.language;
  const actions = [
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
    [t(lang, "menuHelp"), "help"]
  ];
  const rows = [];
  for (let i = 0; i < actions.length; i += 3) {
    rows.push(
      actions.slice(i, i + 3).map(([label, action]) => ({
        text: label.slice(0, 30),
        callback_data: `m:${action}`
      }))
    );
  }
  return rows;
}
async function sendControlPanel(ctx, text2) {
  const lang = ctx.config.language;
  let body = text2;
  if (body === void 0) {
    const project = ctx.activeProject?.label ?? t(lang, "projectAll");
    let running = 0;
    let subagents = 0;
    try {
      const [sessions, active] = await Promise.all([
        withSoftTimeout(listAllSessions(ctx), 1e3),
        withSoftTimeout(activeSessionIDs(ctx), 1e3)
      ]);
      if (sessions && active) {
        const view = runningSessionView(sessions, active);
        const known = new Map(sessions.map((session) => [session.id, session]));
        for (const id of view.running) {
          const session = known.get(id);
          if (session?.parentID && known.has(session.parentID)) subagents++;
          else running++;
        }
      }
    } catch {
    }
    body = [
      t(lang, "menuTitle"),
      t(lang, "menuSummary", {
        project: `<b>${escapeHtml(project)}</b>`,
        running: `<b>${running}</b>${subagents > 0 ? ` \xB7 \u{1F33F}${subagents}` : ""}`
      })
    ].join("\n");
  }
  await ctx.telegram.sendMessage(body, {
    keyboard: controlKeyboard(ctx),
    buttons: menuHubButtons(ctx)
  });
}
function splitTaskArgs(rest) {
  const quoted = /^(?:"([^"]+)"|'([^']+)')\s+([\s\S]+)$/.exec(rest);
  if (quoted) {
    return { alias: quoted[1] ?? quoted[2], text: quoted[3].trim() };
  }
  const plain = /^(\S+)\s+([\s\S]+)$/.exec(rest);
  return plain ? { alias: plain[1], text: plain[2].trim() } : void 0;
}
async function createTask(ctx, spec) {
  const lang = ctx.config.language;
  const session = ctx.client.session;
  if (!session?.create || !session.prompt) {
    throw new Error("session.create/session.prompt is not available on this host");
  }
  const created = await session.create({
    title: truncateTitle(spec.text || (spec.files?.[0]?.name ?? "file")),
    location: { directory: spec.project.directory },
    ...spec.agent ? { agent: spec.agent } : {}
  });
  const info = created?.data ?? created;
  const sessionID = info?.id;
  if (!sessionID) throw new Error("session.create returned no session id");
  if (spec.model && session.switchModel) {
    await session.switchModel({
      sessionID,
      model: {
        id: spec.model.id,
        providerID: spec.model.providerID,
        ...spec.model.variant ? { variant: spec.model.variant } : {}
      }
    });
  }
  await session.prompt({
    sessionID,
    text: spec.text || t(lang, "attachOnlyPrompt"),
    ...spec.files && spec.files.length > 0 ? { files: spec.files } : {}
  });
  await confirmTaskCreated(ctx, {
    sessionID,
    alias: spec.alias ?? spec.project.label,
    project: spec.project.label,
    directory: spec.project.directory,
    text: spec.text,
    agent: spec.agent,
    model: spec.model
  });
  return sessionID;
}
async function sendTask(ctx, rest) {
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
  const { alias, text: text2 } = args;
  const project = await resolveProject(ctx, alias);
  if (!project) {
    await ctx.telegram.sendMessage(
      t(lang, "taskUnknown", { project: escapeHtml(alias), list: projectsHint(ctx, projects) })
    );
    return;
  }
  if (text2 === "") {
    await ctx.telegram.sendMessage(t(lang, "taskNoText"));
    return;
  }
  await createTask(ctx, { alias, project, text: text2 });
}
async function sendTaskFromDraft(ctx, text2) {
  const draft = ctx.taskDraft;
  if (!draft) return;
  const project = draft.directory ? { directory: draft.directory, label: draft.project ?? draft.alias } : await resolveProject(ctx, draft.alias) ?? {
    directory: ctx.root,
    label: draft.project ?? draft.alias
  };
  ctx.taskDraft = void 0;
  if (draft.askWhen) {
    ctx.scheduleDraft = {
      alias: draft.alias,
      project: project.label,
      directory: project.directory,
      text: text2,
      agent: draft.agent,
      model: draft.model,
      at: Date.now()
    };
    await sendSchedulePicker(ctx);
    return;
  }
  await createTask(ctx, {
    alias: draft.alias,
    project,
    text: text2,
    agent: draft.agent,
    model: draft.model
  });
}
function sessionElapsed(lang, session, now) {
  const busy = session.time?.busy ?? session.time?.updated ?? now;
  const idle = session.time?.idle ?? 0;
  return formatElapsed((idle > busy ? idle : now) - busy, lang);
}
function runningChildLine(ctx, child, now, orphan) {
  const lang = ctx.config.language;
  return t(lang, orphan ? "runningOrphanLine" : "runningChildLine", {
    title: `<b>${escapeHtml(truncate(child.title ?? child.id, 60))}</b>`,
    agent: escapeHtml(child.agent ?? "\u2014"),
    project: escapeHtml(
      projectLabel(child.location?.directory ?? child.directory ?? ctx.root)
    ),
    elapsed: sessionElapsed(lang, child, now),
    cost: formatCost(child.cost ?? 0)
  });
}
async function renderRunning(ctx) {
  const lang = ctx.config.language;
  const now = Date.now();
  const listed = await listAllSessions(ctx);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const sessions = listed.filter(
    (session) => typeof session.id === "string" && !session.parentID && view.running.has(session.id)
  ).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0)).slice(0, 6);
  const orphans = view.orphans.filter((session) => typeof session.id === "string").sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0)).slice(0, 4);
  if (sessions.length === 0 && orphans.length === 0) return void 0;
  const lines = [`<b>${t(lang, "runningTitle")}</b>`];
  const buttons = [];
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
        cost: formatCost(session.cost ?? 0)
      })
    );
    buttons.push([
      { text: `\u23F9 ${truncate(title, 24)}`, callback_data: `abort:${session.id}`.slice(0, 64) }
    ]);
    const children = (view.children.get(session.id) ?? []).filter((child) => typeof child.id === "string").sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0)).slice(0, 3);
    for (const child of children) {
      if (child.title) ctx.sessionTitles.set(child.id, child.title);
      lines.push(runningChildLine(ctx, child, now, false));
      buttons.push([
        {
          text: `\u{1F33F} ${truncate(child.title ?? child.id, 30)}`,
          callback_data: `sub:${child.id}`.slice(0, 64)
        }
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
          text: `\u{1F33F} ${truncate(child.title ?? child.id, 30)}`,
          callback_data: `sub:${child.id}`.slice(0, 64)
        }
      ]);
    }
  }
  lines.push("", t(lang, "runningHint"));
  buttons.push([
    { text: t(lang, "refreshButton"), callback_data: "runlist" },
    menuButton(lang)
  ]);
  return {
    text: truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
    buttons
  };
}
async function sendRunning(ctx) {
  const view = await renderRunning(ctx);
  if (!view) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "runningEmpty"), {
      buttons: [navRow(ctx)]
    });
    return;
  }
  await ctx.telegram.sendMessage(view.text, { buttons: view.buttons });
}
async function refreshRunning(ctx, messageId) {
  const view = await renderRunning(ctx);
  if (!view) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "runningEmpty"), {
      buttons: [navRow(ctx)]
    });
    return;
  }
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, view.text, { buttons: view.buttons });
  }
}
function renderAnswerPage(lang, title, pages, page) {
  const total = pages.length;
  const head = t(lang, "lastHeader", { session: escapeHtml(truncate(title, 80)) });
  const label = total > 1 ? `
<i>${t(lang, "answerPageLabel", { page: String(page + 1), total: String(total) })}</i>` : "";
  const body = pages[page] ?? "";
  const collapsed = total === 1 && body.length > 1200 && !body.includes("<pre>") && !body.includes("<blockquote");
  const framed = collapsed ? `<blockquote expandable>${body}</blockquote>` : body;
  return `${head}${label}

${framed}`;
}
function entityParseError(error) {
  return error instanceof TelegramError && /parse entities|unsupported start tag|unmatched end tag|unclosed|can't find end tag/i.test(
    error.message
  );
}
async function sendAnswerMessage(ctx, html, buttons) {
  try {
    return await ctx.telegram.sendMessage(html, { buttons });
  } catch (error) {
    if (!entityParseError(error)) throw error;
    ctx.logError(`answer HTML rejected, sending plain text: ${String(error)}`);
    return ctx.telegram.sendMessage(htmlToPlain(html), { buttons, plain: true });
  }
}
async function editAnswerMessage(ctx, messageId, html, buttons) {
  try {
    await ctx.telegram.editMessageText(messageId, html, { buttons });
  } catch (error) {
    if (!entityParseError(error)) throw error;
    ctx.logError(`answer HTML rejected on edit, sending plain text: ${String(error)}`);
    await ctx.telegram.editMessageText(messageId, htmlToPlain(html), { buttons, plain: true });
  }
}
function answerPageButtons(lang, page, total, sessionID, options = {}) {
  const rows = [];
  if (total > 1) {
    const nav = [];
    if (page > 0) nav.push({ text: t(lang, "answerPrev"), callback_data: "ap:prev" });
    if (page < total - 1) nav.push({ text: t(lang, "answerNext"), callback_data: "ap:next" });
    if (nav.length > 0) rows.push(nav);
  }
  rows.push([
    { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
    { text: t(lang, "backToSessions"), callback_data: "slist" }
  ]);
  const extra = [
    { text: t(lang, "answerFileButton"), callback_data: `af:${sessionID}` }
  ];
  if (options.speak === true) {
    extra.push({ text: t(lang, "speakButton"), callback_data: `speak:${sessionID}` });
  }
  rows.push(extra);
  return rows;
}
async function sessionCardData(ctx, sessionID) {
  const listed = await listAllSessions(ctx);
  const known = listed.find((session) => session.id === sessionID);
  const title = known?.title ?? ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title ?? sessionID;
  if (known?.title) ctx.sessionTitles.set(sessionID, known.title);
  return {
    title,
    directory: known?.location?.directory ?? known?.directory ?? ctx.sessionDirs.get(sessionID),
    cost: known?.cost ?? 0,
    archived: known?.archived === true,
    known,
    children: listed.filter((session) => session.parentID === sessionID)
  };
}
async function sendSessionCard(ctx, sessionID, messageId) {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const directory = data.directory;
  const muteKeys = [
    sessionMuteKey(sessionID),
    ...directory ? [projectMuteKey(dirKey(directory))] : []
  ];
  const mutedUntil = mutedBy(ctx.lockDir, muteKeys);
  const lines = [
    t(lang, "sessionCard", {
      session: `<b>${escapeHtml(truncate(data.title, 80))}</b>`,
      project: escapeHtml(projectLabel(directory ?? ctx.root)),
      cost: formatCost(data.cost),
      id: `<code>${escapeHtml(sessionID)}</code>`
    })
  ];
  if (data.archived) lines.push(t(lang, "archivedLabel"));
  if (mutedUntil !== void 0) {
    lines.push(t(lang, "cardMuted", { until: escapeHtml(formatMuteUntil(mutedUntil, lang)) }));
  }
  const rows = [
    [
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
      { text: t(lang, "menuLast"), callback_data: `last:${sessionID}` }
    ],
    ...data.children.length > 0 ? [
      [
        {
          text: t(lang, "subagentsButton", { count: String(data.children.length) }),
          callback_data: `subl:${sessionID}`.slice(0, 64)
        }
      ]
    ] : [],
    [
      { text: t(lang, "renameButton"), callback_data: `sxr:${sessionID}` },
      {
        text: t(lang, data.archived ? "unarchiveButton" : "archiveButton"),
        callback_data: `sxa:${sessionID}`
      }
    ],
    [
      { text: t(lang, "compactButton"), callback_data: `sxc:${sessionID}` },
      { text: t(lang, "forkButton"), callback_data: `sxf:${sessionID}` }
    ],
    [
      { text: t(lang, "undoButton"), callback_data: `sxu:${sessionID}` },
      { text: t(lang, "deleteButton"), callback_data: `sxd:${sessionID}` }
    ],
    [
      { text: t(lang, "mute1h"), callback_data: `sxm:${sessionID}:1h` },
      { text: t(lang, "mute3h"), callback_data: `sxm:${sessionID}:3h` }
    ],
    [
      { text: t(lang, "muteMorning"), callback_data: `sxm:${sessionID}:am` },
      { text: t(lang, "muteProjectButton"), callback_data: `sxp:${sessionID}` }
    ]
  ];
  if (mutedUntil !== void 0) {
    rows.push([{ text: t(lang, "unmuteButton"), callback_data: `sxn:${sessionID}` }]);
  }
  rows.push([{ text: t(lang, "sessionControls"), callback_data: `sxctl:${sessionID}` }]);
  rows.push([{ text: t(lang, "backToSessions"), callback_data: "slist" }, menuButton(lang)]);
  const text2 = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    try {
      await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
    } catch {
      const sent = await ctx.telegram.sendMessage(text2, { buttons: rows });
      rememberReplyTarget(ctx, sent, sessionID);
    }
  } else {
    const sent = await ctx.telegram.sendMessage(text2, { buttons: rows });
    rememberReplyTarget(ctx, sent, sessionID);
  }
}
async function sendSubagentCard(ctx, sessionID, messageId) {
  const lang = ctx.config.language;
  const listed = await listAllSessions(ctx);
  const known = listed.find((session) => session.id === sessionID);
  const title = known?.title ?? ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title ?? sessionID;
  if (!known) {
    const text3 = t(lang, "subagentGone");
    const buttons = [
      [{ text: t(lang, "runningTitle"), callback_data: "runlist" }]
    ];
    if (messageId !== void 0) {
      try {
        await ctx.telegram.editMessageText(messageId, text3, { buttons });
      } catch {
        await ctx.telegram.sendMessage(text3, { buttons });
      }
    } else {
      await ctx.telegram.sendMessage(text3, { buttons });
    }
    return;
  }
  if (known.title) ctx.sessionTitles.set(sessionID, known.title);
  const parentID = known.parentID;
  const parent = (parentID ? listed.find((session) => session.id === parentID) : void 0) ?? (parentID ? { id: parentID, title: ctx.sessionTitles.get(parentID) ?? parentID } : void 0);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const active = view.running.has(sessionID);
  const started = known.time?.busy ?? known.time?.updated ?? Date.now();
  const status = active ? t(lang, "subagentRunning", {
    elapsed: formatElapsed(Date.now() - started, lang)
  }) : known.outcome === "succeeded" || known.time?.idle ? t(lang, "subagentDone") : known.outcome === "interrupted" ? t(lang, "subagentStopped") : t(lang, "subagentDone");
  const model = known.model ? [known.model.providerID, known.model.id].filter(Boolean).join("/") : void 0;
  const lines = [
    `<b>${t(lang, "subagentCardTitle")}</b>`,
    `<b>${escapeHtml(truncate(title, 80))}</b>`,
    parent ? t(lang, "subagentParent", {
      parent: `<b>${escapeHtml(truncate(parent.title ?? parent.id, 60))}</b>`
    }) : "",
    t(lang, "subagentAgent", { agent: escapeHtml(known.agent ?? "\u2014") }),
    model ? t(lang, "subagentModel", { model: `<code>${escapeHtml(model)}</code>` }) : "",
    t(lang, "subagentStatus", { status }),
    t(lang, "subagentCost", {
      cost: formatCost(known.cost ?? 0),
      input: compactTokens(known.tokens?.input ?? 0),
      output: compactTokens(known.tokens?.output ?? 0)
    })
  ].filter((line) => line !== "");
  const parentKnown = parentID !== void 0 && listed.some((session) => session.id === parentID);
  const rows = [
    [
      { text: t(lang, "subagentAnswer"), callback_data: `last:${sessionID}`.slice(0, 64) },
      {
        text: t(lang, active ? "subagentAbort" : "refreshButton"),
        callback_data: (active ? `abort:${sessionID}` : `sub:${sessionID}`).slice(0, 64)
      }
    ],
    [
      {
        text: t(lang, parentKnown ? "subagentBack" : "subagentBackList"),
        callback_data: (parentKnown ? `subp:${parentID}` : "runlist").slice(0, 64)
      },
      ...active ? [{ text: t(lang, "refreshButton"), callback_data: `sub:${sessionID}`.slice(0, 64) }] : []
    ]
  ];
  const text2 = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    try {
      await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
    } catch {
      const sent = await ctx.telegram.sendMessage(text2, { buttons: rows });
      rememberReplyTarget(ctx, sent, parentID ?? sessionID);
    }
  } else {
    const sent = await ctx.telegram.sendMessage(text2, { buttons: rows });
    rememberReplyTarget(ctx, sent, parentID ?? sessionID);
  }
}
async function sendSubagentList(ctx, parentID, messageId) {
  const lang = ctx.config.language;
  const listed = await listAllSessions(ctx);
  const parent = listed.find((session) => session.id === parentID);
  const parentTitle = parent?.title ?? ctx.sessionTitles.get(parentID) ?? (await sessionInfo(ctx, parentID))?.title ?? parentID;
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const now = Date.now();
  const children = listed.filter((session) => session.parentID === parentID && typeof session.id === "string").sort(
    (a, b) => Number(view.running.has(b.id)) - Number(view.running.has(a.id)) || (b.time?.updated ?? 0) - (a.time?.updated ?? 0)
  ).slice(0, 8);
  const lines = [
    `<b>${t(lang, "subagentsHeader")}</b>`,
    `<b>${escapeHtml(truncate(parentTitle, 80))}</b>`
  ];
  const buttons = [];
  for (const child of children) {
    if (child.title) ctx.sessionTitles.set(child.id, child.title);
    const running = view.running.has(child.id);
    const marker = running ? "\u25B6" : child.outcome === "succeeded" ? "\u2705" : "\u2022";
    lines.push(
      `${marker} ${escapeHtml(truncate(child.title ?? child.id, 70))} \xB7 ${escapeHtml(child.agent ?? "\u2014")} \xB7 ${sessionElapsed(lang, child, now)} \xB7 ${formatCost(child.cost ?? 0)}`
    );
    buttons.push([
      {
        text: `\u{1F33F} ${truncate(child.title ?? child.id, 30)}`,
        callback_data: `sub:${child.id}`.slice(0, 64)
      }
    ]);
  }
  if (children.length === 0) lines.push("", t(lang, "subagentsEmpty"));
  buttons.push([
    {
      text: t(lang, "subagentBack"),
      callback_data: `subp:${parentID}`.slice(0, 64)
    },
    {
      text: t(lang, "refreshButton"),
      callback_data: `subl:${parentID}`.slice(0, 64)
    }
  ]);
  const text2 = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    try {
      await ctx.telegram.editMessageText(messageId, text2, { buttons });
    } catch {
      await ctx.telegram.sendMessage(text2, { buttons });
    }
  } else {
    await ctx.telegram.sendMessage(text2, { buttons });
  }
}
function muteExpiry(code, now = Date.now()) {
  if (code === "1h") return now + 36e5;
  if (code === "3h") return now + 3 * 36e5;
  if (code === "am") {
    const date = new Date(now);
    date.setDate(date.getDate() + 1);
    date.setHours(9, 0, 0, 0);
    return date.getTime();
  }
  return void 0;
}
async function sendSessionLast(ctx, sessionID, title) {
  const lang = ctx.config.language;
  const known = title ?? ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title;
  const shown = known ?? sessionID;
  if (known) ctx.sessionTitles.set(sessionID, known);
  const text2 = await lastAssistantText(ctx, sessionID);
  if (!text2) {
    await ctx.telegram.sendMessage(t(lang, "lastEmpty"), {
      buttons: [
        [
          { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
          { text: t(lang, "backToSessions"), callback_data: "slist" }
        ]
      ]
    });
    return;
  }
  const pages = paginateBlocks(
    markdownToBlocks(text2, { language: lang }),
    Math.max(1200, Math.min(3600, ctx.config.maxMessageChars - 300))
  );
  const messageId = await sendAnswerMessage(
    ctx,
    renderAnswerPage(lang, shown, pages, 0),
    answerPageButtons(lang, 0, pages.length, sessionID, { speak: canSpeak(ctx) })
  );
  if (messageId !== void 0) {
    ctx.answerPages.set(messageId, { pages, page: 0, title: shown, sessionID, source: text2 });
    while (ctx.answerPages.size > 200) {
      const oldest = ctx.answerPages.keys().next().value;
      if (oldest === void 0) break;
      ctx.answerPages.delete(oldest);
    }
  }
  rememberReplyTarget(ctx, messageId, sessionID);
}
async function turnAnswerPage(ctx, messageId, direction) {
  if (messageId === void 0) return false;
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
      speak: canSpeak(ctx)
    })
  );
  return true;
}
async function sendLast(ctx, rest) {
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
  const sessions = listed.filter((session) => typeof session.id === "string" && !session.parentID).filter(
    (session) => !project || dirKey(session.location?.directory ?? session.directory ?? "") === dirKey(project.directory)
  ).sort(
    (a, b) => Number(isRunning(b, active)) - Number(isRunning(a, active)) || (b.time?.updated ?? 0) - (a.time?.updated ?? 0)
  ).slice(0, 6);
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
      `${isRunning(session, active) ? "\u25B6" : "\u2022"} <b>${index + 1}.</b> ${escapeHtml(
        truncate(session.title ?? session.id, 90)
      )}` + (time ? ` <i>${escapeHtml(time)}</i>` : "")
    );
    return [
      {
        text: `\u{1F4C4} ${isRunning(session, active) ? "\u25B6 " : ""}${title}`,
        callback_data: `last:${session.id}`
      }
    ];
  });
  buttons.push([menuButton(lang)]);
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons
  });
}
async function sendAbort(ctx, rest) {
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
  const byRecent = (a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0);
  const session = (project ? activeSession(sessions, project.directory, view.running) : sessions.filter(
    (item) => typeof item.id === "string" && !item.parentID && view.running.has(item.id)
  ).sort(byRecent)[0]) ?? (project ? view.orphans.filter(
    (item) => dirKey(item.location?.directory ?? item.directory ?? "") === dirKey(project.directory)
  ).sort(byRecent)[0] : view.orphans.sort(byRecent)[0]);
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
function sessionTime(ctx, updated) {
  if (!updated) return "";
  const locale = {
    en: "en-GB",
    it: "it-IT",
    ru: "ru-RU",
    zh: "zh-CN"
  };
  try {
    return new Date(updated).toLocaleString(locale[ctx.config.language] ?? "en-GB", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return new Date(updated).toISOString().slice(0, 16).replace("T", " ");
  }
}
function isRunning(session, active) {
  return active?.has(session.id) === true || (session.time?.busy ?? 0) > (session.time?.idle ?? 0);
}
function runningIDs(sessions, active) {
  return runningSessionView(sessions, active).running;
}
async function titleOf(ctx, sessionID) {
  const cached = ctx.sessionTitles.get(sessionID);
  if (cached) return cached;
  const info = await sessionInfo(ctx, sessionID);
  return info?.title ?? sessionID;
}
async function promptSession(ctx, sessionID, title, text2, files) {
  const prompt = ctx.client.session?.prompt;
  if (!prompt) throw new Error("session.prompt is not available on this host");
  await maybeAutoCompact(ctx, sessionID);
  await prompt({
    sessionID,
    text: text2,
    delivery: deliveryMode(ctx),
    ...files && files.length > 0 ? { files } : {}
  });
  await ctx.telegram.sendMessage(
    t(ctx.config.language, "replySent", {
      session: `<b>${escapeHtml(truncate(title, 80))}</b>`
    })
  );
}
async function maybeAutoCompact(ctx, sessionID) {
  const percent = ctx.config.context.autoCompactPercent;
  if (percent <= 0) return;
  const compact3 = ctx.client.session?.compact;
  if (!compact3) return;
  const [estimate, limit] = await Promise.all([
    estimateContext(ctx, sessionID),
    modelContextLimit(ctx, sessionID)
  ]);
  if (!estimate || !limit || estimate.messages < 3) return;
  if (estimate.tokens * 100 < limit * percent) return;
  try {
    await compact3({ sessionID });
    ctx.log(
      `auto-compacted ${sessionID}: ~${estimate.tokens} of ${limit} tokens (${percent}%)`
    );
  } catch (error) {
    ctx.logError(`auto-compact failed: ${String(error)}`);
  }
}
function autoCompactValue(ctx) {
  const percent = ctx.config.context.autoCompactPercent;
  return percent > 0 ? `${percent}%` : t(ctx.config.language, "contextOff");
}
async function modelsFor(ctx, directory) {
  const key = directory ?? "";
  ctx.controlModels ??= /* @__PURE__ */ new Map();
  const cached = ctx.controlModels.get(key);
  if (cached) return cached;
  const list = ctx.client.model?.list;
  let items = [];
  try {
    const page = list ? await list({ directory, type: "chat" }) : void 0;
    const raw = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    items = raw.filter(
      (model) => typeof model?.modelID === "string" && typeof model?.providerID === "string" && model.enabled !== false && (model.type === void 0 || model.type === "chat")
    );
  } catch (error) {
    ctx.logError(`model.list failed: ${String(error)}`);
  }
  ctx.controlModels.set(key, items);
  return items;
}
async function agentsFor(ctx, directory) {
  const key = directory ?? "";
  ctx.controlAgents ??= /* @__PURE__ */ new Map();
  const cached = ctx.controlAgents.get(key);
  if (cached) return cached;
  const list = ctx.client.agent?.list;
  let items = [];
  try {
    const page = list ? await list({ directory }) : void 0;
    const raw = Array.isArray(page) ? page : Array.isArray(page?.data) ? page.data : [];
    items = raw.filter(
      (agent) => typeof agent?.id === "string" && !agent.hidden && agent.mode !== "subagent"
    );
  } catch (error) {
    ctx.logError(`agent.list failed: ${String(error)}`);
  }
  ctx.controlAgents.set(key, items);
  return items;
}
async function controlsBody(ctx, sessionID) {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  let known = data.known;
  if (!known) {
    const get = ctx.client.session?.get;
    if (get) {
      try {
        known = await get({ sessionID });
      } catch {
      }
    }
  }
  const [estimate, limit, providers, models] = await Promise.all([
    estimateContext(ctx, sessionID),
    modelContextLimit(ctx, sessionID),
    providersFor(ctx, data.directory),
    modelsFor(ctx, data.directory)
  ]);
  const knownModel = known?.model;
  const modelInfo = knownModel ? models.find((model) => model.modelID === knownModel.id && model.providerID === knownModel.providerID) : void 0;
  const modelText = knownModel ? displayModel(providers, {
    providerID: knownModel.providerID,
    id: knownModel.id,
    name: modelInfo?.name ?? modelInfo?.modelID
  }) : "\u2014";
  const lines = [
    t(lang, "controlsTitle", { session: `<b>${escapeHtml(truncate(data.title, 80))}</b>` }),
    t(lang, "controlsModelLine", {
      model: escapeHtml(modelText)
    }),
    t(lang, "controlsEffortLine", {
      effort: escapeHtml(knownModel ? variantLabel(lang, knownModel.variant) : "\u2014")
    }),
    t(lang, "controlsAgentLine", {
      agent: escapeHtml(known?.agent ?? ctx.sessionAgents.get(sessionID) ?? "\u2014")
    })
  ];
  if (estimate && limit) {
    const percent = Math.max(1, Math.min(999, Math.round(estimate.tokens * 100 / limit)));
    lines.push(
      t(lang, "controlsContextLine", {
        used: compactTokens(estimate.tokens),
        limit: compactTokens(limit),
        percent: String(percent)
      })
    );
  } else if (estimate) {
    lines.push(
      t(lang, "controlsContextOnly", {
        used: compactTokens(estimate.tokens),
        messages: String(estimate.messages)
      })
    );
  } else {
    lines.push(t(lang, "controlsContextNone"));
  }
  lines.push(t(lang, "controlsAutoHint", { value: autoCompactValue(ctx) }));
  return {
    text: truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
    directory: data.directory,
    known
  };
}
async function sendSessionControls(ctx, sessionID, messageId) {
  const lang = ctx.config.language;
  const body = await controlsBody(ctx, sessionID);
  const rows = [
    [
      { text: t(lang, "controlsModelButton"), callback_data: `sxml:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsAgentButton"), callback_data: `sxag:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsEffortButton"), callback_data: `sxef:${sessionID}`.slice(0, 64) }
    ],
    [
      { text: t(lang, "controlsExportButton"), callback_data: `sxex:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsGitButton"), callback_data: `sxgi:${sessionID}`.slice(0, 64) }
    ],
    [
      { text: t(lang, "controlsFilesButton"), callback_data: `sxfb:${sessionID}`.slice(0, 64) },
      { text: t(lang, "compactButton"), callback_data: `sxc:${sessionID}`.slice(0, 64) }
    ],
    [
      { text: t(lang, "commandsButton"), callback_data: `cmdl:${sessionID}:0`.slice(0, 64) },
      { text: t(lang, "skillsButton"), callback_data: `skll:${sessionID}:0`.slice(0, 64) }
    ],
    [
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}`.slice(0, 64) },
      { text: t(lang, "backButton"), callback_data: `sx:${sessionID}`.slice(0, 64) }
    ],
    [menuButton(lang)]
  ];
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, body.text, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(body.text, { buttons: rows });
  }
}
async function sendSessionModelPicker(ctx, sessionID, page, messageId, query) {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const models = await modelsFor(ctx, data.directory);
  if (models.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "modelNone"), {
      buttons: [[{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}` }]]
    });
    return;
  }
  if (query !== void 0) {
    ctx.sessionModelQueries ??= /* @__PURE__ */ new Map();
    const trimmed = query.trim();
    if (trimmed) ctx.sessionModelQueries.set(sessionID, trimmed);
    else ctx.sessionModelQueries.delete(sessionID);
  }
  const filter = (ctx.sessionModelQueries?.get(sessionID) ?? "").trim();
  const providers = await providersFor(ctx, data.directory);
  const entries = [];
  models.forEach((model, index) => {
    if (matchesModelQuery(providers, model, filter)) entries.push({ model, index });
  });
  const searchRow = [
    { text: t(lang, "modelSearchButton").slice(0, 30), callback_data: `sms:${sessionID}`.slice(0, 64) }
  ];
  if (filter) {
    searchRow.push({
      text: t(lang, "modelSearchClear").slice(0, 30),
      callback_data: `smq:${sessionID}`.slice(0, 64)
    });
  }
  const backButton = {
    text: t(lang, "backButton"),
    callback_data: `sxctl:${sessionID}`.slice(0, 64)
  };
  if (entries.length === 0) {
    const emptyText = [
      `<b>${t(lang, "modelPickerTitle", { session: escapeHtml(truncate(data.title, 60)) })}</b>`,
      t(lang, "modelSearchActive", { query: `<code>${escapeHtml(truncate(filter, 60))}</code>` }),
      t(lang, "modelSearchEmpty")
    ].join("\n");
    const emptyRows = [searchRow, [backButton]];
    if (messageId !== void 0) {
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
  const rows = [searchRow];
  for (let pos = safePage * perPage; pos < Math.min(entries.length, (safePage + 1) * perPage); pos++) {
    const { model, index } = entries[pos];
    const active = current?.id === model.modelID && current?.providerID === model.providerID ? "\u2705 " : "";
    rows.push([
      {
        text: `${active}${displayModel(providers, model)}`.slice(0, 56),
        callback_data: `sxms:${sessionID}:${index}`.slice(0, 64)
      }
    ]);
  }
  if (pages > 1) {
    const nav = [];
    if (safePage > 0) {
      nav.push({
        text: "\u2039",
        callback_data: `sxml:${sessionID}:${safePage - 1}`.slice(0, 64)
      });
    }
    nav.push({ text: `${safePage + 1}/${pages}`, callback_data: `sxml:${sessionID}:${safePage}`.slice(0, 64) });
    if (safePage + 1 < pages) {
      nav.push({
        text: "\u203A",
        callback_data: `sxml:${sessionID}:${safePage + 1}`.slice(0, 64)
      });
    }
    rows.push(nav);
  }
  rows.push([backButton]);
  const text2 = [
    `<b>${t(lang, "modelPickerTitle", { session: escapeHtml(truncate(data.title, 60)) })}</b>`,
    ...filter ? [
      t(lang, "modelSearchActive", {
        query: `<code>${escapeHtml(truncate(filter, 60))}</code>`
      })
    ] : [],
    t(lang, "modelPickerHint")
  ].join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendSessionEffortPicker(ctx, sessionID, modelIndex, messageId) {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const models = await modelsFor(ctx, data.directory);
  const model = models[modelIndex];
  const variants = modelVariantIds(model);
  if (!model?.modelID || !model.providerID || variants.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "effortUnavailable"), {
      buttons: [
        [{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) }]
      ]
    });
    return;
  }
  const providers = await providersFor(ctx, data.directory);
  const current = data.known?.model;
  const sameModel = current?.id === model.modelID && current?.providerID === model.providerID;
  const currentVariant = sameModel ? current?.variant : void 0;
  const rows = [
    [
      {
        text: `${sameModel && !currentVariant ? "\u2705 " : ""}${t(lang, "effortDefault")}`.slice(0, 56),
        callback_data: `sxme:${sessionID}:${modelIndex}:def`.slice(0, 64)
      }
    ]
  ];
  variants.forEach((variant, index) => {
    rows.push([
      {
        text: `${sameModel && currentVariant === variant ? "\u2705 " : ""}${variantLabel(lang, variant)}`.slice(0, 56),
        callback_data: `sxme:${sessionID}:${modelIndex}:${index}`.slice(0, 64)
      }
    ]);
  });
  rows.push([
    { text: "\u21A9\uFE0E", callback_data: `sxml:${sessionID}`.slice(0, 64) }
  ]);
  const text2 = [
    `<b>${t(lang, "modelPickerTitle", { session: escapeHtml(truncate(data.title, 60)) })}</b>`,
    t(lang, "effortPick"),
    `<i>${escapeHtml(displayModel(providers, model))}</i>`
  ].join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendSessionAgentPicker(ctx, sessionID, messageId) {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const agents = await agentsFor(ctx, data.directory);
  if (agents.length === 0) {
    await ctx.telegram.sendMessage(t(lang, "agentNone"), {
      buttons: [[{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}` }]]
    });
    return;
  }
  const current = data.known?.agent ?? ctx.sessionAgents.get(sessionID);
  const rows = agents.slice(0, 12).map((agent, index) => [
    {
      text: `${current === agent.id ? "\u2705 " : ""}${agent.name ?? agent.id}`.slice(0, 56),
      callback_data: `sxas:${sessionID}:${index}`.slice(0, 64)
    }
  ]);
  rows.push([{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) }]);
  const text2 = `<b>${t(lang, "agentPickerTitle", {
    session: escapeHtml(truncate(data.title, 60))
  })}</b>`;
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function exportTranscript(ctx, sessionID) {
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
    Buffer.from(`${body}
`, "utf8"),
    `${sessionID}.md`,
    "text/markdown",
    t(lang, "exportCaption", { session: escapeHtml(truncate(title, 60)) })
  );
}
async function catalogTargetOf(ctx, rest) {
  const token = rest.trim().split(/\s+/)[0] ?? "";
  if (token !== "") {
    if (!/^ses_[A-Za-z0-9]+$/.test(token)) return void 0;
    try {
      const data = await sessionCardData(ctx, token);
      return { sessionID: token, title: data.title, directory: data.directory ?? ctx.root };
    } catch {
      return void 0;
    }
  }
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : void 0;
  const latest = (await listAllSessions(ctx)).filter((session) => typeof session.id === "string" && !session.parentID).filter(
    (session) => scope === void 0 || dirKey(session.location?.directory ?? session.directory ?? "") === scope
  ).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  if (!latest) return void 0;
  return {
    sessionID: latest.id,
    title: latest.title ?? latest.id,
    directory: latest.location?.directory ?? latest.directory ?? ctx.root
  };
}
async function loadCatalog(ctx, sessionID, directory) {
  const cached = ctx.catalog;
  if (cached && cached.sessionID === sessionID && cached.directory === directory && Date.now() - cached.at < 12e4) {
    return cached;
  }
  const pageOf = async (loader) => {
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
    pageOf(
      ctx.client.command?.list ? () => ctx.client.command.list({ directory }) : void 0
    ),
    pageOf(
      ctx.client.skill?.list ? () => ctx.client.skill.list({ directory }) : void 0
    )
  ]);
  const commands = commandsRaw.filter(
    (item) => typeof item?.name === "string" && item.name.trim() !== ""
  ).sort((a, b) => a.name.localeCompare(b.name));
  const skills = skillsRaw.filter(
    (item) => typeof item?.id === "string" && typeof item?.name === "string" && item.name.trim() !== ""
  ).sort((a, b) => a.name.localeCompare(b.name));
  ctx.catalog = { sessionID, directory, commands, skills, at: Date.now() };
  return { commands, skills };
}
async function sendCatalog(ctx, target, tab, page, messageId) {
  const lang = ctx.config.language;
  const { commands, skills } = await loadCatalog(ctx, target.sessionID, target.directory);
  const items = tab === "commands" ? commands.map((item) => ({ label: `/${item.name}`, desc: item.description })) : skills.map((item) => ({ label: `/${item.name}`, desc: item.description }));
  const perPage = 8;
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const visible = items.slice(safePage * perPage, safePage * perPage + perPage);
  const lines = [
    t(lang, tab === "commands" ? "commandsTitle" : "skillsTitle", {
      session: `<b>${escapeHtml(truncate(target.title, 60))}</b>`
    })
  ];
  if (items.length === 0) {
    lines.push(t(lang, tab === "commands" ? "commandsEmpty" : "skillsEmpty"));
  } else {
    lines.push(t(lang, tab === "commands" ? "commandsHint" : "skillsHint"), "");
    visible.forEach((item, offset) => {
      const index = safePage * perPage + offset;
      const desc = item.desc ? ` \u2014 ${escapeHtml(truncate(item.desc, 110))}` : "";
      lines.push(
        `<b>${index + 1}.</b> <code>${escapeHtml(item.label)}</code>${desc}`
      );
    });
  }
  const rows = visible.map((item, offset) => {
    const index = safePage * perPage + offset;
    return [
      {
        text: item.label.slice(0, 52),
        callback_data: `${tab === "commands" ? "cmdgo" : "sklgo"}:${target.sessionID}:${index}`.slice(0, 64)
      },
      {
        text: "\u2328\uFE0F",
        callback_data: `${tab === "commands" ? "cmda" : "sklarg"}:${target.sessionID}:${index}`.slice(0, 64)
      }
    ];
  });
  if (pages > 1) {
    const nav = [];
    if (safePage > 0) {
      nav.push({
        text: "\u2039",
        callback_data: `${tab === "commands" ? "cmdl" : "skll"}:${target.sessionID}:${safePage - 1}`.slice(0, 64)
      });
    }
    nav.push({
      text: `${safePage + 1}/${pages}`,
      callback_data: `${tab === "commands" ? "cmdl" : "skll"}:${target.sessionID}:${safePage}`.slice(0, 64)
    });
    if (safePage + 1 < pages) {
      nav.push({
        text: "\u203A",
        callback_data: `${tab === "commands" ? "cmdl" : "skll"}:${target.sessionID}:${safePage + 1}`.slice(0, 64)
      });
    }
    rows.push(nav);
  }
  rows.push([
    {
      text: t(lang, tab === "commands" ? "commandsTabSkills" : "commandsTabCommands"),
      callback_data: `${tab === "commands" ? "skll" : "cmdl"}:${target.sessionID}:0`.slice(0, 64)
    }
  ]);
  rows.push([
    { text: t(lang, "backButton"), callback_data: `sxctl:${target.sessionID}`.slice(0, 64) },
    menuButton(lang)
  ]);
  const text2 = lines.join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendCommandCatalog(ctx, rest, messageId) {
  const target = await catalogTargetOf(ctx, rest);
  if (!target) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "commandsNoSession"), {
      buttons: [navRow(ctx)]
    });
    return;
  }
  await sendCatalog(ctx, target, "commands", 0, messageId);
}
async function sendSkillCatalog(ctx, rest, messageId) {
  const target = await catalogTargetOf(ctx, rest);
  if (!target) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "commandsNoSession"), {
      buttons: [navRow(ctx)]
    });
    return;
  }
  await sendCatalog(ctx, target, "skills", 0, messageId);
}
async function runCatalogEntry(ctx, sessionID, kind, name, args) {
  const lang = ctx.config.language;
  const title = await titleOf(ctx, sessionID);
  const text2 = args.trim();
  await maybeAutoCompact(ctx, sessionID);
  if (ctx.client.session?.command) {
    try {
      await ctx.client.session.command({
        sessionID,
        name,
        text: text2,
        delivery: deliveryMode(ctx)
      });
    } catch (error) {
      if (kind !== "skill" || !ctx.client.session.prompt) throw error;
      await ctx.client.session.prompt({
        sessionID,
        text: `/${name}${text2 === "" ? "" : ` ${text2}`}`,
        delivery: deliveryMode(ctx)
      });
    }
  } else if (ctx.client.session?.prompt) {
    await ctx.client.session.prompt({
      sessionID,
      text: `/${name}${text2 === "" ? "" : ` ${text2}`}`,
      delivery: deliveryMode(ctx)
    });
  } else {
    throw new Error("session.command/session.prompt is not available on this host");
  }
  await ctx.telegram.sendMessage(
    t(lang, kind === "command" ? "commandsStarted" : "skillsStarted", {
      name: `<code>/${escapeHtml(name)}</code>`,
      session: `<b>${escapeHtml(truncate(title, 80))}</b>`
    })
  );
}
async function githubDirectory(ctx) {
  if (ctx.activeProject) return ctx.activeProject.directory;
  const latest = (await listAllSessions(ctx)).filter((session) => typeof session.id === "string" && !session.parentID).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  return latest?.location?.directory ?? latest?.directory ?? ctx.config.projects.default ?? ctx.root;
}
async function sendGithubPanel(ctx, mode = "issues", messageId, refresh = false) {
  const lang = ctx.config.language;
  const directory = await githubDirectory(ctx);
  const tab = refresh ? ctx.githubView?.tab ?? mode : mode;
  let view = ctx.githubView;
  if (refresh || !view || dirKey(view.directory) !== dirKey(directory) || Date.now() - view.at > 5 * 6e4) {
    const repo = await githubRepoFor(directory, ctx.config.github.repo);
    if (!repo) {
      await ctx.telegram.sendMessage(t(lang, "githubNoRepo"), {
        buttons: [navRow(ctx)]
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
    ...view.repo.description ? [escapeHtml(truncate(view.repo.description, 140))] : [],
    t(lang, "githubStats", {
      stars: String(view.repo.stars),
      issues: String(view.repo.openIssues),
      lock: view.repo.private ? " \u{1F512}" : ""
    }),
    `<a href="${escapeHtml(view.repo.url)}">${t(lang, "githubOpenLink")}</a>`,
    "",
    t(lang, tab === "issues" ? "githubIssuesTitle" : "githubPullsTitle")
  ];
  if (list.length === 0) {
    lines.push(t(lang, tab === "issues" ? "githubNoIssues" : "githubNoPulls"));
  } else {
    list.slice(0, 8).forEach((item) => {
      lines.push(
        `${item.draft ? "\u{1F4DD} " : ""}<b>#${item.number}</b> ${escapeHtml(truncate(item.title, 80))}`
      );
    });
  }
  const rows = list.slice(0, 8).map((item, index) => [
    {
      text: `#${item.number} ${truncate(item.title, 42)}`.slice(0, 60),
      callback_data: `${tab === "issues" ? "ghis" : "ghpr"}:${index}`.slice(0, 64)
    }
  ]);
  rows.push([
    { text: t(lang, "githubIssueButton"), callback_data: "gh:issues" },
    { text: t(lang, "githubPullsButton"), callback_data: "gh:pulls" },
    { text: t(lang, "githubRefreshButton"), callback_data: "gh:refresh" }
  ]);
  rows.push([menuButton(lang)]);
  const text2 = lines.join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendGithubCard(ctx, kind, index, messageId) {
  const lang = ctx.config.language;
  const view = ctx.githubView;
  const list = kind === "issue" ? view?.issues : view?.pulls;
  const item = list?.[index];
  if (!view || !item) {
    await ctx.telegram.sendMessage(t(lang, "draftExpired"), { buttons: [navRow(ctx)] });
    return;
  }
  const meta = [
    item.author ? `\u{1F464} @${escapeHtml(item.author)}` : void 0,
    item.labels.length > 0 ? `\u{1F3F7} ${escapeHtml(item.labels.slice(0, 5).join(", "))}` : void 0,
    item.comments > 0 ? `\u{1F4AC} ${item.comments}` : void 0
  ].filter((line) => line !== void 0);
  const body = item.body.trim();
  const lines = [
    `${kind === "pull" ? "\u{1F500}" : "\u{1F41B}"} <b>#${item.number} ${escapeHtml(truncate(item.title, 120))}</b>`,
    ...meta.length > 0 ? [meta.join(" \xB7 ")] : [],
    item.url ? `<a href="${escapeHtml(item.url)}">${t(lang, "githubOpenLink")}</a>` : "",
    ...body === "" ? [] : ["", `<blockquote>${escapeHtml(truncate(body, 1200))}</blockquote>`]
  ];
  const rows = [];
  if (kind === "issue") {
    rows.push([
      {
        text: t(lang, "githubTakeButton"),
        callback_data: `ghwk:${index}`.slice(0, 64)
      },
      { text: t(lang, "backButton"), callback_data: "gh:issues" }
    ]);
  } else {
    rows.push([{ text: t(lang, "backButton"), callback_data: "gh:pulls" }]);
  }
  rows.push([menuButton(lang)]);
  const text2 = lines.filter((line) => line !== "").join("\n");
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function takeGithubIssue(ctx, index) {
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
    body: body === "" ? "" : truncate(body, 1500)
  });
  const latest = (await listAllSessions(ctx)).filter((session) => typeof session.id === "string" && !session.parentID).filter(
    (session) => dirKey(session.location?.directory ?? session.directory ?? "") === dirKey(view.directory)
  ).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  if (latest) {
    await promptSession(ctx, latest.id, latest.title ?? latest.id, prompt);
    return;
  }
  const alias = Object.entries(ctx.config.projects).find(
    ([, directory]) => dirKey(directory) === dirKey(view.directory)
  )?.[0];
  await createTask(ctx, {
    ...alias ? { alias } : {},
    project: { directory: view.directory, label: alias ?? projectLabel(view.directory) },
    text: prompt
  });
}
function formatBytes(size) {
  if (!Number.isFinite(size) || size <= 0) return "0 B";
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
  if (size >= 1024) return `${Math.round(size / 1024)} KB`;
  return `${Math.round(size)} B`;
}
function mimeOf(name) {
  const ext = path13.extname(name).toLowerCase();
  const table = {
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
    ".patch": "text/x-patch"
  };
  return table[ext] ?? "application/octet-stream";
}
function safeJoin(base, rel) {
  const root = path13.resolve(base);
  const target = path13.resolve(root, rel === "" ? "." : rel);
  const normalizedRoot = root.endsWith(path13.sep) ? root : `${root}${path13.sep}`;
  if (target !== root && !target.toLowerCase().startsWith(normalizedRoot.toLowerCase())) {
    return void 0;
  }
  return target;
}
function sensitiveName(name) {
  return /^(\.env(\..*)?|auth\.json|credentials.*|.*\.(pem|key|pfx|p12))$/i.test(name);
}
async function sendProjectFiles(ctx, sessionID, rel, messageId) {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const base = data.directory ?? ctx.root;
  const target = safeJoin(base, rel);
  if (!target) {
    await ctx.telegram.sendMessage(t(lang, "filesUnsafe"));
    return;
  }
  let entries = [];
  try {
    entries = fs12.readdirSync(target, { withFileTypes: true }).filter(
      (entry) => !entry.name.startsWith(".") && entry.name !== "node_modules" && !sensitiveName(entry.name)
    ).map((entry) => {
      const isDir = entry.isDirectory();
      let size = 0;
      if (!isDir) {
        try {
          size = fs12.statSync(path13.join(target, entry.name)).size;
        } catch {
          size = 0;
        }
      }
      return { name: entry.name, dir: isDir, size };
    }).sort((a, b) => a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1).slice(0, 30);
  } catch (error) {
    ctx.logError(`file browser failed: ${String(error)}`);
  }
  ctx.fileBrowser = { sessionID, directory: base, rel, entries };
  const shown = path13.relative(base, target) || path13.basename(base);
  const lines = [`<b>${t(lang, "filesTitle", { project: escapeHtml(shown) })}</b>`];
  if (entries.length === 0) lines.push(t(lang, "filesEmpty"));
  else lines.push(t(lang, "filesHint"));
  const rows = [];
  entries.forEach((entry, index) => {
    const icon = entry.dir ? "\u{1F4C1}" : "\u{1F4C4}";
    const size = entry.dir ? "" : ` \xB7 ${formatBytes(entry.size)}`;
    rows.push([
      {
        text: `${icon} ${entry.name}${size}`.slice(0, 56),
        callback_data: `fbe:${index}`
      }
    ]);
  });
  const nav = [];
  if (rel !== "") nav.push({ text: t(lang, "filesUpButton"), callback_data: "fbu" });
  nav.push({ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) });
  rows.push(nav);
  rows.push([menuButton(lang)]);
  const text2 = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendProjectFile(ctx, index) {
  const lang = ctx.config.language;
  const browser = ctx.fileBrowser;
  const entry = browser?.entries[index];
  if (!browser || !entry) {
    await ctx.telegram.sendMessage(t(lang, "filesGone"));
    return;
  }
  const rel = browser.rel === "" ? entry.name : path13.join(browser.rel, entry.name);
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
    const stat = fs12.statSync(target);
    if (!stat.isFile()) {
      await ctx.telegram.sendMessage(t(lang, "filesGone"));
      return;
    }
    if (stat.size > 20 * 1024 * 1024) {
      await ctx.telegram.sendMessage(t(lang, "filesTooBig"));
      return;
    }
    await ctx.telegram.sendDocumentUpload(
      fs12.readFileSync(target),
      path13.basename(target),
      mimeOf(target),
      t(lang, "exportLinkCaption", { name: escapeHtml(entry.name) })
    );
  } catch (error) {
    ctx.logError(`file download failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "filesGone"));
  }
}
function aliasForDirectory(ctx, directory) {
  return Object.entries(ctx.config.projects).find(
    ([, dir]) => dirKey(dir) === dirKey(directory)
  )?.[0];
}
function shortCommit(value) {
  return (value ?? "").slice(0, 8) || "\u2014";
}
function worktreeTitle(lang, wt) {
  if (wt.branch) return wt.branch;
  if (wt.detached) return t(lang, "worktreeDetached", { head: shortCommit(wt.head) });
  if (wt.bare) return "bare";
  return shortCommit(wt.head);
}
async function latestWorktreeInfo(ctx) {
  if (ctx.activeProject) {
    return {
      directory: ctx.activeProject.directory,
      ...ctx.activeProject.alias ? { alias: ctx.activeProject.alias } : {},
      project: ctx.activeProject.label
    };
  }
  const directory = await githubDirectory(ctx);
  const alias = aliasForDirectory(ctx, directory);
  return {
    directory,
    ...alias ? { alias } : {},
    project: alias ?? projectLabel(directory)
  };
}
async function sendMenuWorktrees(ctx) {
  await sendWorktrees(ctx, await latestWorktreeInfo(ctx));
}
function worktreeListButtons(ctx, view) {
  const lang = ctx.config.language;
  const rows = [];
  view.worktrees.slice(0, 12).forEach((wt, index) => {
    const icon = wt.main ? "\u{1F332}" : "\u{1F33F}";
    const marks = [
      wt.current ? "\u{1F4CD}" : "",
      wt.dirty !== void 0 && wt.dirty > 0 ? `\u270F\uFE0F${wt.dirty}` : "",
      wt.locked !== void 0 ? "\u{1F512}" : "",
      wt.prunable !== void 0 ? "\u26A0\uFE0F" : ""
    ].filter(Boolean).join(" ");
    rows.push([
      {
        text: `${icon} ${worktreeTitle(lang, wt)}${marks ? ` \xB7 ${marks}` : ""}`.slice(0, 60),
        callback_data: `wt:v:${index}`
      }
    ]);
  });
  const tools = [
    { text: t(lang, "worktreeNewButton"), callback_data: "wt:n" },
    { text: t(lang, "refreshButton"), callback_data: "wt:list" }
  ];
  if (view.worktrees.some((wt) => wt.prunable !== void 0)) {
    tools.push({ text: t(lang, "worktreePruneButton"), callback_data: "wt:pr" });
  }
  rows.push(tools);
  const nav = [];
  if (view.sessionID) {
    nav.push({
      text: t(lang, "backButton"),
      callback_data: `sxgi:${view.sessionID}`.slice(0, 64)
    });
  }
  nav.push(menuButton(lang));
  rows.push(nav);
  return rows;
}
async function sendWorktrees(ctx, info, messageId) {
  const lang = ctx.config.language;
  const project = escapeHtml(truncate(info.project, 60));
  const backButtons = () => {
    const nav = [];
    if (info.sessionID) {
      nav.push({
        text: t(lang, "backButton"),
        callback_data: `sxgi:${info.sessionID}`.slice(0, 64)
      });
    }
    nav.push(menuButton(lang));
    return [nav];
  };
  let worktrees;
  try {
    worktrees = await gitWorktrees(info.directory);
  } catch (error) {
    ctx.logError(`git worktrees failed: ${String(error)}`);
    const text3 = [
      t(lang, "worktreesTitle", { project }),
      t(lang, "gitNoRepo"),
      `<code>${escapeHtml(truncate(String(error), 200))}</code>`
    ].join("\n");
    const back = backButtons();
    if (messageId !== void 0) {
      await ctx.telegram.editMessageText(messageId, text3, { buttons: back });
    } else {
      await ctx.telegram.sendMessage(text3, { buttons: back });
    }
    return;
  }
  const view = {
    ...info,
    worktrees,
    at: Date.now()
  };
  ctx.worktreeView = view;
  const lines = [t(lang, "worktreesTitle", { project })];
  const shown = worktrees.slice(0, 12);
  for (const wt of shown) {
    const marks = [
      wt.main ? t(lang, "worktreesMain") : "",
      wt.current ? t(lang, "worktreesCurrent") : "",
      wt.dirty !== void 0 && wt.dirty > 0 ? t(lang, "worktreesDirty", { count: String(wt.dirty) }) : "",
      wt.locked !== void 0 ? t(lang, "worktreesLocked") : "",
      wt.prunable !== void 0 ? t(lang, "worktreesPrunable") : ""
    ].filter(Boolean);
    lines.push(
      `${wt.main ? "\u{1F332}" : "\u{1F33F}"} <b>${escapeHtml(truncate(worktreeTitle(lang, wt), 70))}</b>` + (marks.length > 0 ? ` \xB7 ${marks.join(" \xB7 ")}` : "")
    );
    lines.push(`   <code>${escapeHtml(truncate(wt.path, 100))}</code>`);
  }
  if (worktrees.length > shown.length) {
    lines.push(t(lang, "worktreesMore", { count: String(worktrees.length - shown.length) }));
  }
  lines.push("", t(lang, "worktreesHint"));
  const text2 = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  const rows = worktreeListButtons(ctx, view);
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function sendWorktreeCard(ctx, index, messageId) {
  const view = ctx.worktreeView;
  const wt = view?.worktrees[index];
  if (!view || !wt) return false;
  const lang = ctx.config.language;
  const title = worktreeTitle(lang, wt);
  const lines = [
    t(lang, "worktreeCardTitle", { branch: escapeHtml(truncate(title, 80)) }),
    t(lang, "worktreePathLine", { path: escapeHtml(truncate(wt.path, 120)) })
  ];
  if (wt.main) lines.push(t(lang, "worktreeMainBadge"));
  if (wt.current) lines.push(t(lang, "worktreeCurrentBadge"));
  if (wt.locked !== void 0) {
    lines.push(
      t(lang, "worktreeLockedLine", {
        reason: wt.locked ? `: ${escapeHtml(truncate(wt.locked, 80))}` : ""
      })
    );
  }
  if (wt.prunable !== void 0) lines.push(t(lang, "worktreePrunableLine"));
  let status;
  if (!wt.bare && wt.prunable === void 0) {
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
  const rows = [];
  const usable = !wt.bare && wt.prunable === void 0;
  if (usable) {
    rows.push([{ text: t(lang, "worktreeTaskButton"), callback_data: `wt:t:${index}` }]);
  }
  if (!wt.main) {
    rows.push([{ text: t(lang, "worktreeRemoveButton"), callback_data: `wt:x:${index}` }]);
  }
  rows.push([
    { text: t(lang, "backButton"), callback_data: "wt:list" },
    menuButton(lang)
  ]);
  const text2 = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
  return true;
}
async function sendWorktreeRemoveConfirm(ctx, index, messageId) {
  const view = ctx.worktreeView;
  const wt = view?.worktrees[index];
  if (!view || !wt || wt.main) return false;
  const lang = ctx.config.language;
  const name = escapeHtml(truncate(worktreeTitle(lang, wt), 80));
  const text2 = t(lang, "worktreeRemoveConfirm", { name }) + `
${t(lang, "worktreePathLine", { path: escapeHtml(truncate(wt.path, 120)) })}`;
  const buttons = [
    [
      { text: t(lang, "confirmYes"), callback_data: `wt:x!:${index}` },
      { text: t(lang, "cancelButton"), callback_data: `wt:v:${index}` }
    ]
  ];
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons });
  }
  return true;
}
async function sendGitPanel(ctx, sessionID, messageId) {
  const lang = ctx.config.language;
  const data = await sessionCardData(ctx, sessionID);
  const directory = data.directory ?? ctx.root;
  const project = escapeHtml(projectLabel(directory));
  const back = [
    [{ text: t(lang, "backButton"), callback_data: `sxctl:${sessionID}`.slice(0, 64) }]
  ];
  let status;
  try {
    status = await gitStatus(directory);
  } catch (error) {
    ctx.logError(`git status failed: ${String(error)}`);
    const text3 = [
      `<b>${t(lang, "gitTitle", { project })}</b>`,
      t(lang, "gitNoRepo"),
      `<code>${escapeHtml(truncate(String(error), 200))}</code>`
    ].join("\n");
    if (messageId !== void 0) {
      await ctx.telegram.editMessageText(messageId, text3, { buttons: back });
    } else {
      await ctx.telegram.sendMessage(text3, { buttons: back });
    }
    return;
  }
  const lines = [`<b>${t(lang, "gitTitle", { project })}</b>`];
  const track = [];
  if (status.ahead > 0) track.push(t(lang, "gitTrackingAhead", { ahead: String(status.ahead) }));
  if (status.behind > 0) track.push(t(lang, "gitTrackingBehind", { behind: String(status.behind) }));
  lines.push(
    `${t(lang, "gitBranchLine", { branch: `<code>${escapeHtml(status.branch)}</code>` })}${track.length > 0 ? ` ${track.join(" ")}` : ""}`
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
  const rows = [
    [
      { text: t(lang, "refreshButton"), callback_data: `sxgi:${sessionID}`.slice(0, 64) },
      { text: t(lang, "controlsFilesButton"), callback_data: `sxfb:${sessionID}`.slice(0, 64) }
    ]
  ];
  if (status.files.length > 0) {
    rows.push([
      { text: t(lang, "gitCommitButton"), callback_data: `sxgc:${sessionID}`.slice(0, 64) },
      { text: t(lang, "gitPushButton"), callback_data: `sxgp:${sessionID}`.slice(0, 64) }
    ]);
  } else if (status.ahead > 0) {
    rows.push([
      { text: t(lang, "gitPushButton"), callback_data: `sxgp:${sessionID}`.slice(0, 64) }
    ]);
  }
  rows.push([
    { text: t(lang, "worktreesButton"), callback_data: `sxwt:${sessionID}`.slice(0, 64) }
  ]);
  rows.push(back[0]);
  rows.push([menuButton(lang)]);
  const text2 = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons: rows });
  }
}
async function renderSessions(ctx, token) {
  const lang = ctx.config.language;
  const project = await projectFor(ctx, token);
  const listed = await listAllSessions(ctx);
  const view = runningSessionView(listed, await activeSessionIDs(ctx));
  const active = view.running;
  const sessions = listed.filter((session) => typeof session.id === "string" && !session.parentID).filter(
    (session) => !project || dirKey(session.location?.directory ?? session.directory ?? "") === dirKey(project.directory)
  ).sort(
    (a, b) => Number(active.has(b.id)) - Number(active.has(a.id)) || (b.time?.updated ?? 0) - (a.time?.updated ?? 0)
  ).slice(0, 6);
  if (sessions.length === 0) return void 0;
  const lines = [t(lang, "sessionsHeader")];
  if (project) lines.push(`${t(lang, "project")}: <b>${escapeHtml(project.label)}</b>`);
  const buttons = sessions.map((session, index) => {
    const title = truncate(session.title ?? session.id, 40);
    if (session.title) ctx.sessionTitles.set(session.id, session.title);
    const time = sessionTime(ctx, session.time?.updated);
    const running = active.has(session.id);
    const childCount = view.children.get(session.id)?.length ?? 0;
    const badge = childCount > 0 ? ` \xB7 \u{1F33F}${childCount}` : "";
    const marker = running ? "\u25B6" : "\u2022";
    lines.push(
      `${marker} <b>${index + 1}.</b> ${escapeHtml(truncate(session.title ?? session.id, 90))}${badge}` + (time ? ` <i>${escapeHtml(time)}</i>` : "")
    );
    return [
      {
        text: `${index + 1}. ${running ? "\u25B6 " : ""}${title}${badge}`,
        callback_data: `sel:${session.id}`
      }
    ];
  });
  lines.push("", t(lang, "sessionsHint"));
  buttons.push([
    { text: t(lang, "refreshButton"), callback_data: "slist" },
    menuButton(lang)
  ]);
  return {
    text: truncateHtml(lines.join("\n"), ctx.config.maxMessageChars),
    buttons
  };
}
async function sendSessions(ctx, rest) {
  const lang = ctx.config.language;
  const token = rest.trim();
  if (token !== "" && !await projectFor(ctx, token)) {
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
async function refreshSessions(ctx, messageId) {
  const view = await renderSessions(ctx, ctx.sessionsView ?? "");
  if (view && messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, view.text, { buttons: view.buttons });
  } else if (!view) {
    await ctx.telegram.sendMessage(t(ctx.config.language, "sessionsEmpty"));
  }
}
async function sendFindResults(ctx, query) {
  const lang = ctx.config.language;
  const sessions = await listAllSessions(ctx);
  const matches = await searchTranscripts(ctx, query, sessions, 8);
  if (matches.length === 0) {
    await sendSearchResults(ctx, query);
    return;
  }
  const lines = [
    `<b>${t(lang, "findHeader", { query: escapeHtml(truncate(query, 60)) })}</b>`,
    t(lang, "findTranscriptHeader")
  ];
  const buttons = [];
  for (const match of matches) {
    const title = match.session.title ?? match.session.id;
    if (match.session.title) ctx.sessionTitles.set(match.session.id, match.session.title);
    lines.push("");
    lines.push(`<b>${escapeHtml(truncate(title, 70))}</b>`);
    lines.push(`<i>${escapeHtml(match.snippet)}</i>`);
    buttons.push([
      { text: `\u{1F4C4} ${truncate(title, 40)}`, callback_data: `sel:${match.session.id}` }
    ]);
  }
  buttons.push([menuButton(lang)]);
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons
  });
}
function templateId() {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 4096).toString(36).padStart(3, "0")}`;
}
function loadTemplateList(ctx) {
  return loadRuntimeSettings(ctx.lockDir).templates ?? [];
}
async function sendTemplates(ctx, messageId, header2) {
  const lang = ctx.config.language;
  const templates = loadTemplateList(ctx);
  const lines = [header2 ?? `<b>${t(lang, "templatesTitle")}</b>`];
  const rows = [];
  if (templates.length === 0) {
    lines.push(t(lang, "templatesEmpty"));
  } else {
    for (const tpl of templates) {
      lines.push(
        `\u2022 <b>${escapeHtml(truncate(tpl.name, 60))}</b> \u2014 ${escapeHtml(truncate(tpl.project, 60))}`
      );
      rows.push([
        {
          // Keep the label within Telegram's 64-byte button budget even for
          // CJK names (3 bytes/char) and the leading icon.
          text: `\u{1F4CB} ${truncate(tpl.name, 18)}`,
          callback_data: `tpl:v:${tpl.id}`
        }
      ]);
    }
  }
  rows.push([menuButton(lang)]);
  const body = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, body, { buttons: rows });
  } else {
    await ctx.telegram.sendMessage(body, { buttons: rows });
  }
}
async function sendTemplateCard(ctx, id, messageId) {
  const lang = ctx.config.language;
  const tpl = loadTemplateList(ctx).find((item) => item.id === id);
  if (!tpl) return false;
  const lines = [
    `<b>${t(lang, "templateCardTitle", {
      name: escapeHtml(truncate(tpl.name, 60))
    })}</b>`,
    `\u{1F4C1} ${escapeHtml(truncate(tpl.project, 80))}`,
    ...tpl.agent ? [`\u{1F916} <code>${escapeHtml(tpl.agent)}</code>`] : [],
    ...tpl.model ? [`\u{1F9E0} ${escapeHtml(storedModelLabel(lang, tpl.model))}`] : [],
    "",
    `<blockquote>${escapeHtml(truncate(tpl.text, 900))}</blockquote>`
  ];
  const buttons = [
    [
      { text: t(lang, "templateRunNow"), callback_data: `tpl:r:${tpl.id}` },
      { text: t(lang, "templateIn1h"), callback_data: `tpl:w:${tpl.id}` }
    ],
    [
      { text: t(lang, "templateTomorrow"), callback_data: `tpl:t:${tpl.id}` },
      { text: t(lang, "templateEditButton"), callback_data: `tpl:e:${tpl.id}` }
    ],
    [
      { text: t(lang, "templateRenameButton"), callback_data: `tpl:n:${tpl.id}` },
      { text: t(lang, "templateDelete"), callback_data: `tpl:d:${tpl.id}` }
    ],
    [{ text: t(lang, "templateListButton"), callback_data: "tpl:l" }],
    [menuButton(lang)]
  ];
  const body = truncateHtml(lines.join("\n"), ctx.config.maxMessageChars);
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, body, { buttons });
  } else {
    await ctx.telegram.sendMessage(body, { buttons });
  }
  return true;
}
async function sendAgain(ctx) {
  const lang = ctx.config.language;
  const last = loadRuntimeSettings(ctx.lockDir).lastTask;
  if (!last) {
    await ctx.telegram.sendMessage(t(lang, "againEmpty"), { buttons: [navRow(ctx)] });
    return;
  }
  const lines = [
    `<b>${t(lang, "againHeader")}</b>`,
    `\u{1F4C1} ${escapeHtml(last.project)}`,
    ...last.agent ? [`\u{1F916} <code>${escapeHtml(last.agent)}</code>`] : [],
    ...last.model ? [`\u{1F9E0} ${escapeHtml(storedModelLabel(lang, last.model))}`] : [],
    "",
    `<blockquote>${escapeHtml(truncate(last.text, 900))}</blockquote>`
  ];
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons: [
      [
        { text: t(lang, "againNow"), callback_data: "agn" },
        { text: t(lang, "againIn1h"), callback_data: "agw" }
      ],
      [{ text: t(lang, "cancelButton"), callback_data: "cancel" }, menuButton(lang)]
    ]
  });
}
async function repeatLastTask(ctx, delayMs) {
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
        model: last.model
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
    model: last.model
  });
}
async function sendSearchResults(ctx, query) {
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
      `<b>${index + 1}.</b> ${escapeHtml(truncate(session.title ?? session.id, 90))}` + (time ? ` <i>${escapeHtml(time)}</i>` : "")
    );
    return [
      {
        text: `${index + 1}. ${truncate(session.title ?? session.id, 40)}`,
        callback_data: `sel:${session.id}`
      }
    ];
  });
  buttons.push([menuButton(lang)]);
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons
  });
}
async function sendReply(ctx, rest) {
  const lang = ctx.config.language;
  const text2 = rest.trim();
  if (text2 === "") {
    const target2 = ctx.selectedSession;
    await ctx.telegram.sendMessage(
      t(lang, "replyUsage", {
        target: target2 ? escapeHtml(truncate(target2.title, 80)) : t(lang, "replyTargetLatest")
      }),
      { buttons: [navRow(ctx)] }
    );
    return;
  }
  let target = ctx.selectedSession;
  if (!target) {
    const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : void 0;
    const latest = (await listAllSessions(ctx)).filter((session) => typeof session.id === "string" && !session.parentID).filter(
      (session) => scope === void 0 || dirKey(session.location?.directory ?? session.directory ?? "") === scope
    ).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
    if (!latest) {
      await ctx.telegram.sendMessage(t(lang, "replyNoSession"), { buttons: [navRow(ctx)] });
      return;
    }
    target = { sessionID: latest.id, title: latest.title ?? latest.id };
  }
  await promptSession(ctx, target.sessionID, target.title, text2);
  ctx.selectedSession = void 0;
}
async function startReply(ctx) {
  const lang = ctx.config.language;
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : void 0;
  const latest = (await listAllSessions(ctx)).filter((session) => typeof session.id === "string" && !session.parentID).filter(
    (session) => scope === void 0 || dirKey(session.location?.directory ?? session.directory ?? "") === scope
  ).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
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
async function sendStats(ctx, rest) {
  const lang = ctx.config.language;
  const arg = rest.trim().toLowerCase();
  const directory = ctx.activeProject?.directory;
  const now = Date.now();
  const midnight = localMidnight(now);
  const day = localDayKey(now);
  let since;
  let period;
  if (arg === "week" || arg === "7d" || arg === "7" || arg === "\u043D\u0435\u0434\u0435\u043B\u044F") {
    since = now - 7 * 864e5;
    period = t(lang, "periodWeek");
  } else if (arg === "24h" || arg === "day" || arg === "\u0441\u0443\u0442\u043A\u0438" || arg === "\u0434\u0435\u043D\u044C") {
    since = now - 864e5;
    period = t(lang, "periodDay");
  } else if (arg === "month" || arg === "30d" || arg === "\u043C\u0435\u0441\u044F\u0446") {
    since = now - 30 * 864e5;
    period = t(lang, "periodMonth");
  } else if (arg === "all" || arg === "\u0432\u0441\u0435" || arg === "\u0432\u0441\u0451") {
    since = 0;
    period = t(lang, "periodAll");
  } else {
    since = midnight;
    period = t(lang, "periodToday");
  }
  if (arg === "csv") {
    const snapshot2 = await collectStats(ctx, now - 7 * 864e5, void 0, directory);
    const csv = statsCsv(snapshot2);
    await ctx.telegram.sendDocumentUpload(
      Buffer.from(csv, "utf8"),
      `opencode-stats-${day}.csv`,
      "text/csv",
      t(lang, "statsCsvCaption", { period: escapeHtml(t(lang, "periodWeek")) })
    );
    return;
  }
  if (arg === "chart") {
    const timeline2 = await collectTimeline(ctx, 7, directory);
    const peak = Math.max(...timeline2.map((bucket) => bucket.cost), 0);
    if (peak <= 0) {
      await ctx.telegram.sendMessage(t(lang, "statsEmpty"));
      return;
    }
    await ctx.telegram.sendPhotoUpload(
      renderBarChart(timeline2),
      `opencode-stats-${day}.png`,
      "image/png",
      t(lang, "statsChartCaption", {
        period: escapeHtml(t(lang, "periodWeek")),
        peak: formatCost(peak)
      }),
      {
        buttons: [
          [
            { text: t(lang, "statsHeatButton"), callback_data: "st:heat" },
            { text: t(lang, "statsCsvButton"), callback_data: "st:csv" }
          ]
        ]
      }
    );
    return;
  }
  if (arg === "heat") {
    await sendHeat(ctx, await collectHours(ctx, 7, directory));
    return;
  }
  const [snapshot, timeline, hours, today2] = await Promise.all([
    collectStats(ctx, since, void 0, directory),
    collectTimeline(ctx, 7, directory),
    collectHours(ctx, 7, directory),
    since === midnight ? Promise.resolve(void 0) : collectStats(ctx, midnight, void 0, directory)
  ]);
  const todaySnapshot = today2 ?? snapshot;
  recordDaily(ctx.lockDir, day, todaySnapshot.cost, todaySnapshot.sessions);
  const stored = lifetimeTotals(ctx.lockDir);
  const lifetime = {
    // Stored history survives deletions; live totals cover older sessions.
    cost: Math.max(stored.cost, snapshot.lifeCost),
    sessions: snapshot.lifeSessions
  };
  const span = Math.max(1, now - since);
  const previous = since > 0 ? await collectStats(ctx, Math.max(0, since - span), since, directory) : void 0;
  const budgetLimit = ctx.config.budget.dailyUsd;
  const budget = budgetLimit > 0 ? { limit: budgetLimit, left: Math.max(0, budgetLimit - todaySnapshot.cost) } : void 0;
  let forecast;
  if (since === midnight) {
    const elapsed = Math.max(1, now - midnight);
    const projected = snapshot.cost / elapsed * 864e5;
    if (elapsed > 36e5 && projected > 0) {
      forecast = {
        projected,
        ...budgetLimit > 0 ? { percent: Math.round(projected / budgetLimit * 100) } : {}
      };
    }
  }
  const header2 = formatStats(snapshot, lang, t(lang, "statsHeader", { period }), {
    previous,
    budget,
    timeline,
    forecast,
    hours,
    lifetime
  });
  const text2 = ctx.activeProject ? [header2, `${t(lang, "project")}: <b>${escapeHtml(ctx.activeProject.label)}</b>`].join("\n") : header2;
  await ctx.telegram.sendMessage(truncateHtml(text2, ctx.config.maxMessageChars), {
    buttons: [
      [
        { text: t(lang, "periodToday"), callback_data: "st:today" },
        { text: t(lang, "periodDay"), callback_data: "st:24h" },
        { text: t(lang, "periodWeek"), callback_data: "st:week" }
      ],
      [
        { text: t(lang, "periodMonth"), callback_data: "st:month" },
        { text: t(lang, "periodAll"), callback_data: "st:all" },
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" }
      ],
      [
        { text: t(lang, "statsHeatButton"), callback_data: "st:heat" },
        { text: t(lang, "statsCsvButton"), callback_data: "st:csv" }
      ],
      [menuButton(lang)]
    ]
  });
}
async function sendHeat(ctx, hours) {
  const lang = ctx.config.language;
  const peak = hours.reduce(
    (best, bucket) => bucket.cost > best.cost ? bucket : best,
    hours[0]
  );
  const lines = [
    `<b>${t(lang, "statsHeatHeader", { period: t(lang, "periodWeek") })}</b>`
  ];
  if (peak.cost <= 0) {
    lines.push(t(lang, "statsEmpty"));
  } else {
    const max = Math.max(...hours.map((bucket) => bucket.cost), 0);
    for (let start2 = 0; start2 < 24; start2 += 8) {
      const range = `${String(start2).padStart(2, "0")}\u2013${String(start2 + 7).padStart(2, "0")}`;
      lines.push(
        t(lang, "statsHeatRow", {
          range,
          bars: `<code>${sparkline(hours.slice(start2, start2 + 8), max)}</code>`
        })
      );
    }
    lines.push(
      t(lang, "statsHeatPeak", {
        hour: `${peak.label}:00`,
        cost: formatCost(peak.cost),
        sessions: String(peak.sessions)
      })
    );
  }
  await ctx.telegram.sendMessage(lines.join("\n"), {
    buttons: [
      [
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" },
        { text: t(lang, "periodWeek"), callback_data: "st:week" }
      ],
      [
        { text: t(lang, "statsOtherPeriod"), callback_data: "m:stats" },
        menuButton(lang)
      ]
    ]
  });
}
function heartbeatAge(lockDir) {
  try {
    const raw = JSON.parse(
      fs12.readFileSync(path13.join(lockDir, "heartbeat.json"), "utf8")
    );
    if (typeof raw.at !== "number") return void 0;
    return {
      age: Math.max(0, Date.now() - raw.at),
      ...typeof raw.pid === "number" ? { pid: raw.pid } : {}
    };
  } catch {
    return void 0;
  }
}
function ageLabel(ms, lang = "en") {
  if (lang === "ru") {
    if (ms < 6e4) return `${Math.round(ms / 1e3)} \u0441`;
    if (ms < 36e5) return `${Math.round(ms / 6e4)} \u043C\u0438\u043D`;
    return `${Math.round(ms / 36e5)} \u0447`;
  }
  if (ms < 6e4) return `${Math.round(ms / 1e3)}s`;
  if (ms < 36e5) return `${Math.round(ms / 6e4)}m`;
  return `${Math.round(ms / 36e5)}h`;
}
function pollMarkAge(lockDir) {
  try {
    const raw = JSON.parse(
      fs12.readFileSync(path13.join(lockDir, "poll-mark.json"), "utf8")
    );
    if (typeof raw.at !== "number") return void 0;
    return Math.max(0, Date.now() - raw.at);
  } catch {
    return void 0;
  }
}
async function sendDiag(ctx) {
  const lang = ctx.config.language;
  const settings = loadRuntimeSettings(ctx.lockDir);
  const heartbeat = heartbeatAge(ctx.lockDir);
  const polled = pollMarkAge(ctx.lockDir);
  const started = Date.now();
  let latency = "\u2014";
  try {
    await ctx.telegram.getMe();
    latency = String(Date.now() - started);
  } catch (error) {
    latency = `\u26A0\uFE0F ${truncate(String(error), 60)}`;
  }
  const events = ["permission", "question", "idle", "error", "usage"].filter((key) => ctx.config.events[key]).join(", ");
  const lines = [
    `<b>${t(lang, "diagTitle")}</b>`,
    t(lang, "diagVersion", { version: escapeHtml(ctx.client.app?.version ?? "\u2014") }),
    t(lang, "diagPoller", {
      pid: heartbeat?.pid !== void 0 ? String(heartbeat.pid) : "\u2014",
      // A successful poll cycle is stronger evidence than the shared flag: a
      // standby activation also writes heartbeat.json, so the flag can read
      // "standby" while this instance is the live poller.
      state: polled !== void 0 && polled < 6e4 ? t(lang, "diagOnline") : ctx.interactive ? t(lang, "diagOnline") : t(lang, "diagStandby")
    }),
    heartbeat === void 0 ? t(lang, "diagNoHeartbeat") : t(lang, "diagHeartbeat", { age: ageLabel(heartbeat.age, lang) }),
    ...polled === void 0 ? [] : [t(lang, "diagPoll", { age: ageLabel(polled, lang) })],
    ...lastUpdateAt === void 0 ? [] : [t(lang, "diagUpdates", { age: ageLabel(Date.now() - lastUpdateAt, lang) })],
    t(lang, "diagTelegram", { ms: latency }),
    t(lang, "diagPending", {
      perms: String(ctx.pending.size),
      forms: String(ctx.pendingForms.size)
    }),
    t(lang, "diagEvents", { list: escapeHtml(events || "\u2014") }),
    t(lang, "diagMutes", { count: String(Object.keys(settings.mutes ?? {}).length) }),
    t(lang, "diagState", { dir: `<code>${escapeHtml(ctx.lockDir)}</code>` })
  ];
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars));
}
async function sendCost(ctx) {
  const lang = ctx.config.language;
  const directory = ctx.activeProject?.directory;
  const now = Date.now();
  const midnight = localMidnight(now);
  const day = localDayKey(now);
  const [today2, week, timeline, hours] = await Promise.all([
    collectStats(ctx, midnight, void 0, directory),
    collectStats(ctx, now - 7 * 864e5, void 0, directory),
    collectTimeline(ctx, 7, directory),
    collectHours(ctx, 7, directory)
  ]);
  recordDaily(ctx.lockDir, day, today2.cost, today2.sessions);
  const limit = ctx.config.budget.dailyUsd;
  const lines = [
    `<b>${t(lang, "costTitle")}</b>`,
    t(lang, "costToday", {
      cost: formatCost(today2.cost),
      sessions: String(today2.sessions)
    })
  ];
  const elapsed = Math.max(1, now - midnight);
  if (elapsed > 36e5 && today2.cost > 0) {
    lines.push(
      t(lang, "statsForecast", {
        cost: formatCost(today2.cost / elapsed * 864e5)
      })
    );
  }
  lines.push(
    t(lang, "costWeek", {
      cost: formatCost(week.cost),
      sessions: String(week.sessions)
    })
  );
  const peak = Math.max(...timeline.map((bucket) => bucket.cost), 0);
  if (peak > 0) {
    lines.push(
      t(lang, "statsSpark", {
        bars: `<code>${sparkline(timeline)}</code>`,
        peak: formatCost(peak)
      })
    );
  }
  const heatPeak = hours.reduce(
    (best, bucket) => bucket.cost > best.cost ? bucket : best,
    hours[0]
  );
  if (heatPeak.cost > 0) {
    lines.push(
      t(lang, "statsHeat", {
        bars: `<code>${sparkline(hours)}</code>`,
        hour: `${heatPeak.label}:00`,
        cost: formatCost(heatPeak.cost),
        sessions: String(heatPeak.sessions)
      })
    );
  }
  if (ctx.config.budget.sessionUsd > 0 || limit > 0) {
    lines.push(
      t(lang, "costBudget", {
        session: formatCost(ctx.config.budget.sessionUsd),
        daily: formatCost(limit)
      })
    );
  }
  if (limit > 0) {
    const left = Math.max(0, limit - today2.cost);
    lines.push(
      t(lang, "costLeft", {
        left: formatCost(left),
        percent: String(Math.min(100, Math.round(today2.cost / Math.max(1e-4, limit) * 100)))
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
        sessions: String(week.lifeSessions)
      })
    );
  }
  await ctx.telegram.sendMessage(truncateHtml(lines.join("\n"), ctx.config.maxMessageChars), {
    buttons: [
      [
        { text: t(lang, "statsChartButton"), callback_data: "st:chart" },
        { text: t(lang, "statsHeatButton"), callback_data: "st:heat" },
        { text: t(lang, "statsCsvButton"), callback_data: "st:csv" }
      ],
      [menuButton(lang)]
    ]
  });
}
function statusText(ctx) {
  const lang = ctx.config.language;
  const events = [
    [ctx.config.events.permission, "eventPermission", "\u{1F6E1}"],
    [ctx.config.events.question, "eventQuestion", "\u2753"],
    [ctx.config.events.idle, "eventIdle", "\u2705"],
    [ctx.config.events.error, "eventError", "\u26A0\uFE0F"],
    [ctx.config.events.usage, "eventUsage", "\u26A1"]
  ].filter(([enabled]) => enabled).map(([, key, icon]) => `${icon} ${t(lang, key)}`).join(" \xB7 ");
  const ignore = [
    ctx.config.ignore.titles.length > 0 ? `${t(lang, "ignoreTitles")}: ${ctx.config.ignore.titles.join(", ")}` : null,
    ctx.config.ignore.agents.length > 0 ? `${t(lang, "ignoreAgents")}: ${ctx.config.ignore.agents.join(", ")}` : null
  ].filter(Boolean).join(" \xB7 ");
  const aliases = Object.keys(ctx.config.projects);
  const budget = ctx.config.budget.sessionUsd > 0 || ctx.config.budget.dailyUsd > 0 ? `${t(lang, "budgetLabel")}: ${t(lang, "budgetStatus", {
    session: ctx.config.budget.sessionUsd > 0 ? formatCost(ctx.config.budget.sessionUsd) : t(lang, "budgetNone"),
    daily: ctx.config.budget.dailyUsd > 0 ? formatCost(ctx.config.budget.dailyUsd) : t(lang, "budgetNone")
  })}` : void 0;
  const now = /* @__PURE__ */ new Date();
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
  return truncateHtml(
    [
      t(lang, "statusTitle"),
      "\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501",
      t(lang, "statusOnline"),
      ctx.silenced ? t(lang, "statusSilenced") : t(lang, "statusActive"),
      ctx.interactive ? t(lang, "statusInteractive") : t(lang, "statusStandby"),
      "",
      `\u{1F4C1} ${t(lang, "project")}: <b>${escapeHtml(ctx.project)}</b>`,
      `\u{1F4E3} ${t(lang, "eventsLabel")}: ${events || t(lang, "ignoreNone")}`,
      `\u{1F648} ${t(lang, "ignoreLabel")}: ${escapeHtml(ignore || t(lang, "ignoreNone"))}`,
      ...aliases.length > 0 ? [
        `\u{1F5C2} ${t(lang, "projectsList", {
          list: aliases.map((alias) => `<code>${escapeHtml(alias)}</code>`).join(", ")
        })}`
      ] : [],
      ...budget ? [`\u{1F4B8} ${budget}`] : [],
      "",
      t(lang, "statusUpdated", { time })
    ].join("\n"),
    ctx.config.maxMessageChars
  );
}
async function sendStatus(ctx, messageId) {
  const lang = ctx.config.language;
  const live = liveEnabled(ctx);
  const buttons = [
    [
      { text: t(lang, "refreshButton"), callback_data: "st:r" },
      { text: t(lang, "menuStats"), callback_data: "m:stats" }
    ],
    [
      { text: t(lang, "runningTitle"), callback_data: "m:running" },
      { text: t(lang, "menuSettings"), callback_data: "m:settings" }
    ],
    [
      {
        text: t(lang, live ? "liveButtonUnpin" : "liveButtonPin"),
        callback_data: live ? "live:off" : "live:on"
      },
      menuButton(lang)
    ]
  ];
  const text2 = statusText(ctx);
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons });
  } else {
    await ctx.telegram.sendMessage(text2, { keyboard: controlKeyboard(ctx), buttons });
  }
}
async function sendHelp(ctx) {
  const lang = ctx.config.language;
  await ctx.telegram.sendMessage([t(lang, "help"), "", t(lang, "helpTasks")].join("\n"), {
    keyboard: controlKeyboard(ctx),
    buttons: [
      [menuButton(lang), { text: t(lang, "menuTask"), callback_data: "m:task" }],
      [
        { text: t(lang, "menuSessions"), callback_data: "m:sessions" },
        { text: t(lang, "menuAttach"), callback_data: "m:attach" }
      ]
    ]
  });
}
async function sendAttachHelp(ctx) {
  await ctx.telegram.sendMessage(t(ctx.config.language, "attachHelp"), {
    keyboard: controlKeyboard(ctx),
    buttons: [navRow(ctx)]
  });
}
async function handleCommand(ctx, command, chatId) {
  const trimmed = command.trim();
  const head = trimmed.split(/\s+/, 1)[0] ?? "";
  const cmd = head.replace(/@\S+$/, "").toLowerCase();
  const rest = trimmed.slice(head.length).trim();
  ctx.templateDraft = void 0;
  ctx.templateRename = void 0;
  ctx.templateEdit = void 0;
  ctx.scheduleEdit = void 0;
  ctx.modelSearchDraft = void 0;
  if (cmd !== "/reply") {
    ctx.selectedSession = void 0;
    ctx.taskDraft = void 0;
    ctx.searchDraft = void 0;
    ctx.scheduleDraft = void 0;
    ctx.renameDraft = void 0;
    ctx.commandDraft = void 0;
    ctx.worktreeDraft = void 0;
    ctx.taskModelQuery = void 0;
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
        const period = /^(week|w|7d|нед|неделя)$/.test(arg) ? "week" : /^(yesterday|yest|вчера)$/.test(arg) ? "yesterday" : "day";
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
              list: projectsHint(ctx, projects)
            })
          );
          return;
        }
        if (project) {
          await sendWorktrees(ctx, {
            directory: project.directory,
            ...project.alias ? { alias: project.alias } : {},
            project: project.label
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
        const wantOn = mode === "on" || mode === "\u0432\u043A\u043B" ? true : mode === "off" || mode === "\u0432\u044B\u043A\u043B" ? false : !enabled;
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
            `${t(ctx.config.language, "envVars")} <code>TELEGRAM_BOT_TOKEN</code> \xB7 <code>TELEGRAM_CHAT_ID=${escapeHtml(ctx.config.telegram.chatId)}</code>`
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
          error: escapeHtml(truncate(message, 300))
        })
      );
    } catch {
    }
  }
}
function incomingFile(msg) {
  if (msg.photo && msg.photo.length > 0) {
    const largest = [...msg.photo].sort(
      (a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0)
    )[0];
    return {
      fileId: largest.file_id,
      name: `photo-${msg.message_id}.jpg`,
      mime: "image/jpeg",
      size: largest.file_size,
      kind: "photo"
    };
  }
  const doc = msg.document ?? msg.video ?? msg.animation ?? msg.video_note ?? msg.audio;
  if (doc) {
    const kind = msg.document ? "document" : msg.video ? "video" : msg.animation ? "animation" : msg.video_note ? "video_note" : "audio";
    return {
      fileId: doc.file_id,
      name: ("file_name" in doc ? doc.file_name : void 0) ?? `${kind}-${msg.message_id}.${kind === "document" || kind === "audio" ? "bin" : "mp4"}`,
      mime: doc.mime_type ?? (kind === "audio" ? "audio/mpeg" : "video/mp4"),
      size: doc.file_size,
      kind
    };
  }
  if (msg.voice) {
    return {
      fileId: msg.voice.file_id,
      name: `voice-${msg.message_id}.ogg`,
      mime: msg.voice.mime_type ?? "audio/ogg",
      size: msg.voice.file_size,
      kind: "voice"
    };
  }
  return void 0;
}
function attachmentPrompt(lang, file, caption) {
  const text2 = caption?.trim();
  if (text2) return text2;
  if (file.kind === "voice" || file.kind === "audio") return t(lang, "attachVoicePrompt");
  if (file.kind === "video" || file.kind === "animation" || file.kind === "video_note") {
    return t(lang, "attachVideoPrompt");
  }
  return t(lang, "attachOnlyPrompt");
}
var MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
var ALBUM_FLUSH_MS = 1200;
var albumBuffers = /* @__PURE__ */ new Map();
async function latestSessionTarget(ctx) {
  const scope = ctx.activeProject ? dirKey(ctx.activeProject.directory) : void 0;
  const latest = (await listAllSessions(ctx)).filter((session) => typeof session.id === "string" && !session.parentID).filter(
    (session) => scope === void 0 || dirKey(session.location?.directory ?? session.directory ?? "") === scope
  ).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0];
  return latest ? { sessionID: latest.id, title: latest.title ?? latest.id, at: Date.now() } : void 0;
}
async function resolveAttachmentTarget(ctx, msg) {
  const replied = replyTargetOf(ctx, msg.reply_to_message?.message_id);
  if (replied) return { sessionID: replied, title: replied, at: Date.now() };
  const selected = ctx.selectedSession;
  if (selected && Date.now() - selected.at < DRAFT_TTL_MS) return selected;
  if (selected) ctx.selectedSession = void 0;
  return latestSessionTarget(ctx);
}
async function attachmentProject(ctx) {
  if (ctx.activeProject) {
    return {
      directory: ctx.activeProject.directory,
      label: ctx.activeProject.label,
      ...ctx.activeProject.alias ? { alias: ctx.activeProject.alias } : {}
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
async function downloadAttachment(ctx, lang, file) {
  if (file.size !== void 0 && file.size > MAX_ATTACHMENT_BYTES) {
    await ctx.telegram.sendMessage(t(lang, "attachTooBig"));
    return void 0;
  }
  let data;
  try {
    const filePath3 = await ctx.telegram.getFile(file.fileId);
    if (!filePath3) throw new Error("getFile returned no path");
    data = await ctx.telegram.downloadFile(filePath3);
  } catch (error) {
    ctx.logError(`attachment download failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "attachFailed"));
    return void 0;
  }
  if (data.length > MAX_ATTACHMENT_BYTES) {
    await ctx.telegram.sendMessage(t(lang, "attachTooBig"));
    return void 0;
  }
  return data;
}
function isAudioKind(file) {
  return file.kind === "voice" || file.kind === "audio";
}
async function transcribedPrompt(ctx, file, data, caption) {
  if (!isAudioKind(file) || !canTranscribe(ctx)) return void 0;
  const transcript = await transcribeAudio(ctx, {
    data,
    mime: file.mime,
    name: file.name
  });
  if (!transcript) return void 0;
  const text2 = caption?.trim();
  const label = t(ctx.config.language, "transcriptLabel");
  return text2 ? `${text2}

${label}
${transcript}` : transcript;
}
async function handleAttachment(ctx, msg) {
  const lang = ctx.config.language;
  const file = incomingFile(msg);
  if (!file) return;
  const target = await resolveAttachmentTarget(ctx, msg);
  const data = await downloadAttachment(ctx, lang, file);
  if (!data) return;
  const transcript = await transcribedPrompt(ctx, file, data, msg.caption);
  const text2 = transcript ?? attachmentPrompt(lang, file, msg.caption);
  const files = transcript ? void 0 : [{ uri: `data:${file.mime};base64,${data.toString("base64")}`, name: file.name }];
  try {
    if (target) {
      await promptSession(ctx, target.sessionID, await titleOf(ctx, target.sessionID), text2, files);
    } else {
      const project = await attachmentProject(ctx);
      await createTask(ctx, {
        alias: project.alias ?? project.label,
        project: { directory: project.directory, label: project.label },
        text: text2,
        ...files && files.length > 0 ? { files } : {}
      });
    }
    ctx.selectedSession = void 0;
  } catch (error) {
    ctx.logError(`attachment prompt failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "attachRejected"));
  }
}
function bufferAlbum(ctx, msg, file) {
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
function albumTimer(key) {
  const timer2 = setTimeout(() => {
    void flushAlbum(key).catch(() => void 0);
  }, ALBUM_FLUSH_MS);
  timer2.unref?.();
  return timer2;
}
async function flushAlbum(key) {
  const buffer = albumBuffers.get(key);
  if (!buffer) return;
  albumBuffers.delete(key);
  const ctx = buffer.ctx;
  const lang = ctx.config.language;
  const items = buffer.items;
  const first = items[0]?.msg;
  if (!first) return;
  const target = await resolveAttachmentTarget(ctx, first);
  const caption = items.map((item) => item.msg.caption?.trim()).find((value) => typeof value === "string" && value !== "");
  const files = [];
  for (const item of items) {
    const data = await downloadAttachment(ctx, lang, item.file);
    if (!data) continue;
    files.push({
      uri: `data:${item.file.mime};base64,${data.toString("base64")}`,
      name: item.file.name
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
        files
      });
    }
    ctx.selectedSession = void 0;
  } catch (error) {
    ctx.logError(`album prompt failed: ${String(error)}`);
    await ctx.telegram.sendMessage(t(lang, "attachRejected"));
  }
}
async function handleMessage(ctx, update) {
  const msg = update.message;
  if (!msg) return;
  if (!sameChat(ctx, msg.chat?.id)) return;
  if (!chatTypeAllowed(ctx, msg.chat?.type, msg.chat?.id)) return;
  if (!userAllowed(ctx, msg.from?.id)) return;
  if (typeof msg.text !== "string") {
    if (msg.photo || msg.document || msg.video || msg.video_note || msg.animation || msg.audio || msg.voice) {
      ctx.taskDraft = void 0;
      ctx.searchDraft = void 0;
      ctx.scheduleDraft = void 0;
      ctx.renameDraft = void 0;
      ctx.gitDraft = void 0;
      ctx.commandDraft = void 0;
      ctx.worktreeDraft = void 0;
      ctx.templateDraft = void 0;
      ctx.templateRename = void 0;
      ctx.templateEdit = void 0;
      ctx.scheduleEdit = void 0;
      ctx.fileBrowser = void 0;
      ctx.modelSearchDraft = void 0;
      const file = incomingFile(msg);
      if (file && bufferAlbum(ctx, msg, file)) return;
      await handleAttachment(ctx, msg);
    }
    return;
  }
  const lang = ctx.config.language;
  const text2 = msg.text.trim();
  lastUpdateAt = Date.now();
  const action = menuAction(ctx, text2);
  if (action) {
    await runMenuAction(ctx, action);
    return;
  }
  if (text2.startsWith("/")) {
    await handleCommand(ctx, text2, msg.chat.id);
    return;
  }
  if (ctx.modelSearchDraft) {
    const draft = ctx.modelSearchDraft;
    ctx.modelSearchDraft = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const query = truncate(text2.replace(/\s+/g, " ").trim(), 80);
    try {
      if (draft.kind === "task") {
        if (!ctx.taskDraft) {
          await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
          return;
        }
        await sendModelPicker(ctx, 0, query);
      } else if (draft.sessionID && /^ses_[A-Za-z0-9]+$/.test(draft.sessionID)) {
        ctx.sessionModelQueries ??= /* @__PURE__ */ new Map();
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
  const sessionID = replyTargetOf(ctx, msg.reply_to_message?.message_id);
  if (sessionID) {
    ctx.templateDraft = void 0;
    ctx.templateRename = void 0;
    ctx.templateEdit = void 0;
    ctx.scheduleEdit = void 0;
    try {
      await promptSession(ctx, sessionID, await titleOf(ctx, sessionID), text2);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", {
          error: escapeHtml(truncate(String(error), 200))
        })
      );
    }
    return;
  }
  if (ctx.renameDraft) {
    const draft = ctx.renameDraft;
    ctx.renameDraft = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text2 === "") return;
    try {
      await updateSession(ctx, draft.sessionID, { title: truncateTitle(text2) });
      ctx.sessionTitles.set(draft.sessionID, truncateTitle(text2));
      await ctx.telegram.sendMessage(t(lang, "renamedToast"));
      await sendSessionCard(ctx, draft.sessionID);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  if (ctx.worktreeDraft) {
    const draft = ctx.worktreeDraft;
    ctx.worktreeDraft = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text2 === "") return;
    try {
      const result = await gitWorktreeAdd(draft.directory, text2);
      if (result.ok) {
        await ctx.telegram.sendMessage(
          t(lang, "worktreeCreated", {
            branch: escapeHtml(truncate(text2.trim(), 80)),
            path: escapeHtml(truncate(result.path ?? "", 120))
          })
        );
        const alias = aliasForDirectory(ctx, draft.directory);
        await sendWorktrees(ctx, {
          directory: draft.directory,
          ...alias ? { alias } : {},
          project: draft.project,
          ...draft.sessionID ? { sessionID: draft.sessionID } : {}
        });
      } else if (result.output === WORKTREE_BAD_BRANCH) {
        await ctx.telegram.sendMessage(
          t(lang, "worktreeBadBranch", {
            name: `<b>${escapeHtml(truncate(text2.trim(), 80))}</b>`
          })
        );
      } else if (result.output === WORKTREE_PATH_EXISTS) {
        await ctx.telegram.sendMessage(
          t(lang, "worktreePathExists", {
            path: escapeHtml(truncate(result.path ?? "", 120))
          })
        );
      } else {
        await ctx.telegram.sendMessage(
          t(lang, "worktreeCreateFailed", {
            error: escapeHtml(truncate(result.output, 300))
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
  if (ctx.gitDraft) {
    const draft = ctx.gitDraft;
    ctx.gitDraft = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text2 === "") return;
    try {
      const result = await gitCommit(draft.directory, text2);
      await ctx.telegram.sendMessage(
        result.ok ? t(lang, "gitCommitted") : t(lang, "gitCommitFailed", {
          error: escapeHtml(truncate(result.output, 300))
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
  if (ctx.commandDraft) {
    const draft = ctx.commandDraft;
    ctx.commandDraft = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    try {
      await runCatalogEntry(ctx, draft.sessionID, draft.kind, draft.name, text2);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  if (ctx.searchDraft) {
    const draft = ctx.searchDraft;
    ctx.searchDraft = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text2 === "") return;
    try {
      if (draft.mode === "transcript") await sendFindResults(ctx, text2);
      else await sendSearchResults(ctx, text2);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  if (ctx.scheduleEdit) {
    const draft = ctx.scheduleEdit;
    ctx.scheduleEdit = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const job = loadScheduled(ctx.lockDir).find((item) => item.id === draft.id);
    if (!job) {
      await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
      return;
    }
    if (text2 === "") return;
    replaceScheduled(ctx.lockDir, { ...job, text: text2 });
    await sendScheduledJob(ctx, draft.id);
    return;
  }
  if (ctx.templateEdit) {
    const draft = ctx.templateEdit;
    ctx.templateEdit = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const existing = loadTemplateList(ctx);
    if (!existing.some((item) => item.id === draft.id)) {
      await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
      return;
    }
    if (text2 === "") return;
    updateRuntimeSettings(ctx.lockDir, {
      templates: existing.map((item) => item.id === draft.id ? { ...item, text: text2 } : item)
    });
    await sendTemplateCard(ctx, draft.id);
    return;
  }
  if (ctx.templateRename) {
    const draft = ctx.templateRename;
    ctx.templateRename = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const name = truncate(text2.replace(/\s+/g, " ").trim(), 60);
    const existing = loadTemplateList(ctx);
    if (!existing.some((item) => item.id === draft.id)) {
      await ctx.telegram.sendMessage(t(lang, "expiredOrStale"));
      return;
    }
    if (name === "") return;
    updateRuntimeSettings(ctx.lockDir, {
      templates: existing.map((item) => item.id === draft.id ? { ...item, name } : item)
    });
    await sendTemplates(
      ctx,
      void 0,
      t(lang, "templateRenamed", { name: `<b>${escapeHtml(name)}</b>` })
    );
    return;
  }
  if (ctx.templateDraft) {
    const draft = ctx.templateDraft;
    ctx.templateDraft = void 0;
    if (Date.now() - draft.at > DRAFT_TTL_MS) {
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    const name = truncate(text2.replace(/\s+/g, " ").trim(), 60);
    if (name === "") return;
    const existing = loadRuntimeSettings(ctx.lockDir).templates ?? [];
    let id = templateId();
    while (existing.some((item) => item.id === id)) id = templateId();
    const tpl = {
      id,
      name,
      ...draft.task,
      at: Date.now()
    };
    updateRuntimeSettings(ctx.lockDir, {
      templates: [...existing, tpl].slice(-50)
    });
    await sendTemplates(
      ctx,
      void 0,
      t(lang, "templateSaved", { name: `<b>${escapeHtml(name)}</b>` })
    );
    return;
  }
  const taskDraft = ctx.taskDraft;
  if (taskDraft) {
    if (Date.now() - taskDraft.at > DRAFT_TTL_MS) {
      ctx.taskDraft = void 0;
      await ctx.telegram.sendMessage(t(lang, "draftExpired"));
      return;
    }
    if (text2 === "") return;
    try {
      await sendTaskFromDraft(ctx, text2);
    } catch (error) {
      await ctx.telegram.sendMessage(
        t(lang, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      );
    }
    return;
  }
  const selected = ctx.selectedSession;
  if (!selected) return;
  ctx.selectedSession = void 0;
  if (Date.now() - selected.at > DRAFT_TTL_MS) {
    await ctx.telegram.sendMessage(t(lang, "draftExpired"));
    return;
  }
  try {
    await promptSession(ctx, selected.sessionID, selected.title, text2);
  } catch (error) {
    await ctx.telegram.sendMessage(
      t(lang, "commandFailed", {
        error: escapeHtml(truncate(String(error), 200))
      })
    );
  }
}
async function handleCallback(ctx, update) {
  const cb = update.callback_query;
  if (!cb?.message) return;
  if (!sameChat(ctx, cb.message.chat?.id)) return;
  if (!chatTypeAllowed(ctx, cb.message.chat?.type, cb.message.chat?.id)) return;
  if (!userAllowed(ctx, cb.from?.id)) return;
  const messageId = cb.message.message_id;
  const entry = messageId !== void 0 ? ctx.pending.get(messageId) : void 0;
  lastUpdateAt = Date.now();
  ctx.modelSearchDraft = void 0;
  if (cb.data?.startsWith("m:")) {
    const action = cb.data.slice(2);
    const known = [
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
      "help"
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
  if (cb.data === "live:on" || cb.data === "live:off") {
    const lang2 = ctx.config.language;
    try {
      if (cb.data === "live:on") {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        const error = await enableLive(ctx);
        if (error) await ctx.telegram.sendMessage(error);
      } else {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "liveDisabled"));
        await disableLive(ctx);
        await ctx.telegram.sendMessage(t(lang2, "liveDisabled"));
      }
      await sendStatus(ctx, messageId);
    } catch (error) {
      ctx.logError(`live toggle failed: ${String(error)}`);
    }
    return;
  }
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
  if (cb.data === "ap:prev" || cb.data === "ap:next") {
    try {
      const handled = await turnAnswerPage(
        ctx,
        messageId,
        cb.data === "ap:next" ? "next" : "prev"
      );
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        handled ? void 0 : t(ctx.config.language, "expiredOrStale")
      );
    } catch (error) {
      ctx.logError(`answer page failed: ${String(error)}`);
    }
    return;
  }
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
    ctx.taskDraft = void 0;
    const lang2 = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "sessionSelectedToast"));
      if (messageId !== void 0) {
        await ctx.telegram.editMessageText(
          messageId,
          t(lang2, "sessionsSelected", {
            session: `<b>${escapeHtml(truncate(title, 80))}</b>`
          }),
          {
            buttons: [
              [
                { text: t(lang2, "replyToButton"), callback_data: `ans:${sessionID}` },
                { text: t(lang2, "menuLast"), callback_data: `last:${sessionID}` }
              ],
              [
                { text: t(lang2, "manageButton"), callback_data: `sx:${sessionID}` },
                { text: t(lang2, "backToSessions"), callback_data: "slist" }
              ]
            ]
          }
        );
      }
    } catch (error) {
      ctx.logError(`session picker update failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("af:")) {
    const sessionID = cb.data.slice(3);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      const view = messageId === void 0 ? void 0 : ctx.answerPages.get(messageId);
      const text2 = view?.source ?? await lastAssistantText(ctx, sessionID);
      if (!text2) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "lastEmpty"));
        return;
      }
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "answerFileSent"));
      const title = view?.title ?? ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title ?? sessionID;
      await ctx.telegram.sendDocumentUpload(
        Buffer.from(text2.endsWith("\n") ? text2 : `${text2}
`, "utf8"),
        `opencode-answer-${sessionID}.md`,
        "text/markdown",
        t(ctx.config.language, "answerFileCaption", { session: escapeHtml(truncate(title, 80)) })
      );
    } catch (error) {
      ctx.logError(`answer file failed: ${String(error)}`);
    }
    return;
  }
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
  const catalogAction = /^(cmdl|cmdgo|cmda|skll|sklgo|sklarg):(ses_[A-Za-z0-9]+):(\d+)$/.exec(
    cb.data ?? ""
  );
  if (catalogAction) {
    const lang2 = ctx.config.language;
    const [, kind, sid, rawIndex] = catalogAction;
    const index = Number(rawIndex);
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      const data = await sessionCardData(ctx, sid);
      const directory = data.directory ?? ctx.root;
      if (!ctx.catalog || ctx.catalog.sessionID !== sid || dirKey(ctx.catalog.directory) !== dirKey(directory)) {
        await loadCatalog(ctx, sid, directory);
      }
      const catalog = ctx.catalog;
      if (!catalog) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      const target = { sessionID: sid, title: data.title, directory };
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
      const entry2 = isCommand ? catalog.commands[index] : catalog.skills[index];
      if (!entry2) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      if (kind === "cmda" || kind === "sklarg") {
        ctx.commandDraft = {
          sessionID: sid,
          name: entry2.name,
          kind: isCommand ? "command" : "skill",
          at: Date.now()
        };
        await ctx.telegram.sendMessage(
          t(lang2, "commandsAskArgs", { name: `<code>/${escapeHtml(entry2.name)}</code>` }),
          {
            buttons: [
              [
                { text: t(lang2, "cancelButton"), callback_data: "cancel" },
                menuButton(lang2)
              ]
            ]
          }
        );
        return;
      }
      try {
        await runCatalogEntry(
          ctx,
          sid,
          isCommand ? "command" : "skill",
          entry2.name,
          ""
        );
      } catch (error) {
        ctx.logError(`catalog run failed: ${String(error)}`);
        await ctx.telegram.sendMessage(
          t(lang2, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
        );
      }
    } catch (error) {
      ctx.logError(`catalog action failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("gh")) {
    const lang2 = ctx.config.language;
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
          issue ? t(lang2, "githubTakeAsk", { number: String(issue.number) }) : t(lang2, "menuProcessing")
        );
        try {
          await takeGithubIssue(ctx, index);
        } catch (error) {
          ctx.logError(`github take failed: ${String(error)}`);
          await ctx.telegram.sendMessage(
            t(lang2, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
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
  if (cb.data?.startsWith("wt:")) {
    const lang2 = ctx.config.language;
    const action = cb.data.slice(3);
    const match = /^(v|x|x!|t):(\d+)$/.exec(action);
    const index = match ? Number(match[2]) : -1;
    const view = ctx.worktreeView;
    const info = view ? {
      directory: view.directory,
      ...view.alias ? { alias: view.alias } : {},
      project: view.project,
      ...view.sessionID ? { sessionID: view.sessionID } : {}
    } : void 0;
    try {
      if (action === "list") {
        if (!view || !info) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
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
          ...view.sessionID ? { sessionID: view.sessionID } : {}
        };
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang2, "worktreeAskBranch", { project: escapeHtml(truncate(view.project, 60)) }),
          {
            buttons: [
              [{ text: t(lang2, "cancelButton"), callback_data: "cancel" }, menuButton(lang2)]
            ]
          }
        );
        return;
      }
      if (action === "pr") {
        if (!view || !info) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        const result = await gitWorktreePrune(view.directory);
        await ctx.telegram.sendMessage(
          result.ok ? t(lang2, "worktreePruned") : t(lang2, "worktreePruneFailed", {
            error: escapeHtml(truncate(result.output, 300))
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
        if (!await sendWorktreeCard(ctx, index, messageId)) {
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
        if (!await sendWorktreeRemoveConfirm(ctx, index, messageId)) {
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
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        const result = await gitWorktreeRemove(view.directory, wt.path);
        await ctx.telegram.sendMessage(
          result.ok ? t(lang2, "worktreeRemoved") : t(lang2, "worktreeRemoveFailed", {
            error: escapeHtml(truncate(result.output, 300))
          })
        );
        await sendWorktrees(ctx, info, messageId);
        return;
      }
      if (action.startsWith("t:")) {
        const wt = view?.worktrees[index];
        if (!view || !wt || wt.bare || wt.prunable !== void 0) {
          await staleCallbackAck(ctx, cb.id, messageId);
          return;
        }
        clearDrafts(ctx);
        const title = worktreeTitle(lang2, wt);
        ctx.taskDraft = {
          alias: view.alias ?? view.project,
          at: Date.now(),
          project: truncate(`${view.project} \xB7 ${title}`, 80),
          directory: wt.path
        };
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang2, "worktreeTaskAsk", {
            project: escapeHtml(truncate(view.project, 60)),
            branch: escapeHtml(truncate(title, 80))
          }),
          {
            buttons: [
              [{ text: t(lang2, "cancelButton"), callback_data: "cancel" }, menuButton(lang2)]
            ]
          }
        );
        return;
      }
      await staleCallbackAck(ctx, cb.id, messageId);
    } catch (error) {
      ctx.logError(`worktree action failed: ${String(error)}`);
      await ctx.telegram.sendMessage(
        t(lang2, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      ).catch(() => {
      });
    }
    return;
  }
  if (cb.data?.startsWith("sxwt:")) {
    const lang2 = ctx.config.language;
    const sid = cb.data.slice(5);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      const data = await sessionCardData(ctx, sid);
      const directory = data.directory ?? ctx.root;
      const alias = aliasForDirectory(ctx, directory);
      await sendWorktrees(
        ctx,
        {
          directory,
          ...alias ? { alias } : {},
          project: alias ?? projectLabel(directory),
          sessionID: sid
        },
        messageId
      );
    } catch (error) {
      ctx.logError(`worktrees open failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("sms:") || cb.data?.startsWith("smq:")) {
    const lang2 = ctx.config.language;
    const sid = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      if (cb.data.startsWith("smq:")) {
        ctx.sessionModelQueries ??= /* @__PURE__ */ new Map();
        ctx.sessionModelQueries.delete(sid);
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        await sendSessionModelPicker(ctx, sid, 0, messageId, "");
        return;
      }
      ctx.modelSearchDraft = { kind: "session", sessionID: sid, at: Date.now() };
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
      await ctx.telegram.sendMessage(t(lang2, "modelSearchAsk"), {
        buttons: [
          [
            { text: t(lang2, "backButton"), callback_data: `sxml:${sid}`.slice(0, 64) },
            { text: t(lang2, "cancelButton"), callback_data: "cancel" }
          ]
        ]
      });
    } catch (error) {
      ctx.logError(`model search failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data && /^sx(ctl|ml|ms|me|ef|ag|as|ex|gi|gc|gp|fb):/.test(cb.data)) {
    const lang2 = ctx.config.language;
    const body = cb.data;
    const parts = body.split(":");
    const sid = body.startsWith("sxctl:") ? body.slice(6) : body.startsWith("sxml:") || body.startsWith("sxms:") || body.startsWith("sxme:") || body.startsWith("sxag:") || body.startsWith("sxas:") ? parts[1] ?? "" : body.slice(5);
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
        await sendSessionModelPicker(
          ctx,
          sid,
          Number.isFinite(page) ? page : 0,
          messageId,
          parts[2] === void 0 ? "" : void 0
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
            model: { id: model.modelID, providerID: model.providerID }
          });
          const providers = await providersFor(ctx, data.directory);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang2, "modelApplied", { name: displayModel(providers, model) })
          );
          await sendSessionControls(ctx, sid, messageId);
        } catch (error) {
          ctx.logError(`model switch failed: ${String(error)}`);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang2, "modelFailed", { error: truncate(String(error), 100) }),
            { alert: true }
          );
        }
        return;
      }
      if (body.startsWith("sxef:")) {
        const data = await sessionCardData(ctx, sid);
        const models = await modelsFor(ctx, data.directory);
        const current = data.known?.model;
        const index = current ? models.findIndex(
          (model) => model.modelID === current.id && model.providerID === current.providerID
        ) : -1;
        if (index < 0 || modelVariantIds(models[index]).length === 0) {
          await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "effortUnavailable"), {
            alert: true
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
        let variant;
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
              ...variant ? { variant } : {}
            }
          });
          const providers = await providersFor(ctx, data.directory);
          const name = displayModel(providers, model) + (variant ? ` \xB7 ${variantLabel(lang2, variant)}` : "");
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang2, "modelApplied", { name })
          );
          await sendSessionControls(ctx, sid, messageId);
        } catch (error) {
          ctx.logError(`model switch failed: ${String(error)}`);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang2, "modelFailed", { error: truncate(String(error), 100) }),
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
            t(lang2, "agentApplied", { name: agent.name ?? agent.id })
          );
          await sendSessionControls(ctx, sid, messageId);
        } catch (error) {
          ctx.logError(`agent switch failed: ${String(error)}`);
          await ctx.telegram.answerCallbackQuery(
            cb.id,
            t(lang2, "agentFailed", { error: truncate(String(error), 100) }),
            { alert: true }
          );
        }
        return;
      }
      if (body.startsWith("sxex:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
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
          at: Date.now()
        };
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "gitCommitButton"));
        await ctx.telegram.sendMessage(
          t(lang2, "gitAskMessage", { project: `<b>${escapeHtml(projectLabel(directory))}</b>` }),
          { buttons: [[{ text: t(lang2, "cancelButton"), callback_data: "cancel" }]] }
        );
        return;
      }
      if (body.startsWith("sxgp:")) {
        await ctx.telegram.answerCallbackQuery(cb.id);
        if (messageId !== void 0) {
          await ctx.telegram.editMessageText(messageId, t(lang2, "gitPushConfirm"), {
            buttons: [
              [
                { text: t(lang2, "confirmYes"), callback_data: `sxgp!:${sid}`.slice(0, 64) },
                { text: t(lang2, "cancelButton"), callback_data: `sxgi:${sid}`.slice(0, 64) }
              ]
            ]
          });
        }
        return;
      }
      await staleCallbackAck(ctx, cb.id, messageId);
    } catch (error) {
      ctx.logError(`session controls failed: ${String(error)}`);
      await ctx.telegram.sendMessage(
        t(lang2, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      ).catch(() => {
      });
    }
    return;
  }
  if (cb.data?.startsWith("sxgp!:")) {
    const lang2 = ctx.config.language;
    const sid = cb.data.slice(6);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      const data = await sessionCardData(ctx, sid);
      const result = await gitPush(data.directory ?? ctx.root);
      await ctx.telegram.sendMessage(
        result.ok ? t(lang2, "gitPushed") : t(lang2, "gitPushFailed", { error: escapeHtml(truncate(result.output, 300)) })
      );
      await sendGitPanel(ctx, sid, messageId);
    } catch (error) {
      ctx.logError(`git push failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("fbe:") || cb.data === "fbu") {
    const lang2 = ctx.config.language;
    const browser = ctx.fileBrowser;
    if (!browser) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      if (cb.data === "fbu") {
        const parent = path13.dirname(browser.rel);
        await sendProjectFiles(
          ctx,
          browser.sessionID,
          parent === "." ? "" : parent,
          messageId
        );
        return;
      }
      const index = Number(cb.data.slice(4));
      const entry2 = browser.entries[index];
      if (!entry2) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      if (entry2.dir) {
        const rel = browser.rel === "" ? entry2.name : path13.join(browser.rel, entry2.name);
        await sendProjectFiles(ctx, browser.sessionID, rel, messageId);
      } else {
        await sendProjectFile(ctx, index);
      }
    } catch (error) {
      ctx.logError(`file browser action failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("sx")) {
    const lang2 = ctx.config.language;
    const body = cb.data;
    const sid = body.startsWith("sxm:") ? body.split(":")[1] ?? "" : body.slice(body.indexOf(":") + 1);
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
        ctx.selectedSession = void 0;
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "renameButton"));
        const title = await titleOf(ctx, sid);
        await ctx.telegram.sendMessage(
          t(lang2, "renameAsk", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
          { buttons: [[{ text: t(lang2, "cancelButton"), callback_data: "cancel" }]] }
        );
        return;
      }
      if (body.startsWith("sxa:")) {
        const data = await sessionCardData(ctx, sid);
        await updateSession(ctx, sid, { archived: !data.archived });
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          t(lang2, data.archived ? "unarchivedToast" : "archivedToast")
        );
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxc:")) {
        await compactSession(ctx, sid);
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "compactQueued"));
        return;
      }
      if (body.startsWith("sxf:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        const forked = await forkSession(ctx, sid);
        if (forked?.id) {
          if (forked.title) ctx.sessionTitles.set(forked.id, forked.title);
          await ctx.telegram.sendMessage(
            t(lang2, "forkCreated", {
              session: `<code>${escapeHtml(forked.id)}</code>`
            }),
            { buttons: [[{ text: t(lang2, "replyToButton"), callback_data: `ans:${forked.id}` }]] }
          );
        }
        return;
      }
      if (body.startsWith("sxu:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        await undoLastTurn(ctx, sid);
        await ctx.telegram.sendMessage(t(lang2, "undoDone"));
        return;
      }
      if (body.startsWith("sxd!:")) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        await deleteSession(ctx, sid);
        ctx.sessionTitles.delete(sid);
        if (messageId !== void 0) {
          await ctx.telegram.editMessageText(
            messageId,
            `<b>${escapeHtml(t(lang2, "deleteDone"))}</b>`
          );
        }
        return;
      }
      if (body.startsWith("sxd:")) {
        const title = await titleOf(ctx, sid);
        await ctx.telegram.answerCallbackQuery(cb.id);
        if (messageId !== void 0) {
          await ctx.telegram.editMessageText(
            messageId,
            t(lang2, "deleteConfirm", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
            {
              buttons: [
                [
                  { text: t(lang2, "confirmYes"), callback_data: `sxd!:${sid}` },
                  { text: t(lang2, "cancelButton"), callback_data: `sx:${sid}` }
                ]
              ]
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
          t(lang2, "muteToast", { until: formatMuteUntil(until, lang2) })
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
        const until = Date.now() + 3 * 36e5;
        addMute(ctx.lockDir, projectMuteKey(dirKey(data.directory)), until);
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          t(lang2, "muteToast", { until: formatMuteUntil(until, lang2) })
        );
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      if (body.startsWith("sxn:")) {
        const data = await sessionCardData(ctx, sid);
        clearMute(ctx.lockDir, sessionMuteKey(sid));
        if (data.directory) clearMute(ctx.lockDir, projectMuteKey(dirKey(data.directory)));
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "unmuteToast"));
        await sendSessionCard(ctx, sid, messageId);
        return;
      }
      await staleCallbackAck(ctx, cb.id, messageId);
    } catch (error) {
      ctx.logError(`session action failed: ${String(error)}`);
      await ctx.telegram.sendMessage(
        t(lang2, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      ).catch(() => {
      });
    }
    return;
  }
  if (cb.data?.startsWith("pat:")) {
    const lang2 = ctx.config.language;
    const sid = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      const files = await sessionDiff(ctx, sid);
      if (files.length === 0) {
        await ctx.telegram.sendMessage(t(lang2, "diffEmpty"));
        return;
      }
      const body = files.map((file) => {
        const head = `diff --git a/${file.file} b/${file.file}`;
        return file.patch?.trim() ? `${head}
${file.patch.trim()}` : head;
      }).join("\n\n");
      const title = await titleOf(ctx, sid);
      await ctx.telegram.sendDocumentUpload(
        Buffer.from(`${body}
`, "utf8"),
        `${sid}.patch`,
        "text/x-patch",
        t(lang2, "patchCaption", { session: escapeHtml(truncate(title, 60)) })
      );
    } catch (error) {
      ctx.logError(`patch download failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("sfile:")) {
    const lang2 = ctx.config.language;
    const parts = cb.data.split(":");
    const sid = parts[1] ?? "";
    const index = Number(parts[2]);
    if (!/^ses_[A-Za-z0-9]+$/.test(sid) || !Number.isInteger(index) || index < 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      const sessions = await listAllSessions(ctx);
      const info = sessions.find((session) => session.id === sid);
      const directory = info?.location?.directory ?? info?.directory ?? ctx.root;
      const files = await sessionDiff(ctx, sid);
      const file = files[index];
      if (!file) {
        await ctx.telegram.sendMessage(t(lang2, "diffEmpty"));
        return;
      }
      const absolute = path13.resolve(directory, file.file);
      const root = path13.resolve(directory);
      if (absolute !== root && !absolute.startsWith(root + path13.sep)) {
        await ctx.telegram.sendMessage(t(lang2, "fileMissing"));
        return;
      }
      let stat;
      try {
        stat = fs12.statSync(absolute);
      } catch {
        await ctx.telegram.sendMessage(t(lang2, "fileMissing"));
        return;
      }
      if (!stat.isFile()) {
        await ctx.telegram.sendMessage(t(lang2, "fileMissing"));
        return;
      }
      if (stat.size > 20 * 1024 * 1024) {
        await ctx.telegram.sendMessage(t(lang2, "attachTooBig"));
        return;
      }
      await ctx.telegram.sendDocumentUpload(
        fs12.readFileSync(absolute),
        path13.basename(absolute),
        "application/octet-stream",
        t(lang2, "fileCaption", { name: escapeHtml(path13.basename(absolute)) })
      );
    } catch (error) {
      ctx.logError(`file send failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "agn" || cb.data === "agw") {
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(ctx.config.language, "menuProcessing")
      );
      if (messageId !== void 0) {
        await ctx.telegram.deleteMessage(messageId).catch(() => false);
      }
      await repeatLastTask(ctx, cb.data === "agw" ? 36e5 : 0);
    } catch (error) {
      ctx.logError(`repeat task failed: ${String(error)}`);
      await ctx.telegram.sendMessage(
        t(ctx.config.language, "commandFailed", {
          error: escapeHtml(truncate(String(error), 200))
        })
      ).catch(() => {
      });
    }
    return;
  }
  if (cb.data?.startsWith("ans:")) {
    const sessionID = cb.data.slice(4);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang2 = ctx.config.language;
    const title = ctx.sessionTitles.get(sessionID) ?? (await sessionInfo(ctx, sessionID))?.title;
    if (!title) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.taskDraft = void 0;
    ctx.templateDraft = void 0;
    ctx.selectedSession = { sessionID, title, at: Date.now() };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "sessionSelectedToast"));
      await ctx.telegram.sendMessage(
        t(lang2, "replyAskText", { session: `<b>${escapeHtml(truncate(title, 80))}</b>` }),
        { buttons: [[menuButton(lang2), { text: t(lang2, "cancelButton"), callback_data: "cancel" }]] }
      );
    } catch (error) {
      ctx.logError(`reply prompt failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("tproj:")) {
    const lang2 = ctx.config.language;
    const alias = cb.data.slice(6);
    const project = await resolveProject(ctx, alias);
    if (!project) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.selectedSession = void 0;
    ctx.templateDraft = void 0;
    ctx.taskModelQuery = void 0;
    ctx.modelSearchDraft = void 0;
    ctx.taskDraft = {
      alias: project.alias ?? alias,
      at: Date.now(),
      project: project.label
    };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      await sendTaskSetup(ctx, messageId);
    } catch (error) {
      ctx.logError(`task picker update failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("proj:")) {
    const lang2 = ctx.config.language;
    const token = cb.data.slice(5);
    try {
      if (token === "all") {
        ctx.activeProject = void 0;
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "projectAllSelected"));
        if (messageId !== void 0) {
          await ctx.telegram.editMessageText(
            messageId,
            `<b>${t(lang2, "projectAllSelected")}</b>`,
            {
              buttons: [
                [
                  menuButton(lang2),
                  { text: t(lang2, "menuSessions"), callback_data: "m:sessions" },
                  { text: t(lang2, "menuStats"), callback_data: "m:stats" }
                ]
              ]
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
        label: project.label
      };
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang2, "projectSelected", { project: project.label })
      );
      if (messageId !== void 0) {
        await ctx.telegram.editMessageText(
          messageId,
          [
            t(lang2, "projectSelected", { project: `<b>${escapeHtml(project.label)}</b>` }),
            t(lang2, "projectHint")
          ].join("\n"),
          {
            buttons: [
              [
                menuButton(lang2),
                { text: t(lang2, "menuSessions"), callback_data: "m:sessions" },
                { text: t(lang2, "menuStats"), callback_data: "m:stats" }
              ]
            ]
          }
        );
      }
    } catch (error) {
      ctx.logError(`project picker failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "settings") {
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`settings panel failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("evt:")) {
    const lang2 = ctx.config.language;
    const key = cb.data.slice(4);
    if (key !== "permission" && key !== "question" && key !== "idle" && key !== "error" && key !== "usage") {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const saved = loadRuntimeSettings(ctx.lockDir);
    const next = !ctx.config.events[key];
    ctx.config.events[key] = next;
    updateRuntimeSettings(ctx.lockDir, {
      events: { ...saved.events, [key]: next }
    });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "settingsSaved"));
      await sendSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`settings toggle failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("set:")) {
    const lang2 = ctx.config.language;
    const key = cb.data.slice(4);
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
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
  if (cb.data === "dlv:steer" || cb.data === "dlv:queue") {
    const lang2 = ctx.config.language;
    const mode = cb.data === "dlv:queue" ? "queue" : "steer";
    ctx.config.delivery = mode;
    updateRuntimeSettings(ctx.lockDir, { delivery: mode });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang2, mode === "queue" ? "deliveryQueueSaved" : "deliverySteerSaved")
      );
      await sendDeliverySettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`delivery setting failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("quiet:")) {
    const lang2 = ctx.config.language;
    const code = cb.data.slice(6);
    const windows = {
      night: { start: "22:00", end: "08:00" },
      late: { start: "23:00", end: "07:00" },
      midnight: { start: "00:00", end: "07:00" }
    };
    try {
      if (code === "off") {
        updateRuntimeSettings(ctx.lockDir, { quiet: void 0 });
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "quietOffToast"));
      } else if (windows[code]) {
        const window = windows[code];
        updateRuntimeSettings(ctx.lockDir, { quiet: window });
        await ctx.telegram.answerCallbackQuery(
          cb.id,
          t(lang2, "quietApplied", { range: `${window.start}\u2013${window.end}` })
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
  if (cb.data?.startsWith("ctx:")) {
    const lang2 = ctx.config.language;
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
        percent > 0 ? t(lang2, "contextApplied", { percent: String(Math.round(percent)) }) : t(lang2, "contextOff")
      );
      await sendContextSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`context setting failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("bg:")) {
    const lang2 = ctx.config.language;
    const parts = cb.data.split(":");
    const amount = Number(parts[2]);
    if (parts[1] !== "s" && parts[1] !== "d" || !Number.isFinite(amount) || amount < 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    if (parts[1] === "s") ctx.config.budget.sessionUsd = amount;
    else ctx.config.budget.dailyUsd = amount;
    updateRuntimeSettings(ctx.lockDir, { budget: { ...ctx.config.budget } });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "settingsSaved"));
      await sendBudgetSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`budget setting failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "dig:day" || cb.data === "dig:yest" || cb.data === "dig:week") {
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      const period = cb.data === "dig:week" ? "week" : cb.data === "dig:yest" ? "yesterday" : "day";
      await sendDigest(ctx, period, messageId);
    } catch (error) {
      ctx.logError(`digest refresh failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("dg:")) {
    const lang2 = ctx.config.language;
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
        ctx.config.digest.enabled ? t(lang2, "digestApplied", { time: ctx.config.digest.at }) : t(lang2, "settingsSaved")
      );
      await sendDigestSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`digest setting failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "pg:on" || cb.data === "pg:off") {
    const lang2 = ctx.config.language;
    const enabled = cb.data === "pg:on";
    ctx.config.progress.enabled = enabled;
    updateRuntimeSettings(ctx.lockDir, { progress: { enabled } });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang2, enabled ? "progressEnabledToast" : "progressDisabledToast")
      );
      await sendProgressSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`progress setting failed: ${String(error)}`);
    }
    return;
  }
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
  if (cb.data === "tts:on" || cb.data === "tts:off") {
    const lang2 = ctx.config.language;
    const enabled = cb.data === "tts:on";
    ctx.config.tts.enabled = enabled;
    if (!enabled) ctx.config.tts.auto = false;
    updateRuntimeSettings(ctx.lockDir, {
      tts: { enabled, auto: ctx.config.tts.auto }
    });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang2, enabled ? "ttsEnabledToast" : "ttsDisabledToast")
      );
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts toggle failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "tts:auto:on" || cb.data === "tts:auto:off") {
    const lang2 = ctx.config.language;
    const auto = cb.data === "tts:auto:on";
    ctx.config.tts.auto = auto;
    if (auto) ctx.config.tts.enabled = true;
    updateRuntimeSettings(ctx.lockDir, {
      tts: { auto, enabled: ctx.config.tts.enabled }
    });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang2, auto ? "ttsAutoOn" : "ttsAutoOff")
      );
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts auto toggle failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "tts:digest:on" || cb.data === "tts:digest:off") {
    const lang2 = ctx.config.language;
    const digestSpeech = cb.data === "tts:digest:on";
    ctx.config.tts.digest = digestSpeech;
    if (digestSpeech) ctx.config.tts.enabled = true;
    updateRuntimeSettings(ctx.lockDir, {
      tts: { digest: digestSpeech, enabled: ctx.config.tts.enabled }
    });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang2, digestSpeech ? "ttsDigestEnabled" : "ttsDigestDisabled")
      );
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts digest toggle failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("ttv:")) {
    const lang2 = ctx.config.language;
    const voice = cb.data.slice(4);
    if (!ttsVoiceChoices(lang2).some((choice) => choice.id === voice)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.config.tts.voice = voice;
    updateRuntimeSettings(ctx.lockDir, { tts: { voice } });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "ttsVoiceApplied", { voice }));
      await sendTtsSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`tts voice failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("idl:")) {
    const lang2 = ctx.config.language;
    const ms = Number(cb.data.slice(4));
    if (!Number.isFinite(ms) || ms < 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    ctx.config.idleCooldownMs = ms;
    updateRuntimeSettings(ctx.lockDir, { idleCooldownMs: ms });
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "settingsSaved"));
      await sendIdleSettings(ctx, messageId);
    } catch (error) {
      ctx.logError(`idle setting failed: ${String(error)}`);
    }
    return;
  }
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
    const lang2 = ctx.config.language;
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
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      let outcome;
      try {
        outcome = await runScheduledNow(ctx, jobID);
      } catch (error) {
        ctx.logError(`scheduled run now failed: ${String(error)}`);
        outcome = "ok";
        await ctx.telegram.sendMessage(
          t(lang2, "commandFailed", {
            error: escapeHtml(truncate(String(error), 200))
          })
        ).catch(() => {
        });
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
    const lang2 = ctx.config.language;
    const parts = cb.data.split(":");
    const jobID = parts[1] ?? "";
    const mode = parts[2] ?? "1h";
    const job = loadScheduled(ctx.lockDir).find((item) => item.id === jobID);
    if (!job) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const now = Date.now();
    let at;
    let toastKey;
    if (mode === "1h" || mode === "") {
      at = now + 36e5;
      toastKey = "scheduleSnoozed";
    } else if (mode === "3h") {
      at = now + 3 * 36e5;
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
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, toastKey));
      await sendScheduledJob(ctx, jobID, messageId);
    } catch (error) {
      ctx.logError(`scheduled snooze failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("sche:")) {
    const lang2 = ctx.config.language;
    const jobID = cb.data.slice(5);
    if (!jobID || !loadScheduled(ctx.lockDir).some((item) => item.id === jobID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    clearDrafts(ctx);
    ctx.scheduleEdit = { id: jobID, at: Date.now() };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      await ctx.telegram.sendMessage(t(lang2, "scheduleEditAsk"));
    } catch (error) {
      ctx.logError(`scheduled edit start failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("schtpl:")) {
    const lang2 = ctx.config.language;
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
        ...job.agent !== void 0 ? { agent: job.agent } : {},
        ...job.model !== void 0 ? { model: job.model } : {},
        at: Date.now()
      },
      at: Date.now()
    };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      await ctx.telegram.sendMessage(t(lang2, "templateAskName"), {
        buttons: [
          [{ text: t(lang2, "cancelButton"), callback_data: "cancel" }, menuButton(lang2)]
        ]
      });
    } catch (error) {
      ctx.logError(`scheduled save template start failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("schj:")) {
    const lang2 = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id);
      await sendScheduledJob(ctx, cb.data.slice(5), messageId);
    } catch (error) {
      ctx.logError(`scheduled detail failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("schr:")) {
    const lang2 = ctx.config.language;
    const parts = cb.data.split(":");
    const jobID = parts[1] ?? "";
    const code = parts[2] ?? "";
    const job = loadScheduled(ctx.lockDir).find((item) => item.id === jobID);
    if (!job) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    let repeat = job.repeat;
    if (code === "off") repeat = void 0;
    else if (code === "1h") repeat = { kind: "every", minutes: 60 };
    else if (code === "d9") repeat = { kind: "daily", at: "09:00" };
    else {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const now = Date.now();
    const next = repeat ? nextRunAt({ ...job, repeat }, now) : void 0;
    const at = repeat && job.at <= now && next !== void 0 ? next : job.at;
    replaceScheduled(ctx.lockDir, { ...job, repeat, at });
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(
          lang2,
          code === "off" ? "scheduleRepeatOffToast" : code === "1h" ? "scheduleRepeatHourlyToast" : "scheduleRepeatDailyToast"
        )
      );
      await sendScheduledJob(ctx, jobID, messageId);
    } catch (error) {
      ctx.logError(`scheduled repeat failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("schd:")) {
    const lang2 = ctx.config.language;
    removeScheduled(ctx.lockDir, cb.data.slice(5));
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "scheduledCancelled"));
      await sendScheduledList(ctx, messageId);
    } catch (error) {
      ctx.logError(`scheduled cancel failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "tsa" || cb.data === "tsm" || cb.data === "tse" || cb.data === "tsw" || cb.data === "tsb" || cb.data === "tms" || cb.data === "tmq") {
    if (!ctx.taskDraft) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang2 = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      if (cb.data === "tsa") {
        ctx.modelSearchDraft = void 0;
        await sendAgentPicker(ctx);
      } else if (cb.data === "tsm") {
        ctx.modelSearchDraft = void 0;
        await sendModelPicker(ctx, 0, "");
      } else if (cb.data === "tse") {
        ctx.modelSearchDraft = void 0;
        await sendTaskEffortPicker(ctx);
      } else if (cb.data === "tms") {
        ctx.modelSearchDraft = { kind: "task", at: Date.now() };
        if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
        await ctx.telegram.sendMessage(t(lang2, "modelSearchAsk"), {
          buttons: [[{ text: "\u21A9\uFE0E", callback_data: "tsb" }]]
        });
      } else if (cb.data === "tmq") {
        ctx.modelSearchDraft = void 0;
        if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
        await sendModelPicker(ctx, 0, "");
      } else if (cb.data === "tsb") {
        ctx.modelSearchDraft = void 0;
        ctx.taskModelQuery = void 0;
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
    const lang2 = ctx.config.language;
    const key = cb.data.slice(3);
    if (key === "def") ctx.taskDraft.agent = void 0;
    else {
      const agent = ctx.taskAgents?.[Number(key)];
      if (!agent?.id) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      ctx.taskDraft.agent = agent.id;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "settingsSaved"));
      if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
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
    const lang2 = ctx.config.language;
    const key = cb.data.slice(3);
    let needsEffort = false;
    ctx.modelSearchDraft = void 0;
    ctx.taskModelQuery = void 0;
    if (key === "def") ctx.taskDraft.model = void 0;
    else {
      const model = ctx.taskModels?.[Number(key)];
      if (!model?.modelID || !model.providerID) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      ctx.taskDraft.model = {
        id: model.modelID,
        providerID: model.providerID,
        name: model.name ?? model.modelID
      };
      needsEffort = modelVariantIds(model).length > 0;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "settingsSaved"));
      if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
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
    const lang2 = ctx.config.language;
    const key = cb.data.slice(3);
    if (key === "def") {
      delete ctx.taskDraft.model.variant;
    } else {
      const variants = modelVariantIds(selectedTaskModel(ctx));
      const index = Number(key);
      const variant = Number.isInteger(index) && index >= 0 && index < variants.length ? variants[index] : void 0;
      if (!variant) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      ctx.taskDraft.model.variant = variant;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "settingsSaved"));
      if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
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
      if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
      await sendModelPicker(ctx, Number(page));
    } catch (error) {
      ctx.logError(`model page failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("sch:")) {
    const lang2 = ctx.config.language;
    const draft = ctx.scheduleDraft;
    if (!draft) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const now = Date.now();
    let at;
    if (cb.data === "sch:1h") at = now + 36e5;
    else if (cb.data === "sch:3h") at = now + 3 * 36e5;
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
    ctx.scheduleDraft = void 0;
    try {
      if (at <= now) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        if (messageId !== void 0) await ctx.telegram.deleteMessage(messageId).catch(() => false);
        await createTask(ctx, {
          alias: draft.alias,
          project: { directory: draft.directory, label: draft.project },
          text: draft.text,
          agent: draft.agent,
          model: draft.model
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
        model: draft.model
      });
      addScheduled(ctx.lockDir, job);
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "settingsSaved"));
      if (messageId !== void 0) {
        await ctx.telegram.editMessageText(
          messageId,
          t(lang2, "scheduledAdded", { when: `<b>${escapeHtml(formatWhen(ctx, at))}</b>` })
        );
      }
    } catch (error) {
      ctx.logError(`schedule choice failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("doit:") || cb.data?.startsWith("cont:") || cb.data?.startsWith("retry:")) {
    const sessionID = cb.data.slice(
      cb.data.startsWith("doit:") ? 5 : cb.data.startsWith("cont:") ? 5 : 6
    );
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang2 = ctx.config.language;
    try {
      const text2 = cb.data.startsWith("doit:") ? t(lang2, "doItPrompt") : cb.data.startsWith("cont:") ? t(lang2, "continuePrompt") : await lastUserText(ctx, sessionID);
      if (!text2) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "retryEmpty"));
        return;
      }
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      await promptSession(ctx, sessionID, await titleOf(ctx, sessionID), text2);
    } catch (error) {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "replyFailedRetry"));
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
  if (cb.data?.startsWith("files:")) {
    const sessionID = cb.data.slice(6);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      const count = await sendArtifacts(ctx, sessionID);
      const text2 = await lastAssistantText(ctx, sessionID);
      const linked = text2 && count < MAX_SENT ? await sendLinkedArtifacts(ctx, sessionID, text2, { limit: MAX_SENT - count }) : 0;
      if (count + linked === 0) {
        await ctx.telegram.sendMessage(t(ctx.config.language, "artifactsEmpty"));
      }
    } catch (error) {
      ctx.logError(`artifacts failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("speak:")) {
    const lang2 = ctx.config.language;
    const sessionID = cb.data.slice(6);
    if (!/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    try {
      if (!canSpeak(ctx)) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "ttsDisabled"));
        return;
      }
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "ttsPreparing"));
      const text2 = await lastAssistantText(ctx, sessionID);
      if (!text2) {
        await ctx.telegram.sendMessage(t(lang2, "ttsEmpty"));
        return;
      }
      const spoken = await sendSpokenAnswer(ctx, sessionID, text2);
      if (!spoken) await ctx.telegram.sendMessage(t(lang2, "ttsFailed"));
    } catch (error) {
      ctx.logError(`speak failed: ${String(error)}`);
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "ttsFailed")).catch(() => {
      });
    }
    return;
  }
  if (cb.data?.startsWith("act:")) {
    const lang2 = ctx.config.language;
    const payload = cb.data.slice(4);
    const cut = payload.indexOf(":");
    const kind = cut >= 0 ? payload.slice(0, cut) : payload;
    const sessionID = cut >= 0 ? payload.slice(cut + 1) : "";
    if (kind !== "t" && kind !== "c" && kind !== "r" || !/^ses_[A-Za-z0-9]+$/.test(sessionID)) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const text2 = kind === "t" ? t(lang2, "quickTestsPrompt") : kind === "c" ? t(lang2, "quickCommitPrompt") : t(lang2, "quickReviewPrompt");
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      await promptSession(ctx, sessionID, await titleOf(ctx, sessionID), text2);
    } catch (error) {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "replyFailedRetry"));
      ctx.logError(`quick action failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("st:")) {
    const lang2 = ctx.config.language;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      await sendStats(ctx, cb.data.slice(3));
    } catch (error) {
      ctx.logError(`stats menu failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("abort:")) {
    const lang2 = ctx.config.language;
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
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "abortedToast"));
      if (messageId !== void 0) {
        await ctx.telegram.editMessageText(
          messageId,
          t(lang2, "aborted", { session: escapeHtml(truncate(title, 80)) })
        );
      }
    } catch (error) {
      ctx.logError(`abort button failed: ${String(error)}`);
      await ctx.telegram.sendMessage(
        t(lang2, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
      ).catch(() => {
      });
    }
    return;
  }
  if (cb.data === "cancel") {
    const lang2 = ctx.config.language;
    ctx.selectedSession = void 0;
    ctx.taskDraft = void 0;
    ctx.worktreeDraft = void 0;
    ctx.templateDraft = void 0;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "cancelledToast"));
      if (messageId !== void 0) {
        await ctx.telegram.editMessageText(
          messageId,
          `<b>${escapeHtml(t(lang2, "cancelledToast"))}</b>`
        );
      }
    } catch (error) {
      ctx.logError(`cancel button failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data && (cb.data === "qdone" || cb.data.startsWith("qm:"))) {
    const formEntry = messageId !== void 0 ? ctx.pendingForms.get(messageId) : void 0;
    if (!formEntry || formEntry.fieldType !== "multiselect" || !formEntry.selected) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    const lang2 = ctx.config.language;
    if (cb.data === "qdone") {
      if (formEntry.selected.size < Math.max(1, formEntry.minItems ?? 1)) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "questionNeedOne"));
        return;
      }
      const choices = formEntry.options.filter((choice2) => formEntry.selected.has(choice2.value));
      await answerForm(ctx, messageId, formEntry, choices, cb.id);
      return;
    }
    const choice = formEntry.options[Number(cb.data.slice(3))];
    if (choice === void 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    if (formEntry.selected.has(choice.value)) {
      formEntry.selected.delete(choice.value);
    } else {
      if (formEntry.maxItems !== void 0 && formEntry.selected.size >= formEntry.maxItems) {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "questionTooMany"));
        return;
      }
      formEntry.selected.add(choice.value);
    }
    try {
      await ctx.telegram.answerCallbackQuery(
        cb.id,
        t(lang2, "questionSelected", { count: String(formEntry.selected.size) })
      );
      if (messageId !== void 0) {
        await ctx.telegram.editMessageText(
          messageId,
          formEntry.text ?? t(lang2, "question"),
          {
            buttons: questionButtons(lang2, formEntry.options, formEntry.skip === true, {
              multi: true,
              selected: formEntry.selected
            })
          }
        );
      }
    } catch (error) {
      ctx.logError(`multiselect toggle failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data && (cb.data === "qskip" || cb.data.startsWith("q:"))) {
    const formEntry = messageId !== void 0 ? ctx.pendingForms.get(messageId) : void 0;
    if (!formEntry) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    if (cb.data === "qskip") {
      await answerForm(ctx, messageId, formEntry, null, cb.id);
      return;
    }
    const choice = formEntry.options[Number(cb.data.slice(2))];
    if (choice === void 0) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    await answerForm(ctx, messageId, formEntry, choice, cb.id);
    return;
  }
  if (cb.data === "tpl:l") {
    ctx.templateDraft = void 0;
    ctx.templateRename = void 0;
    ctx.templateEdit = void 0;
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(ctx.config.language, "menuProcessing"));
      await sendTemplates(ctx, messageId);
    } catch (error) {
      ctx.logError(`templates list failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data === "tpl:s") {
    const lang2 = ctx.config.language;
    const snapshot = messageId !== void 0 ? ctx.taskSnapshots?.get(messageId) : void 0;
    if (!snapshot) {
      await staleCallbackAck(ctx, cb.id, messageId);
      return;
    }
    clearDrafts(ctx);
    ctx.templateDraft = { task: snapshot, at: Date.now() };
    try {
      await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
      await ctx.telegram.sendMessage(t(lang2, "templateAskName"), {
        buttons: [
          [{ text: t(lang2, "cancelButton"), callback_data: "cancel" }, menuButton(lang2)]
        ]
      });
    } catch (error) {
      ctx.logError(`template save start failed: ${String(error)}`);
    }
    return;
  }
  if (cb.data?.startsWith("tpl:v:") || cb.data?.startsWith("tpl:r:") || cb.data?.startsWith("tpl:w:") || cb.data?.startsWith("tpl:d:") || cb.data?.startsWith("tpl:n:") || cb.data?.startsWith("tpl:e:") || cb.data?.startsWith("tpl:t:")) {
    const lang2 = ctx.config.language;
    const action = cb.data[4];
    const id = cb.data.slice(6);
    ctx.templateDraft = void 0;
    ctx.templateRename = void 0;
    ctx.templateEdit = void 0;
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
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang2, "templateAskEdit", {
            name: `<b>${escapeHtml(truncate(tpl.name, 60))}</b>`
          }),
          {
            buttons: [
              [{ text: t(lang2, "cancelButton"), callback_data: "cancel" }, menuButton(lang2)]
            ]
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
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        await ctx.telegram.sendMessage(
          t(lang2, "templateAskRename", {
            name: `<b>${escapeHtml(truncate(tpl.name, 60))}</b>`
          }),
          {
            buttons: [
              [{ text: t(lang2, "cancelButton"), callback_data: "cancel" }, menuButton(lang2)]
            ]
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
        if (!await sendTemplateCard(ctx, id, messageId)) {
          await staleCallbackAck(ctx, cb.id, messageId);
        }
      } catch (error) {
        ctx.logError(`template card failed: ${String(error)}`);
      }
      return;
    }
    if (action === "r" || action === "w" || action === "t") {
      const claimKey = `${messageId ?? 0}:${action}:${id}`;
      if (!claimAction(ctx, claimKey)) {
        await staleCallbackAck(ctx, cb.id, messageId);
        return;
      }
      try {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "menuProcessing"));
        if (action === "w" || action === "t") {
          const now = Date.now();
          let at;
          if (action === "t") {
            const tomorrow = new Date(now);
            tomorrow.setDate(tomorrow.getDate() + 1);
            tomorrow.setHours(9, 0, 0, 0);
            if (tomorrow.getTime() <= now) tomorrow.setDate(tomorrow.getDate() + 1);
            at = tomorrow.getTime();
          } else {
            at = now + 36e5;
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
              model: tpl.model
            })
          );
          const confirmation = t(lang2, "scheduledAdded", {
            when: `<b>${escapeHtml(formatWhen(ctx, at))}</b>`
          });
          const edited = messageId !== void 0 ? await ctx.telegram.editMessageText(messageId, confirmation).then(() => true).catch(() => false) : false;
          if (!edited) await ctx.telegram.sendMessage(confirmation).catch(() => {
          });
          return;
        }
        if (messageId !== void 0) {
          await ctx.telegram.deleteMessage(messageId).catch(() => false);
        }
        await createTask(ctx, {
          alias: tpl.alias,
          project: { directory: tpl.directory, label: tpl.project },
          text: tpl.text,
          agent: tpl.agent,
          model: tpl.model
        });
      } catch (error) {
        ctx.logError(`template run failed: ${String(error)}`);
        await ctx.telegram.sendMessage(
          t(lang2, "commandFailed", { error: escapeHtml(truncate(String(error), 200)) })
        ).catch(() => {
        });
      }
      return;
    }
    if (action === "d") {
      const next = templates.filter((item) => item.id !== id);
      updateRuntimeSettings(ctx.lockDir, { templates: next });
      try {
        await ctx.telegram.answerCallbackQuery(cb.id, t(lang2, "templateDeleted"));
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
    await staleCallbackAck(ctx, cb.id, messageId);
    return;
  }
  const decision = DECISIONS[cb.data];
  if (!decision) {
    await reportOutcome(ctx, void 0, cb.id, t(ctx.config.language, "expiredOrStale"));
    return;
  }
  const lang = ctx.config.language;
  try {
    await replyPermission(ctx, entry.sessionID, entry.requestID, decision);
    ctx.pending.delete(messageId);
    const text2 = decision === "reject" ? t(lang, "doneRejected") : t(lang, "doneAllowed", { decision: decisionLabel(lang, decision) });
    await reportOutcome(ctx, messageId, cb.id, text2);
  } catch (error) {
    logReplyError(ctx, "permission reply", error);
    if (isSettledError(error)) {
      ctx.pending.delete(messageId);
      await reportOutcome(ctx, messageId, cb.id, t(lang, "answeredInTerminal"));
    } else {
      await reportOutcome(ctx, void 0, cb.id, t(lang, "replyFailedRetry"));
    }
  }
}
async function staleCallbackAck(ctx, callbackId, messageId) {
  await reportOutcome(
    ctx,
    messageId,
    callbackId,
    t(ctx.config.language, "expiredOrStale"),
    "italic"
  );
}
async function reportOutcome(ctx, messageId, callbackId, text2, style = "bold") {
  const escaped = escapeHtml(text2);
  const html = style === "italic" ? `<i>${escaped}</i>` : `<b>${escaped}</b>`;
  const results = await Promise.allSettled([
    ctx.telegram.answerCallbackQuery(callbackId, text2),
    ...messageId === void 0 ? [] : [ctx.telegram.editMessageText(messageId, html)]
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      ctx.logError(`tap feedback failed: ${String(result.reason)}`);
    }
  }
}
async function answerForm(ctx, messageId, formEntry, choice, callbackId) {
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
    rememberTelegramAnswer(ctx, formEntry.formID);
    const text2 = choice === null ? t(lang, "doneSkipped") : t(lang, "doneAnswered");
    await reportOutcome(ctx, messageId, callbackId, text2);
  } catch (error) {
    logReplyError(ctx, "question reply", error);
    if (isInvalidAnswerError(error)) {
      ctx.pendingForms.delete(messageId);
      await reportOutcome(ctx, messageId, callbackId, t(lang, "answerNotTappable"));
    } else if (isSettledError(error)) {
      ctx.pendingForms.delete(messageId);
      await reportOutcome(ctx, messageId, callbackId, t(lang, "answeredInTerminal"));
    } else {
      await reportOutcome(ctx, void 0, callbackId, t(lang, "replyFailedRetry"));
    }
  }
}
async function dispatch(ctx, update) {
  if (update.callback_query) {
    await handleCallback(ctx, update);
    return;
  }
  if (update.message) {
    await handleMessage(ctx, update);
    return;
  }
}
async function buildDigestText(ctx, since, span, header2, until) {
  const snapshot = await collectStats(ctx, since, until ?? Number.POSITIVE_INFINITY);
  const previous = await collectStats(ctx, since - span, since);
  return truncateHtml(
    formatDigest(snapshot, previous, ctx.config.language, header2),
    ctx.config.maxMessageChars
  );
}
async function sendDigest(ctx, period, messageId) {
  const lang = ctx.config.language;
  const now = Date.now();
  const midnight = localMidnight(now);
  let since;
  let until;
  let span;
  let header2;
  if (period === "yesterday") {
    since = localMidnight(midnight - 1);
    until = midnight;
    span = Math.max(1, until - since);
    header2 = t(lang, "digestYesterdayHeader");
  } else if (period === "week") {
    span = 7 * 864e5;
    since = now - span;
    header2 = t(lang, "digestWeeklyHeader");
  } else {
    span = Math.max(1, now - midnight);
    since = midnight;
    header2 = t(lang, "digestHeader");
  }
  const text2 = await buildDigestText(ctx, since, span, header2, until);
  const buttons = [
    [
      {
        text: `${period === "day" ? "\u2705 " : ""}${t(lang, "digestDayButton")}`,
        callback_data: "dig:day"
      },
      {
        text: `${period === "yesterday" ? "\u2705 " : ""}${t(lang, "digestYesterdayButton")}`,
        callback_data: "dig:yest"
      },
      {
        text: `${period === "week" ? "\u2705 " : ""}${t(lang, "digestWeekButton")}`,
        callback_data: "dig:week"
      }
    ],
    [menuButton(lang)]
  ];
  if (messageId !== void 0) {
    await ctx.telegram.editMessageText(messageId, text2, { buttons });
  } else {
    await ctx.telegram.sendMessage(text2, { buttons });
  }
}
function startDigestTimer(ctx, lockDir) {
  const digest = ctx.config.digest;
  if (!digest.enabled) return () => {
  };
  const [hour, minute] = digest.at.split(":").map((part) => Number(part));
  let stopped = false;
  const claim = (file) => {
    try {
      fs12.mkdirSync(lockDir, { recursive: true });
      fs12.writeFileSync(path13.join(lockDir, file), String(Date.now()), { flag: "wx" });
      return true;
    } catch {
      return false;
    }
  };
  const send = async (since, span, header2) => {
    const text2 = await buildDigestText(ctx, since, span, header2);
    await ctx.telegram.sendMessage(text2);
    if (ctx.config.tts.digest && canSpeak(ctx)) {
      const plain = htmlToPlain(text2).trim();
      if (plain !== "") {
        await sendSpokenText(ctx, plain, { silent: true }).catch(
          (error) => ctx.logError(`digest speech failed: ${String(error)}`)
        );
      }
    }
  };
  const tick = async () => {
    if (stopped || !ctx.interactive || ctx.silenced) return;
    if (quietActive(lockDir)) return;
    const now = /* @__PURE__ */ new Date();
    if (now.getHours() < hour || now.getHours() === hour && now.getMinutes() < minute) return;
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
          fs12.unlinkSync(path13.join(lockDir, dailyClaim));
        } catch {
        }
      }
    }
    if (!digest.weekly || now.getDay() !== 1) return;
    const weeklyClaim = `digest-week-${day}.lock`;
    if (!claim(weeklyClaim)) return;
    try {
      const since = Date.now() - 7 * 864e5;
      await send(since, 7 * 864e5, t(lang, "digestWeeklyHeader"));
    } catch (error) {
      ctx.logError(`weekly digest failed: ${String(error)}`);
      try {
        fs12.unlinkSync(path13.join(lockDir, weeklyClaim));
      } catch {
      }
    }
  };
  const timer2 = setInterval(() => void tick(), 6e4);
  timer2.unref?.();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer2);
  };
}
function withSoftTimeout(work, ms) {
  let timer2;
  return Promise.race([
    work,
    new Promise((resolve) => {
      timer2 = setTimeout(() => resolve(void 0), ms);
      timer2.unref?.();
    })
  ]).finally(() => {
    if (timer2) clearTimeout(timer2);
  });
}
async function sendCommandMenu(ctx) {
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
    { command: "help", description: t(lang, "commandHelp") }
  ];
  await withSoftTimeout(ctx.telegram.setMyCommands([]), 15e3);
  const ownerChatId = Number(ctx.config.telegram.chatId);
  await withSoftTimeout(
    ctx.telegram.setMyCommands(
      commands,
      Number.isFinite(ownerChatId) ? { type: "chat", chat_id: ownerChatId } : void 0
    ),
    15e3
  );
}
function startPoller(ctx, options = {}) {
  const namespace = tokenNamespace(ctx.config.telegram.botToken);
  const lockDir = options.lockDir ?? path13.join(defaultLockDir(), namespace);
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
  let heartbeat;
  const controller = new AbortController();
  const initial = readState(lockDir);
  let offset = initial.offset;
  const commit = (next) => {
    offset = next;
    writeState(lockDir, { offset, silenced: ctx.silenced });
  };
  if (initial.silenced) {
    ctx.silenced = true;
    ctx.log("resuming silenced state persisted by /stop");
  }
  warnOpenGroupChat(ctx);
  function setInteractive(value) {
    if (owned === value) return;
    owned = value;
    if (!value) commandsAttempted = false;
    ctx.interactive = value;
    try {
      options.onInteractiveChange?.(value);
    } catch (error) {
      ctx.logError(`interactive callback failed: ${String(error)}`);
    }
  }
  async function fetchUpdates() {
    const cycle = new AbortController();
    const relayAbort = () => cycle.abort();
    controller.signal.addEventListener("abort", relayAbort, { once: true });
    let watchdog;
    try {
      return await Promise.race([
        ctx.telegram.getUpdates(offset, longPoll, cycle.signal),
        new Promise((_, reject) => {
          watchdog = setTimeout(() => {
            cycle.abort();
            reject(new Error(`getUpdates hung for more than ${longPoll + 15}s`));
          }, (longPoll + 15) * 1e3);
          watchdog.unref?.();
        })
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
        const shared = readState(lockDir);
        if (shared.silenced !== ctx.silenced) ctx.silenced = shared.silenced;
        await sleep3(acquireDelay);
        continue;
      }
      if (!owned) {
        const shared = readState(lockDir);
        offset = Math.max(offset, shared.offset);
        ctx.silenced = shared.silenced;
      }
      setInteractive(true);
      if (!heartbeat) {
        heartbeat = setInterval(lock.heartbeat, 1e4);
        heartbeat.unref?.();
      }
      if (!commandsAttempted) {
        commandsAttempted = true;
        void sendCommandMenu(ctx).catch((error) => {
          ctx.logError(`setMyCommands failed: ${String(error)}`);
        });
      }
      try {
        const updates = await fetchUpdates();
        try {
          fs12.writeFileSync(
            path13.join(lockDir, "poll-mark.json"),
            JSON.stringify({ at: Date.now(), count: updates.length })
          );
        } catch {
        }
        for (const update of updates) {
          if (!running) break;
          const seenKey = `${namespace}:${update.update_id}`;
          if (seenUpdates.has(seenKey)) {
            commit(update.update_id + 1);
            continue;
          }
          if (seenUpdates.size >= SEEN_MAX2) {
            const oldest = seenUpdates.values().next().value;
            if (oldest !== void 0) seenUpdates.delete(oldest);
          }
          await dispatch(ctx, update);
          commit(update.update_id + 1);
          seenUpdates.add(seenKey);
        }
      } catch (error) {
        if (!running) break;
        if (error instanceof TelegramError && error.code === 409) {
          lock.release();
          setInteractive(false);
          await sleep3(standstill);
          continue;
        }
        ctx.logError(`getUpdates failed: ${String(error)}`);
        await sleep3(failureDelay);
      }
      if (running) await sleep3(pollInterval);
    }
  })().catch((error) => {
    ctx.logError(`poller crashed: ${String(error)}`);
  });
  return () => {
    running = false;
    controller.abort();
    stopDigest();
    setInteractive(false);
    const forceRelease = setTimeout(() => {
      if (heartbeat) clearInterval(heartbeat);
      lock.release();
    }, 9e4);
    forceRelease.unref?.();
    void loopDone.finally(() => {
      clearTimeout(forceRelease);
      if (heartbeat) clearInterval(heartbeat);
      lock.release();
    });
  };
}
function sleep3(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// src2/progress.ts
import fs13 from "node:fs";
import path14 from "node:path";
var HEARTBEAT_FILE = "heartbeat.json";
var TICK_MS = 15e3;
var TYPING_MS = 4e3;
var HEARTBEAT_FRESH_MS = 3e4;
var TYPING_FRESH_MS = 25e3;
function writeHeartbeat(lockDir, interactive) {
  try {
    fs13.mkdirSync(lockDir, { recursive: true });
    const target = path14.join(lockDir, HEARTBEAT_FILE);
    if (!interactive) {
      try {
        const current = JSON.parse(fs13.readFileSync(target, "utf8"));
        if (current.interactive === true && typeof current.at === "number" && Date.now() - current.at < HEARTBEAT_FRESH_MS) {
          return;
        }
      } catch {
      }
    }
    writeFileAtomic(
      target,
      JSON.stringify({ at: Date.now(), pid: process.pid, interactive })
    );
  } catch {
  }
}
function startProgress(ctx) {
  const lang = ctx.config.language;
  const entries = /* @__PURE__ */ new Map();
  let stopped = false;
  let busy = false;
  let inFlight;
  let runningCount = 0;
  let runningAt = 0;
  const cleanup = async () => {
    const ids = [...entries.values()].map((entry) => entry.messageId);
    entries.clear();
    await Promise.allSettled(ids.map((id) => ctx.telegram.deleteMessage(id)));
  };
  const tick = async () => {
    if (stopped || busy) return;
    busy = true;
    try {
      writeHeartbeat(ctx.lockDir, ctx.interactive);
      if (!ctx.interactive) {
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
        (session) => typeof session.id === "string" && !session.parentID && view.running.has(session.id)
      );
      const live = new Set(running.map((session) => session.id));
      const now = Date.now();
      for (const session of running) {
        if (stopped || !ctx.interactive) return;
        const title = session.title ?? session.id;
        const children = view.children.get(session.id) ?? [];
        const subagents = {
          count: children.length,
          cost: children.reduce((sum, child) => sum + Math.max(0, child.cost ?? 0), 0)
        };
        const cost = Math.max(0, session.cost ?? 0) + subagents.cost;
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
                    callback_data: `abort:${session.id}`
                  }
                ]
              ]
            }
          );
          if (messageId === void 0) continue;
          if (stopped || !ctx.interactive) {
            await ctx.telegram.deleteMessage(messageId);
            return;
          }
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
                      callback_data: `abort:${session.id}`
                    }
                  ]
                ]
              }
            );
          } catch (error) {
            ctx.logError(`progress edit failed: ${String(error)}`);
          }
        }
      }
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
  const runTick = () => {
    if (stopped || busy) return Promise.resolve();
    let run2;
    run2 = tick().finally(() => {
      if (inFlight === run2) inFlight = void 0;
    });
    inFlight = run2;
    return run2;
  };
  const typing = setInterval(() => {
    if (stopped || !ctx.interactive || ctx.silenced) return;
    if (runningCount === 0 || Date.now() - runningAt > TYPING_FRESH_MS) return;
    void ctx.telegram.sendChatAction("typing").catch(() => void 0);
  }, TYPING_MS);
  const timer2 = setInterval(() => void runTick(), TICK_MS);
  timer2.unref?.();
  typing.unref?.();
  void runTick();
  return () => {
    stopped = true;
    clearInterval(timer2);
    clearInterval(typing);
    const pending = inFlight;
    void (async () => {
      if (pending) {
        try {
          await pending;
        } catch {
        }
      }
      await cleanup();
    })();
  };
}

// src2/stream.ts
function subscribeEvents(client, signal) {
  const subscribe = client.event?.subscribe;
  if (!subscribe) return void 0;
  try {
    return subscribe.call(client.event, { signal });
  } catch {
  }
  try {
    return subscribe.call(client.event, signal);
  } catch {
  }
  try {
    return subscribe.call(client.event);
  } catch {
    return void 0;
  }
}
async function consumeEvents(stream, signal, onEvent, onError) {
  const iterator = stream[Symbol.asyncIterator]();
  let abortHandler;
  const aborted = new Promise((resolve) => {
    abortHandler = () => resolve({ done: true, value: void 0 });
    if (signal.aborted) abortHandler();
    else signal.addEventListener("abort", abortHandler, { once: true });
  });
  try {
    while (!signal.aborted) {
      const result = await Promise.race([iterator.next(), aborted]);
      if (result.done) return;
      await onEvent(result.value);
    }
  } catch (error) {
    if (!signal.aborted) onError(error);
  } finally {
    if (abortHandler) signal.removeEventListener("abort", abortHandler);
    try {
      await iterator.return?.();
    } catch {
    }
  }
}

// src2/app.ts
function noop() {
}
function logConfigFailure(rawOptions, error) {
  const logFile = resolveLogFile(rawOptions);
  const line = `configuration error: ${error instanceof Error ? error.message : String(error)}`;
  if (logFile) {
    try {
      fs14.appendFileSync(
        logFile,
        `${(/* @__PURE__ */ new Date()).toISOString()} [opencode-telegram-notify] ${line}
`
      );
    } catch {
    }
  }
  console.error(`[opencode-telegram-notify] ${line}`);
}
function createApp(client) {
  try {
    const config = loadConfig(client.options ?? {});
    return startConfigured(config, client);
  } catch (error) {
    const rawOptions = client.options ?? {};
    logConfigFailure(rawOptions, error);
    if (!(error instanceof ConfigError)) {
      console.error(`[opencode-telegram-notify] unexpected startup error: ${String(error)}`);
    }
    return { dispose: noop };
  }
}
function startConfigured(config, client) {
  const { log, logError } = createLogger(config.telegram.botToken, config.logFile);
  const root = resolvePath2(client.location?.directory ?? process.cwd());
  const lockDir = config.lockDir ?? join(defaultLockDir(), tokenNamespace(config.telegram.botToken));
  applyRuntimeConfig(lockDir, config);
  const telegram = new TelegramClient({
    token: config.telegram.botToken,
    chatId: config.telegram.chatId
  });
  let silenced = false;
  let interactive = false;
  let router;
  const ctx = {
    config,
    client,
    telegram,
    root,
    lockDir,
    project: basename2(root) || "opencode",
    sessionTitles: /* @__PURE__ */ new Map(),
    sessionAgents: /* @__PURE__ */ new Map(),
    sessionLookups: /* @__PURE__ */ new Set(),
    sessionParents: /* @__PURE__ */ new Map(),
    sessionDirs: /* @__PURE__ */ new Map(),
    pending: /* @__PURE__ */ new Map(),
    pendingForms: /* @__PURE__ */ new Map(),
    permMsgs: /* @__PURE__ */ new Map(),
    formMsgs: /* @__PURE__ */ new Map(),
    answerPages: /* @__PURE__ */ new Map(),
    get silenced() {
      return silenced;
    },
    set silenced(value) {
      silenced = value;
    },
    get interactive() {
      return interactive;
    },
    set interactive(value) {
      interactive = value;
    },
    log,
    logError
  };
  const controller = new AbortController();
  const stopPoller = startPoller(ctx, {
    lockDir,
    onInteractiveChange(value) {
      interactive = value;
      if (value) void router?.recover();
    }
  });
  router = createRouter(ctx, { autoRecover: false });
  if (interactive) void router.recover();
  const stopProgress = startProgress(ctx);
  const stopScheduler = startScheduler(ctx, lockDir);
  const settingsTimer = setInterval(() => {
    applyRuntimeConfig(lockDir, config);
  }, 15e3);
  settingsTimer.unref?.();
  const stream = subscribeEvents(client, controller.signal);
  if (!stream) {
    logError("client.event.subscribe() unavailable \u2014 notifications disabled");
  } else {
    void consumeEvents(
      stream,
      controller.signal,
      (envelope) => router?.handle(envelope),
      (error) => logError(`event stream ended: ${String(error)}`)
    );
  }
  return {
    dispose() {
      controller.abort();
      router?.dispose();
      clearInterval(settingsTimer);
      stopScheduler();
      stopProgress();
      stopPoller();
      interactive = false;
    }
  };
}

// src2/index.ts
function isPromiseLike(value) {
  return typeof value?.then === "function";
}
function start(client) {
  try {
    return createApp(client);
  } catch (error) {
    console.error(`[opencode-telegram-notify] failed to start: ${String(error)}`);
    return void 0;
  }
}
var index_default = {
  id: "opencode-telegram-notify",
  setup(clientInput) {
    if (!isPromiseLike(clientInput)) {
      const app2 = start(clientInput);
      return () => app2?.dispose();
    }
    let app;
    let disposed = false;
    void Promise.resolve(clientInput).then((client) => {
      if (disposed) return;
      const started = start(client);
      if (disposed) {
        started?.dispose();
        return;
      }
      app = started;
    }).catch((error) => {
      console.error(`[opencode-telegram-notify] plugin client unavailable: ${String(error)}`);
    });
    return () => {
      disposed = true;
      app?.dispose();
      app = void 0;
    };
  }
};
export {
  index_default as default
};
