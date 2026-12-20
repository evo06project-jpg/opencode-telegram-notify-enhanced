/**
 * Text-to-speech for assistant answers.
 *
 * Backends, tried in order:
 *   1. a custom command (`tts.command` with `{input}` and `{output}`);
 *   2. Piper neural TTS, offline: ONNX voice model + `piper-tts` through
 *      `uvx`, WAV encoded to MP3 with `lameenc` (no ffmpeg or network needed
 *      once cached);
 *   3. `edge-tts` through `uvx` (online MP3 fallback);
 *   4. Windows System.Speech (offline system voice) encoded the same way.
 *
 * Synthesis is serialized because the ONNX model and external tools are heavy
 * and should not compete between two replies. Failures never break the chat:
 * the caller can retry, the answer text stays untouched.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Language } from "./config.ts";
import type { AppContext } from "./context.ts";
import { t } from "./i18n/index.ts";
import { rememberReplyTarget } from "./msgmap.ts";
import { findUvx, replaceCommandPath, runProcess } from "./transcribe.ts";

export interface SpokenAudio {
  data: Buffer;
  mime: string;
  name: string;
}

type Speaker = (ctx: AppContext, text: string) => Promise<SpokenAudio | undefined>;

/** Test hook: replace the backend chain with a deterministic function. */
let override: Speaker | undefined;
export function setSpeakerForTests(fn: Speaker | undefined): void {
  override = fn;
}

/** One synthesis at a time: neural TTS is CPU/network heavy. */
let queue: Promise<unknown> = Promise.resolve();
let queueVersion = 0;

const MAX_AUDIO_BYTES = 45 * 1024 * 1024;

function voiceFor(language: Language): string {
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

/** A short, curated voice list for the settings screen. */
export function ttsVoiceChoices(language: Language): { id: string; label: string }[] {
  switch (language) {
    case "ru":
      return [
        { id: "ru-RU-DmitryNeural", label: "Дмитрий" },
        { id: "ru-RU-SvetlanaNeural", label: "Светлана" },
      ];
    case "it":
      return [
        { id: "it-IT-DiegoNeural", label: "Diego" },
        { id: "it-IT-ElsaNeural", label: "Elsa" },
      ];
    case "zh":
      return [
        { id: "zh-CN-YunxiNeural", label: "云希" },
        { id: "zh-CN-XiaoxiaoNeural", label: "晓晓" },
      ];
    default:
      return [
        { id: "en-US-AndrewNeural", label: "Andrew" },
        { id: "en-US-AvaNeural", label: "Ava" },
      ];
  }
}

/** The voice that will be used: explicit config wins over the chat language. */
export function ttsVoice(ctx: AppContext): string {
  return ctx.config.tts.voice || voiceFor(ctx.config.language);
}

/** Whether speech can be produced right now (config + a usable backend). */
export function canSpeak(ctx: AppContext): boolean {
  if (override) return true;
  const cfg = ctx.config.tts;
  if (!cfg.enabled) return false;
  if (cfg.command) return true;
  return findUvx(cfg.uvxPath) !== undefined;
}

function tempDir(): string {
  try {
    return fs.mkdtempSync(path.join(os.tmpdir(), "opencode-tg-tts-"));
  } catch {
    const dir = path.join(os.tmpdir(), `opencode-tg-tts-${Date.now()}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
}

function decodeEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|nbsp|amp|lt|gt|quot|apos);/gi,
    (match, entity: string) => {
      const key = entity.toLowerCase();
      if (key === "nbsp") return " ";
      if (key === "amp") return "&";
      if (key === "lt") return "<";
      if (key === "gt") return ">";
      if (key === "quot") return '"';
      if (key === "apos") return "'";
      if (key.startsWith("#x")) {
        const code = Number.parseInt(key.slice(2), 16);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      if (key.startsWith("#")) {
        const code = Number.parseInt(key.slice(1), 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      return match;
    }
  );
}

/**
 * Turn Markdown/HTML into something worth listening to: code blocks are
 * dropped (reading code aloud is noise), links keep their labels, and the
 * result is cut at a sentence or word boundary.
 */
export function speechText(text: string, maxChars: number): string {
  let plain = text
    .replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/~~~[\s\S]*?(?:~~~|$)/g, " ")
    .replace(/`([^`\n]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(
      /<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|a|span|blockquote|tg-spoiler|br)\b[^>]*>/gi,
      " "
    )
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/gm, " ")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/\|/g, ", ")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/[*~]{1,3}/g, "");
  plain = decodeEntities(plain)
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .trim();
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
  return `${cut.trim().replace(/[.,;:!?-]+$/, "")}…`;
}

function readAudio(file: string, name: string): SpokenAudio | undefined {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_AUDIO_BYTES) return undefined;
    return { data: fs.readFileSync(file), mime: "audio/mpeg", name };
  } catch {
    return undefined;
  }
}

async function speakCommand(
  ctx: AppContext,
  text: string
): Promise<SpokenAudio | undefined> {
  const cfg = ctx.config.tts;
  if (!cfg.command) return undefined;
  const dir = tempDir();
  try {
    const input = path.join(dir, "answer.txt");
    const output = path.join(dir, "answer.mp3");
    fs.writeFileSync(input, text, "utf8");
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
      timeoutMs: cfg.timeoutMs,
    });
    if (result.code !== 0) {
      ctx.logError(`tts command failed: ${result.stderr.slice(-400)}`);
      return undefined;
    }
    return readAudio(output, "answer.mp3");
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

const EDGE_RETRY_DELAY_MS = 700;
/** After an Edge failure, prefer the offline backend for a couple of minutes. */
const EDGE_COOLDOWN_MS = 120_000;
let edgeCooldownUntil = 0;

/** Offline Windows fallback: System.Speech writes WAV, lameenc turns it into MP3. */
const SAPI_PS1 = `param(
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

const LAME_PY = `import sys, wave, lameenc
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

function powershellExe(): string | undefined {
  if (process.platform !== "win32") return undefined;
  const root = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const candidates = [
    path.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    path.join(root, "Sysnative", "WindowsPowerShell", "v1.0", "powershell.exe"),
  ];
  return candidates.find((file) => fs.existsSync(file));
}

/** Piper ONNX voices mapped from the existing voice picker ids. */
interface PiperModel {
  dir: string;
  file: string;
}

const PIPER_BASE_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/";
const PIPER_MODELS: Record<string, PiperModel> = {
  "ru-RU-DmitryNeural": { dir: "ru/ru_RU/dmitri/medium", file: "ru_RU-dmitri-medium" },
  "ru-RU-SvetlanaNeural": { dir: "ru/ru_RU/irina/medium", file: "ru_RU-irina-medium" },
  "en-US-AndrewNeural": { dir: "en/en_US/ryan/medium", file: "en_US-ryan-medium" },
  "en-US-AvaNeural": { dir: "en/en_US/amy/medium", file: "en_US-amy-medium" },
  "it-IT-DiegoNeural": { dir: "it/it_IT/riccardo/x_low", file: "it_IT-riccardo-x_low" },
  "it-IT-ElsaNeural": { dir: "it/it_IT/serena/medium", file: "it_IT-serena-medium" },
  "zh-CN-YunxiNeural": { dir: "zh/zh_CN/chaowen/medium", file: "zh_CN-chaowen-medium" },
  "zh-CN-XiaoxiaoNeural": { dir: "zh/zh_CN/huayan/medium", file: "zh_CN-huayan-medium" },
};

function piperModelFor(ctx: AppContext): PiperModel {
  return (
    PIPER_MODELS[ttsVoice(ctx)] ??
    PIPER_MODELS[voiceFor(ctx.config.language)] ??
    PIPER_MODELS["ru-RU-DmitryNeural"]!
  );
}

function validModelFile(file: string, minBytes: number): boolean {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size >= minBytes;
  } catch {
    return false;
  }
}

async function fetchModelFile(
  ctx: AppContext,
  url: string,
  file: string,
  minBytes: number
): Promise<boolean> {
  if (validModelFile(file, minBytes)) return true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300_000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length < minBytes) throw new Error(`too small (${data.length} bytes)`);
    const tmp = `${file}.part`;
    fs.writeFileSync(tmp, data);
    fs.rmSync(file, { force: true });
    fs.renameSync(tmp, file);
    return true;
  } catch (error) {
    ctx.logError(`piper model download failed (${url}): ${String(error)}`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function ensurePiperModel(
  ctx: AppContext,
  model: PiperModel
): Promise<{ modelPath: string; configPath: string } | undefined> {
  const dir = path.join(ctx.lockDir, "piper");
  fs.mkdirSync(dir, { recursive: true });
  const modelPath = path.join(dir, `${model.file}.onnx`);
  const configPath = path.join(dir, `${model.file}.onnx.json`);
  const base = `${PIPER_BASE_URL}${model.dir}/${model.file}`;
  const jsonOk = await fetchModelFile(ctx, `${base}.onnx.json`, configPath, 100);
  if (!jsonOk) return undefined;
  const modelOk = await fetchModelFile(ctx, `${base}.onnx`, modelPath, 20_000_000);
  if (!modelOk) return undefined;
  return { modelPath, configPath };
}

async function encodeWavToMp3(
  ctx: AppContext,
  uvx: string,
  wav: string,
  output: string,
  dir: string
): Promise<boolean> {
  const cfg = ctx.config.tts;
  const encoder = path.join(dir, "lame.py");
  fs.writeFileSync(encoder, LAME_PY, "utf8");
  const env = { ...process.env };
  if (cfg.cacheDir) env.UV_CACHE_DIR = cfg.cacheDir;
  const converted = await runProcess(
    uvx,
    ["--with", "lameenc", "python", encoder, wav, output],
    {
      env,
      shell: /\.(cmd|bat)$/i.test(uvx),
      timeoutMs: cfg.timeoutMs,
    }
  );
  if (converted.code !== 0) {
    ctx.logError(`wav to mp3 failed: ${converted.stderr.slice(-400)}`);
    return false;
  }
  return true;
}

async function speakPiper(
  ctx: AppContext,
  text: string
): Promise<SpokenAudio | undefined> {
  const cfg = ctx.config.tts;
  const uvx = findUvx(cfg.uvxPath);
  if (!uvx) return undefined;
  const model = piperModelFor(ctx);
  const files = await ensurePiperModel(ctx, model);
  if (!files) return undefined;
  const dir = tempDir();
  try {
    const input = path.join(dir, "answer.txt");
    const wav = path.join(dir, "piper.wav");
    const output = path.join(dir, "answer.mp3");
    fs.writeFileSync(input, text, "utf8");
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
        "0.35",
      ],
      {
        env,
        shell: /\.(cmd|bat)$/i.test(uvx),
        timeoutMs: cfg.timeoutMs,
      }
    );
    if (result.code !== 0 || !fs.existsSync(wav)) {
      ctx.logError(`piper failed: ${(result.stderr.trim() || `exit code ${result.code}`).slice(-400)}`);
      return undefined;
    }
    if (!(await encodeWavToMp3(ctx, uvx, wav, output, dir))) return undefined;
    return readAudio(output, "answer.mp3");
  } catch (error) {
    ctx.logError(`piper failed: ${String(error)}`);
    return undefined;
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function speakEdge(
  ctx: AppContext,
  text: string
): Promise<SpokenAudio | undefined> {
  const cfg = ctx.config.tts;
  const uvx = findUvx(cfg.uvxPath);
  if (!uvx) return undefined;
  const hasFallback = powershellExe() !== undefined;
  if (hasFallback && Date.now() < edgeCooldownUntil) return undefined;
  const dir = tempDir();
  let lastError = "";
  // On Windows the offline backend is one `speakWindows` call away, so don't
  // spend a minute retrying a flaky websocket first.
  const attempts = hasFallback ? 1 : 2;
  try {
    const input = path.join(dir, "answer.txt");
    const output = path.join(dir, "answer.mp3");
    fs.writeFileSync(input, text, "utf8");
    const args = [
      "--from",
      "edge-tts",
      "edge-tts",
      "--file",
      input,
      "--voice",
      ttsVoice(ctx),
      "--write-media",
      output,
    ];
    const env = { ...process.env };
    if (cfg.cacheDir) env.UV_CACHE_DIR = cfg.cacheDir;
    // The Edge endpoint sometimes closes the websocket before any audio
    // arrives (code 1006); that is usually transient or a temporary block.
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        fs.rmSync(output, { force: true });
      } catch {
        // best effort
      }
      const result = await runProcess(uvx, args, {
        env,
        // A `.cmd`/`.bat` shim is only executable through the shell.
        shell: /\.(cmd|bat)$/i.test(uvx),
        timeoutMs: cfg.timeoutMs,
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
      if (attempt < attempts) await sleep(EDGE_RETRY_DELAY_MS * attempt);
    }
    ctx.logError(`edge-tts failed: ${lastError}`);
    if (hasFallback) edgeCooldownUntil = Date.now() + EDGE_COOLDOWN_MS;
    return undefined;
  } catch (error) {
    ctx.logError(`edge-tts failed: ${String(error)}`);
    if (hasFallback) edgeCooldownUntil = Date.now() + EDGE_COOLDOWN_MS;
    return undefined;
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

async function speakWindows(
  ctx: AppContext,
  text: string
): Promise<SpokenAudio | undefined> {
  const cfg = ctx.config.tts;
  const powershell = powershellExe();
  const uvx = findUvx(cfg.uvxPath);
  if (!powershell || !uvx) return undefined;
  const dir = tempDir();
  try {
    const input = path.join(dir, "answer.txt");
    const wav = path.join(dir, "sapi.wav");
    const output = path.join(dir, "answer.mp3");
    const script = path.join(dir, "sapi.ps1");
    fs.writeFileSync(input, text, "utf8");
    fs.writeFileSync(script, SAPI_PS1, "utf8");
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
        ctx.config.language,
      ],
      { env: process.env, timeoutMs: cfg.timeoutMs }
    );
    if (spoken.code !== 0 || !fs.existsSync(wav)) {
      ctx.logError(`windows speech failed: ${spoken.stderr.slice(-400)}`);
      return undefined;
    }
    if (!(await encodeWavToMp3(ctx, uvx, wav, output, dir))) return undefined;
    return readAudio(output, "answer.mp3");
  } catch (error) {
    ctx.logError(`windows speech failed: ${String(error)}`);
    return undefined;
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
}

async function runBackends(ctx: AppContext, text: string): Promise<SpokenAudio | undefined> {
  return (
    (await speakCommand(ctx, text)) ??
    (await speakPiper(ctx, text)) ??
    (await speakEdge(ctx, text)) ??
    (await speakWindows(ctx, text))
  );
}

/**
 * Synthesize one answer. Returns undefined when TTS is disabled or every
 * backend failed; the answer itself is never affected.
 */
export function speakText(ctx: AppContext, text: string): Promise<SpokenAudio | undefined> {
  if (override) return override(ctx, text);
  const cfg = ctx.config.tts;
  if (!cfg.enabled) return Promise.resolve(undefined);
  const plain = speechText(text, cfg.maxChars);
  if (plain === "") return Promise.resolve(undefined);
  const version = ++queueVersion;
  const current = queue.then(() =>
    version === queueVersion ? runBackends(ctx, plain) : undefined
  );
  queue = current.then(
    () => undefined,
    () => undefined
  );
  return current.catch((error) => {
    ctx.logError(`tts failed: ${String(error)}`);
    return undefined;
  });
}

/**
 * Synthesize and send arbitrary text as a Telegram audio message. Returns
 * false when speech is unavailable or every backend failed.
 */
export async function sendSpokenText(
  ctx: AppContext,
  text: string,
  options: { silent?: boolean } = {}
): Promise<boolean> {
  const audio = await speakText(ctx, text);
  if (!audio) return false;
  const messageId = await ctx.telegram.sendAudioUpload(
    audio.data,
    audio.name,
    audio.mime,
    t(ctx.config.language, "ttsCaption"),
    { silent: options.silent }
  );
  return messageId !== undefined;
}

/**
 * Synthesize and send the answer as a Telegram audio message. Replying to it
 * continues the same session, exactly like replying to the text answer.
 */
export async function sendSpokenAnswer(
  ctx: AppContext,
  sessionID: string,
  text: string,
  options: { silent?: boolean } = {}
): Promise<boolean> {
  const audio = await speakText(ctx, text);
  if (!audio) return false;
  const messageId = await ctx.telegram.sendAudioUpload(
    audio.data,
    audio.name,
    audio.mime,
    t(ctx.config.language, "ttsCaption"),
    { silent: options.silent }
  );
  if (messageId === undefined) return false;
  rememberReplyTarget(ctx, messageId, sessionID);
  return true;
}
