/**
 * opencode-telegram-notify — zero-dependency Telegram Bot API client.
 *
 * Design rules:
 *  - no external bot framework (supply chain stays empty);
 *  - every network call has a timeout and tolerates failure without crashing opencode;
 *  - the bot token never appears in logs or thrown error messages;
 *  - sends are serialized via a single in-memory queue so bursts never collide.
 */

const API_BASE = "https://api.telegram.org/bot";
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 3;
/** Upper bound for Telegram 429 back-off: one response must never stall the queue. */
const DEFAULT_MAX_RETRY_AFTER_MS = 30_000;

/**
 * Clamp a Telegram `retry_after` value to milliseconds within a sane window.
 * Telegram usually sends 1-3 s; a huge or missing value must not hang the
 * serialized send queue behind one flaky call.
 */
export function boundedRetryAfter(
  seconds: number | undefined,
  maxMs: number = DEFAULT_MAX_RETRY_AFTER_MS
): number {
  return Math.min(Math.max((seconds ?? 3) * 1000, 1000), maxMs);
}

/** Redact any token fragment found in a string. */
export function redactToken(text: string, token: string): string {
  if (!token) return text;
  const head = token.split(":")[0] ?? token;
  return text.split(token).join("<redacted-token>").split(head).join("<redacted-id>");
}

export class TelegramError extends Error {
  constructor(
    message: string,
    readonly code?: number
  ) {
    super(message);
    this.name = "TelegramError";
  }
}

export interface TelegramUpdate {
  update_id: number;
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; username?: string; first_name?: string };
    message?: {
      message_id: number;
      chat: { id: number; type?: string };
      text?: string;
    };
  };
  message?: {
    message_id: number;
    chat: { id: number; type?: string };
    text?: string;
    /** Media captions arrive instead of `text` (photo/document/video). */
    caption?: string;
    photo?: { file_id: string; file_unique_id?: string; width?: number; height?: number; file_size?: number }[];
    document?: {
      file_id: string;
      file_name?: string;
      mime_type?: string;
      file_size?: number;
    };
    video?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
    /** Round "video message" (кружок). */
    video_note?: { file_id: string; mime_type?: string; file_size?: number };
    /** MP4/GIF animation; Telegram sends short silent videos this way. */
    animation?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
    audio?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
    voice?: { file_id: string; mime_type?: string; file_size?: number };
    from?: { id: number; username?: string; first_name?: string };
    /** Present when the message is a Telegram reply to another message. */
    reply_to_message?: { message_id: number };
    /** Several photos/videos sent as one album share this id. */
    media_group_id?: string;
  };
}

export interface InlineButton {
  text: string;
  callback_data: string;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface TelegramClientOptions {
  token: string;
  /** Destination chat (id can be negative for groups). */
  chatId: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  /** Internal/test knob: upper bound for 429 back-off sleeps (default 30 s). */
  maxRetryAfterMs?: number;
}

export class TelegramClient {
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly maxRetryAfterMs: number;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly options: TelegramClientOptions) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetryAfterMs = options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS;
  }

  /** Internal: one API call with timeout + bounded retries on 429/5xx/network. */
  private async request<T>(
    method: string,
    payload: Record<string, unknown>,
    opts: { timeoutMs?: number; retries?: number; signal?: AbortSignal; idempotent?: boolean } = {}
  ): Promise<T> {
    const url = `${API_BASE}${this.options.token}/${method}`;
    const JJ = Math.max(0, opts.retries ?? MAX_RETRIES);
    // Network timeouts and 5xx responses are ambiguous for non-idempotent
    // sends (Telegram may already have posted the message), so only retry them
    // for idempotent methods. 429 means the request was definitely rejected
    // and is always safe to retry.
    const idempotent = opts.idempotent === true;
    let lastError: unknown;
    for (let attempt = 0; attempt <= JJ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? this.timeoutMs);
      // An outer signal (caller dispose) aborts the in-flight attempt promptly.
      const onOuterAbort = (): void => controller.abort();
      if (opts.signal) {
        if (opts.signal.aborted) controller.abort();
        else opts.signal.addEventListener("abort", onOuterAbort, { once: true });
      }
      try {
        const res = await this.fetchImpl(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          result?: T;
          description?: string;
          parameters?: { retry_after?: number };
        };
        if (res.ok && body.ok && body.result !== undefined) {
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
        // 4xx: terminal, do not retry.
        throw new TelegramError(description, code);
      } catch (error) {
        lastError = error;
        if (error instanceof TelegramError) throw error; // terminal
        // Aborted from outside, or out of attempts: no point backing off.
        if (opts.signal?.aborted || attempt === JJ) break;
        // For non-idempotent sends, only retry clear pre-send failures (DNS or
        // connection refused, where the request never reached Telegram).
        if (!idempotent && !preSendFailure(error)) break;
        await sleep(500 * 2 ** attempt);
      } finally {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onOuterAbort);
      }
    }
    throw new TelegramError(
      redactToken(`telegram ${method} failed: ${String(lastError)}`, this.options.token)
    );
  }

  /** Queue a task so concurrent notifications never collide. */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /** Send a message; returns the created message id (for later edits). */
  sendMessage(
    text: string,
    options: {
      buttons?: InlineButton[][];
      silent?: boolean;
      keyboard?: string[][];
      /** Emergency fallback: send literal text, no HTML entities. */
      plain?: boolean;
    } = {}
  ): Promise<number | undefined> {
    return this.enqueue(async () => {
      const payload: Record<string, unknown> = {
        chat_id: this.options.chatId,
        text,
        ...(options.plain ? {} : { parse_mode: "HTML" }),
        disable_web_page_preview: true,
        disable_notification: options.silent === true,
      };
      if (options.keyboard?.length) {
        // Persistent reply keyboard: buttons send their label as plain text.
        payload.reply_markup = {
          keyboard: options.keyboard.map((row) => row.map((label) => ({ text: label }))),
          resize_keyboard: true,
          is_persistent: true,
        };
      } else if (options.buttons?.length) {
        payload.reply_markup = { inline_keyboard: options.buttons };
      }
      const result = await this.request<{ message_id: number }>("sendMessage", payload);
      return result?.message_id;
    });
  }

  /**
   * Telegram "typing…" hint. Deliberately bypasses the serialized send queue:
   * a burst of messages must not delay it, and a failed hint is harmless.
   */
  sendChatAction(action: "typing" = "typing"): Promise<void> {
    return this.request<boolean>(
      "sendChatAction",
      {
        chat_id: this.options.chatId,
        action,
      },
      { idempotent: true }
    ).then(() => undefined);
  }

  /** Edit a previously sent message (also replaces inline buttons). */
  editMessageText(
    messageId: number,
    text: string,
    options: { buttons?: InlineButton[][]; plain?: boolean } = {}
  ): Promise<void> {
    return this.enqueue(async () => {
      const payload: Record<string, unknown> = {
        chat_id: this.options.chatId,
        message_id: messageId,
        text,
        ...(options.plain ? {} : { parse_mode: "HTML" }),
        disable_web_page_preview: true,
      };
      payload.reply_markup = options.buttons?.length
        ? { inline_keyboard: options.buttons }
        : { inline_keyboard: [] };
      try {
        await this.request<boolean>("editMessageText", payload, { idempotent: true });
      } catch (error) {
        // Editing to identical content is a Telegram no-op, not a failure.
        if (error instanceof TelegramError && /message is not modified/i.test(error.message)) {
          return;
        }
        throw error;
      }
    });
  }

  /** Acknowledge a button press (hides the spinner, shows the toast). */
  answerCallbackQuery(callbackQueryId: string, text: string): Promise<void> {
    return this.enqueue(async () => {
      await this.request<boolean>(
        "answerCallbackQuery",
        {
          callback_query_id: callbackQueryId,
          text,
          show_alert: false,
        },
        { idempotent: true }
      );
    });
  }

  /** Bot identity; also a cheap latency probe for /diag. */
  getMe(): Promise<{ id?: number; username?: string; first_name?: string }> {
    return this.enqueue(() => this.request("getMe", {}, { idempotent: true }));
  }

  /** Long-poll updates. One consumer per bot token; conflict handling is upstream. */
  getUpdates(
    offset: number,
    longPollSeconds = 25,
    signal?: AbortSignal
  ): Promise<TelegramUpdate[]> {
    // Long polling needs a longer timeout than the server wait, and no retries:
    // the caller loop retries every cycle anyway.
    return this.request<TelegramUpdate[]>(
      "getUpdates",
      { offset, timeout: longPollSeconds, allowed_updates: ["callback_query", "message"] },
      { timeoutMs: (longPollSeconds + 5) * 1000, retries: 0, signal, idempotent: true }
    );
  }

  /** Send a photo by URL or file_id; returns the created message id. */
  sendPhoto(
    photo: string,
    caption: string,
    options: { buttons?: InlineButton[][]; silent?: boolean } = {}
  ): Promise<number | undefined> {
    return this.enqueue(async () => {
      const payload: Record<string, unknown> = {
        chat_id: this.options.chatId,
        photo,
        caption,
        parse_mode: "HTML",
        disable_notification: options.silent === true,
      };
      if (options.buttons?.length) payload.reply_markup = { inline_keyboard: options.buttons };
      const result = await this.request<{ message_id: number }>("sendPhoto", payload);
      return result?.message_id;
    });
  }

  /** Upload raw photo bytes (multipart/form-data). */
  sendPhotoUpload(
    data: Buffer,
    filename: string,
    mime: string,
    caption: string,
    options: { buttons?: InlineButton[][]; silent?: boolean } = {}
  ): Promise<number | undefined> {
    return this.enqueue(async () => {
      const result = await this.requestMultipart<{ message_id: number }>(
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
  sendDocument(
    document: string,
    caption: string,
    options: { buttons?: InlineButton[][]; silent?: boolean } = {}
  ): Promise<number | undefined> {
    return this.enqueue(async () => {
      const payload: Record<string, unknown> = {
        chat_id: this.options.chatId,
        document,
        caption,
        parse_mode: "HTML",
        disable_notification: options.silent === true,
      };
      if (options.buttons?.length) payload.reply_markup = { inline_keyboard: options.buttons };
      const result = await this.request<{ message_id: number }>("sendDocument", payload);
      return result?.message_id;
    });
  }

  /** Upload raw document bytes (multipart/form-data). */
  sendDocumentUpload(
    data: Buffer,
    filename: string,
    mime: string,
    caption: string,
    options: { buttons?: InlineButton[][]; silent?: boolean } = {}
  ): Promise<number | undefined> {
    return this.enqueue(async () => {
      const result = await this.requestMultipart<{ message_id: number }>(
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
  sendAudioUpload(
    data: Buffer,
    filename: string,
    mime: string,
    caption: string,
    options: { buttons?: InlineButton[][]; silent?: boolean } = {}
  ): Promise<number | undefined> {
    return this.enqueue(async () => {
      const result = await this.requestMultipart<{ message_id: number }>(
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
  private async requestMultipart<T>(
    method: string,
    fields: { caption?: string; silent?: boolean; buttons?: InlineButton[][] },
    fileField: string,
    data: Buffer,
    filename: string,
    mime: string
  ): Promise<T> {
    const url = `${API_BASE}${this.options.token}/${method}`;
    const form = new FormData();
    form.set("chat_id", this.options.chatId);
    if (fields.caption !== undefined) {
      form.set("caption", fields.caption);
      form.set("parse_mode", "HTML");
    }
    form.set("disable_notification", fields.silent === true ? "true" : "false");
    if (fields.buttons?.length) {
      form.set("reply_markup", JSON.stringify({ inline_keyboard: fields.buttons }));
    }
    form.set(fileField, new Blob([data], { type: mime || "application/octet-stream" }), filename);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const res = await this.fetchImpl(url, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: T;
        description?: string;
      };
      if (res.ok && body.ok && body.result !== undefined) return body.result;
      throw new TelegramError(
        redactToken(String(body.description ?? `HTTP ${res.status}`), this.options.token),
        res.status
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** Best-effort delete (used to clear progress messages). */
  deleteMessage(messageId: number): Promise<boolean> {
    return this.enqueue(async () => {
      try {
        await this.request<boolean>(
          "deleteMessage",
          {
            chat_id: this.options.chatId,
            message_id: messageId,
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
  pinChatMessage(messageId: number): Promise<void> {
    return this.enqueue(async () => {
      await this.request<boolean>(
        "pinChatMessage",
        {
          chat_id: this.options.chatId,
          message_id: messageId,
          disable_notification: true,
        },
        { idempotent: true }
      );
    });
  }

  /** Unpin one message; harmless when it was already unpinned or deleted. */
  unpinChatMessage(messageId: number): Promise<boolean> {
    return this.enqueue(async () => {
      try {
        await this.request<boolean>(
          "unpinChatMessage",
          {
            chat_id: this.options.chatId,
            message_id: messageId,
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
  async getFile(fileId: string): Promise<string | undefined> {
    const result = await this.request<{ file_path?: string }>(
      "getFile",
      { file_id: fileId },
      { idempotent: true }
    );
    return typeof result?.file_path === "string" ? result.file_path : undefined;
  }

  /** Download a file previously resolved with {@link getFile}. */
  async downloadFile(filePath: string): Promise<Buffer> {
    const url = `https://api.telegram.org/file/bot${this.options.token}/${filePath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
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
      clearTimeout(timer);
    }
  }

  /** Register the bot command menu (the ☰ menu button in Telegram). */
  setMyCommands(
    commands: { command: string; description: string }[],
    scope?: Record<string, unknown>
  ): Promise<boolean> {
    return this.enqueue(async () => {
      await this.request<boolean>(
        "setMyCommands",
        scope ? { commands, scope } : { commands },
        { idempotent: true }
      );
      return true;
    });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when fetch failed before any bytes could reach Telegram. */
function preSendFailure(error: unknown): boolean {
  const cause = (error as { cause?: { code?: unknown }; code?: unknown } | null) ?? {};
  const code = cause.cause?.code ?? cause.code;
  return (
    typeof code === "string" &&
    ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH"].includes(code)
  );
}
