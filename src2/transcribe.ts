/**
 * Speech-to-text for Telegram voice/audio attachments.
 *
 * Backends, tried in order:
 *   1. an OpenAI-compatible `/audio/transcriptions` endpoint;
 *   2. a custom command (`transcription.command`, `{file}` placeholder);
 *   3. local faster-whisper through `uvx` from the uv toolchain.
 *
 * `uvx` downloads the Python packages once and then reuses the cache; the
 * whisper model is cached by HuggingFace. A failure never breaks the chat: the
 * caller falls back to forwarding the audio file to the agent.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AppContext } from "./context.ts";

export interface AudioFile {
  data: Buffer;
  mime: string;
  name: string;
}

type Transcriber = (ctx: AppContext, file: AudioFile) => Promise<string | undefined>;

/** Test hook: replace the whole backend chain with a deterministic function. */
let override: Transcriber | undefined;
export function setTranscriberForTests(fn: Transcriber | undefined): void {
  override = fn;
}

/** One transcription at a time: whisper is CPU-heavy and may use 1–2 GB. */
let queue: Promise<unknown> = Promise.resolve();

const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function killTree(child: ReturnType<typeof spawn>): void {
  if (child.pid === undefined) return;
  if (process.platform === "win32") {
    // uvx is a small launcher; the Python child must be killed too.
    try {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } catch {
      // best effort
    }
    return;
  }
  try {
    child.kill("SIGKILL");
  } catch {
    // best effort
  }
}

/** Quote one value for the platform shell when it is interpolated into a command line. */
export function quoteShellArg(value: string): string {
  if (process.platform === "win32") {
    if (!/[\s"&|<>^()]/.test(value)) return value;
    return `"${value.replace(/"/g, '""')}"`;
  }
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Replace a path placeholder in a shell command template, quoting the value
 * unless the user already wrapped the placeholder in quotes.
 */
export function replaceCommandPath(template: string, placeholder: string, value: string): string {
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

export function runProcess(
  command: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; shell?: boolean; timeoutMs: number }
): Promise<RunResult> {
  return new Promise((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (code: number): void => {
      if (done) return;
      done = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve({ code, stdout, stderr });
    };
    let stdout = "";
    let stderr = "";
    let child: ReturnType<typeof spawn>;
    try {
      // `shell: true` joins args without quoting, so a temp path with spaces
      // breaks `.cmd` shims. On Windows quote every argument for cmd.exe.
      const shellArgs =
        options.shell === true && process.platform === "win32" && args.length > 0
          ? [[command, ...args].map(quoteShellArg).join(" ")]
          : args;
      child = spawn(
        options.shell === true && process.platform === "win32" && args.length > 0
          ? shellArgs[0]!
          : command,
        options.shell === true && process.platform === "win32" && args.length > 0
          ? []
          : shellArgs,
        {
          env: options.env,
          shell: options.shell === true,
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        }
      );
    } catch (error) {
      resolve({ code: -1, stdout: "", stderr: String(error) });
      return;
    }
    timer = setTimeout(() => {
      killTree(child);
      finish(-1);
    }, options.timeoutMs);
    (timer as unknown as { unref?: () => void }).unref?.();
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > 2_000_000) stdout = stdout.slice(-2_000_000);
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
      if (stderr.length > 2_000_000) stderr = stderr.slice(-2_000_000);
    });
    child.on("error", (error) => {
      stderr += String(error);
      finish(-1);
    });
    child.on("close", (code) => finish(code ?? -1));
  });
}

function existingFile(candidate: string | undefined): string | undefined {
  if (!candidate) return undefined;
  try {
    return fs.statSync(candidate).isFile() ? candidate : undefined;
  } catch {
    return undefined;
  }
}

/** Locate `uvx` without relying on the server's PATH being user-friendly. */
export function findUvx(explicit?: string): string | undefined {
  const direct = existingFile(explicit);
  if (direct) return direct;

  const envUv = process.env.UVX || process.env.UV;
  if (envUv) {
    const candidate = /uv(?:x)?\.exe$/i.test(envUv)
      ? envUv.replace(/uv\.exe$/i, "uvx.exe")
      : path.join(path.dirname(envUv), process.platform === "win32" ? "uvx.exe" : "uvx");
    const found = existingFile(candidate);
    if (found) return found;
  }

  const names =
    process.platform === "win32"
      ? ["uvx.exe", "uvx.cmd", "uvx.bat", "uvx"]
      : ["uvx"];
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (dir.trim() === "") continue;
    for (const name of names) {
      const found = existingFile(path.join(dir, name));
      if (found) return found;
    }
  }

  const home = os.homedir();
  const local = process.env.LOCALAPPDATA ?? "";
  const candidates = [
    path.join(home, ".local", "bin", "uvx.exe"),
    path.join(home, ".local", "bin", "uvx"),
    path.join(home, ".cargo", "bin", "uvx.exe"),
    path.join(local, "Programs", "uv", "uvx.exe"),
    path.join(local, "uv", "uvx.exe"),
    path.join(local, "Microsoft", "WinGet", "Links", "uvx.exe"),
  ];
  for (const candidate of candidates) {
    const found = existingFile(candidate);
    if (found) return found;
  }
  return undefined;
}

function extensionFor(file: AudioFile): string {
  const byMime: Record<string, string> = {
    "audio/ogg": ".ogg",
    "audio/opus": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/webm": ".webm",
    "audio/flac": ".flac",
  };
  return byMime[file.mime.toLowerCase()] ?? (path.extname(file.name) || ".ogg");
}

function tempDir(): string {
  try {
    return fs.mkdtempSync(path.join(os.tmpdir(), "opencode-tg-voice-"));
  } catch {
    const dir = path.join(os.tmpdir(), `opencode-tg-voice-${Date.now()}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
}

async function transcribeEndpoint(
  ctx: AppContext,
  file: AudioFile
): Promise<string | undefined> {
  const cfg = ctx.config.transcription;
  if (!cfg.endpoint) return undefined;
  if (typeof fetch !== "function" || typeof FormData !== "function" || typeof Blob !== "function") {
    return undefined;
  }
  try {
    const body = new FormData();
    body.append("file", new Blob([file.data], { type: file.mime }), file.name);
    body.append("model", cfg.endpointModel);
    if (cfg.language && cfg.language !== "auto") body.append("language", cfg.language);
    const response = await fetch(cfg.endpoint, {
      method: "POST",
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
      body,
    });
    if (!response.ok) return undefined;
    const payload = (await response.json().catch(() => undefined)) as
      | { text?: unknown }
      | undefined;
    const text = typeof payload?.text === "string" ? payload.text.trim() : "";
    return text === "" ? undefined : text;
  } catch (error) {
    ctx.logError(`transcription endpoint failed: ${String(error)}`);
    return undefined;
  }
}

async function transcribeCommand(
  ctx: AppContext,
  file: AudioFile
): Promise<string | undefined> {
  const cfg = ctx.config.transcription;
  if (!cfg.command) return undefined;
  const dir = tempDir();
  try {
    const audio = path.join(dir, `voice${extensionFor(file)}`);
    fs.writeFileSync(audio, file.data);
    const command = replaceCommandPath(cfg.command, "{file}", audio);
    const result = await runProcess(command, [], {
      env: process.env,
      shell: true,
      timeoutMs: cfg.timeoutMs,
    });
    if (result.code !== 0) {
      ctx.logError(`transcription command failed: ${result.stderr.slice(-400)}`);
      return undefined;
    }
    const output = result.stdout.trim();
    if (output === "") return undefined;
    if (output.startsWith("{")) {
      try {
        const parsed = JSON.parse(output) as { text?: unknown };
        if (typeof parsed.text === "string" && parsed.text.trim() !== "") {
          return parsed.text.trim();
        }
      } catch {
        // not JSON: take the raw output below
      }
    }
    return output;
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

async function transcribeLocal(
  ctx: AppContext,
  file: AudioFile
): Promise<string | undefined> {
  const cfg = ctx.config.transcription;
  const uvx = findUvx(cfg.uvxPath);
  if (!uvx) return undefined;
  const dir = tempDir();
  try {
    const audio = path.join(dir, `voice${extensionFor(file)}`);
    fs.writeFileSync(audio, file.data);
    const outDir = path.join(dir, "out");
    fs.mkdirSync(outDir, { recursive: true });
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
      "False",
    ];
    if (cfg.language && cfg.language !== "auto") args.push("--language", cfg.language);
    const env = { ...process.env };
    if (cfg.cacheDir) env.UV_CACHE_DIR = cfg.cacheDir;
    if (cfg.hfHome) env.HF_HOME = cfg.hfHome;
    const result = await runProcess(uvx, args, {
      env,
      // A `.cmd`/`.bat` shim is only executable through the shell.
      shell: /\.(cmd|bat)$/i.test(uvx),
      timeoutMs: cfg.timeoutMs,
    });
    if (result.code !== 0) {
      ctx.logError(`local transcription failed: ${result.stderr.slice(-400)}`);
      return undefined;
    }
    const textFile = path.join(outDir, "voice.txt");
    const text = fs.readFileSync(textFile, "utf8").trim();
    return text === "" ? undefined : text;
  } catch (error) {
    ctx.logError(`local transcription failed: ${String(error)}`);
    return undefined;
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

async function runBackends(ctx: AppContext, file: AudioFile): Promise<string | undefined> {
  if (file.data.length === 0 || file.data.length > MAX_TOTAL_BYTES) return undefined;
  return (
    (await transcribeEndpoint(ctx, file)) ??
    (await transcribeCommand(ctx, file)) ??
    (await transcribeLocal(ctx, file))
  );
}

/** Whether a transcription attempt is worth making for this config. */
export function canTranscribe(ctx: AppContext): boolean {
  if (override) return true;
  const cfg = ctx.config.transcription;
  if (!cfg.enabled) return false;
  if (cfg.endpoint || cfg.command) return true;
  return findUvx(cfg.uvxPath) !== undefined;
}

/**
 * Transcribe one voice/audio attachment. Returns undefined when every backend
 * failed, so the caller can fall back to forwarding the original file.
 */
export function transcribeAudio(
  ctx: AppContext,
  file: AudioFile
): Promise<string | undefined> {
  if (override) return override(ctx, file);
  const cfg = ctx.config.transcription;
  if (!cfg.enabled) return Promise.resolve(undefined);
  const current = queue.then(() => runBackends(ctx, file));
  // Keep the queue alive after a rejection, but never reject the caller.
  queue = current.then(
    () => undefined,
    () => undefined
  );
  return current.catch((error) => {
    ctx.logError(`transcription failed: ${String(error)}`);
    return undefined;
  });
}
